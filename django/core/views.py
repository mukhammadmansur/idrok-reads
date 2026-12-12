"""HTTP API views mirroring the server/app.mjs route table.

One catch-all view dispatches on path + method exactly like the Node server,
including its origin checks for write methods, cookie handling and Uzbek
error messages.
"""

import json
import logging
import re
from urllib.parse import urlparse

from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt

from .google import create_google_verifier
from .helpers import ApiError
from . import content as content_library
from . import pricing
from .models import Guide, NewsItem, Session
from .service import store

logger = logging.getLogger(__name__)

COOKIE_NAME = "wbooks_session"
GOOGLE_NONCE_COOKIE = "wbooks_google_nonce"
# The staff panel signs in on its own: a separate cookie, restricted to the
# panel's own URL prefix, backed by scope="staff" Session rows. Nothing the
# family app does (login, logout, switching child) touches it, and the panel
# cannot read or end a family session.
STAFF_COOKIE_NAME = "wbooks_staff"
STAFF_COOKIE_PATH = "/api/control"

# Production verifier is cached; a custom GOOGLE_FETCH_KEYS (tests) builds a
# fresh verifier so fixtures never leak across requests.
_verifier_cache = {}


def get_google_verifier():
    client_id = settings.GOOGLE_CLIENT_ID or ""
    fetch_keys = getattr(settings, "GOOGLE_FETCH_KEYS", None)
    if fetch_keys is None:
        verifier = _verifier_cache.get(client_id)
        if verifier is None:
            verifier = _verifier_cache[client_id] = create_google_verifier(client_id)
        return verifier
    return create_google_verifier(client_id, fetch_keys=fetch_keys)

CHILD_RE = re.compile(r"^/api/children/([a-f0-9-]{36})$")
ACTION_RE = re.compile(
    r"^/api/children/([a-f0-9-]{36})/(progress|events|select|activity)$"
)
CONTROL_USER_RE = re.compile(r"^/api/control/users/([a-f0-9-]{36})$")
CONTROL_USER_ACTION_RE = re.compile(
    r"^/api/control/users/([a-f0-9-]{36})/(subscription|reset-password)$"
)
# DELETE .../subscription cancels the running one (the POST above grants it).
CONTROL_REQUEST_RE = re.compile(r"^/api/control/requests/(\d{1,10})/(approve|reject)$")
CONTROL_STORY_RE = re.compile(r"^/api/control/stories/([a-zA-Z0-9_-]{1,64})$")
CONTROL_ENTITLEMENT_RE = re.compile(
    r"^/api/control/users/([a-f0-9-]{36})/entitlements$"
)
CONTROL_ENTITLEMENT_ITEM_RE = re.compile(
    r"^/api/control/users/([a-f0-9-]{36})/entitlements/(story|theme)/([a-zA-Z0-9_-]{1,64})$"
)
CONTENT_STORY_RE = re.compile(r"^/api/content/stories/([a-z0-9-]{1,64})$")
CONTROL_PLAN_RE = re.compile(r"^/api/control/pricing/plans/([a-z0-9-]{1,32})$")
CONTROL_NEW_PLAN_RE = re.compile(r"^/api/control/pricing/plans$")
CONTROL_THEME_PRICE_RE = re.compile(
    r"^/api/control/pricing/themes/([a-z]{1,32})$"
)

MAX_BODY = 32768
# A whole book (pages + quiz) is legitimately larger than a normal request.
MAX_STORY_BODY = 262144


def json_response(status, body, retry_after=None):
    response = JsonResponse(body, status=status)
    response["Cache-Control"] = "no-store"
    response["X-Content-Type-Options"] = "nosniff"
    response["Cross-Origin-Opener-Policy"] = "same-origin-allow-popups"
    response["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if retry_after is not None:
        response["Retry-After"] = str(retry_after)
    return response


def set_session_cookie(response, token, remember=False):
    if token:
        # The cookie must live exactly as long as the session row, otherwise a
        # "remember me" login silently stops working when the browser drops the
        # cookie before the server forgets the session.
        days = store.remember_days if remember else store.session_days
        response.set_cookie(
            COOKIE_NAME,
            token,
            path="/api",
            httponly=True,
            samesite="Lax",
            secure=settings.WBOOKS_COOKIE_SECURE,
            max_age=days * 86400,
        )
    else:
        response.delete_cookie(COOKIE_NAME, path="/api")


def set_staff_cookie(response, token):
    """Issue or clear the panel-only cookie (never the family one)."""
    if token:
        response.set_cookie(
            STAFF_COOKIE_NAME,
            token,
            path=STAFF_COOKIE_PATH,
            httponly=True,
            samesite="Lax",
            secure=settings.WBOOKS_COOKIE_SECURE,
            max_age=store.staff_session_hours * 3600,
        )
    else:
        response.delete_cookie(STAFF_COOKIE_NAME, path=STAFF_COOKIE_PATH)


def set_google_nonce_cookie(response, nonce):
    response.set_cookie(
        GOOGLE_NONCE_COOKIE,
        nonce,
        path="/api",
        httponly=True,
        samesite="Lax",
        secure=settings.WBOOKS_COOKIE_SECURE,
        max_age=600,
    )


def json_body(request, limit=MAX_BODY):
    if not request.content_type.startswith("application/json"):
        raise ApiError(415, "JSON so‘rov kerak.")
    body = request.body
    if len(body) > limit:
        raise ApiError(413, "So‘rov juda katta.")
    try:
        return json.loads(body)
    except ValueError:
        raise ApiError(400, "So‘rov formati noto‘g‘ri.")


def write_check(request):
    try:
        origin_host = urlparse(request.headers.get("origin") or "").netloc
    except ValueError:
        raise ApiError(403, "So‘rov manzili tasdiqlanmadi.", "origin_rejected")
    if (
        origin_host != request.get_host()
        and origin_host not in settings.WBOOKS_ALLOWED_REQUEST_HOSTS
    ) or (
        request.headers.get("x-wbooks-client") != "web"
        or request.headers.get("sec-fetch-site") == "cross-site"
    ):
        raise ApiError(403, "So‘rov manzili tasdiqlanmadi.", "origin_rejected")


def int_param(request, name, default, lo, hi):
    try:
        return max(lo, min(hi, int(request.GET.get(name, default))))
    except ValueError:
        return default


def client_ip(request):
    """The address a rate-limit bucket belongs to.

    Every request reaches Django through a proxy chain (Render, optionally a
    CDN/Vercel), so `REMOTE_ADDR` is the nearest proxy. `X-Forwarded-For` is
    caller-controlled on the left: a client can send any list it likes. The
    entries our own proxies append — from the right — are the only ones that
    describe a connection they actually saw, so the bucket key comes from
    `WBOOKS_TRUSTED_PROXY_HOPS` entries from the end (default: the rightmost).
    A deployment behind a proxy that overwrites a single header (Cloudflare's
    `CF-Connecting-IP`) can name it in `WBOOKS_TRUSTED_IP_HEADER`; empty means
    that header is ignored, because otherwise it is just another claim.
    """
    trusted = getattr(settings, "WBOOKS_TRUSTED_IP_HEADER", "")
    if trusted:
        value = request.headers.get(trusted)
        if value and value.strip():
            return value.strip()

    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        parts = [part.strip() for part in forwarded.split(",") if part.strip()]
        if parts:
            hops = max(1, int(getattr(settings, "WBOOKS_TRUSTED_PROXY_HOPS", 1)))
            return parts[-min(hops, len(parts))]
    return request.META.get("REMOTE_ADDR") or "unknown"


def content_access(token):
    """The entitlement map the content API should honour for this request."""
    current = store.session(token)
    return store.access_level(current.user) if current else {}


# Routes a user whose password was minted by staff may still reach. Everything
# else waits: the UI already replaces the app with the change-password form,
# and now a direct API call cannot skip it either.
APP_PASSWORD_CHANGE_ALLOWED = {
    ("GET", "/api/session"),
    ("GET", "/api/auth/options"),
    ("POST", "/api/auth/login"),
    ("POST", "/api/auth/register"),
    ("POST", "/api/auth/google"),
    ("POST", "/api/auth/logout"),
    ("POST", "/api/auth/password-change"),
    ("POST", "/api/auth/password-reset/confirm"),
}
STAFF_PASSWORD_CHANGE_ALLOWED = {
    ("GET", "/api/control/session"),
    ("POST", "/api/control/password"),
    ("POST", "/api/control/logout"),
}


def enforce_password_change(token, staff_token, method, full_path):
    """A temporary password is temporary on the server too.

    The family app and the panel are separate credentials, so each is checked
    against its own allow-list. A flagged session gets one answer — 403 with
    `password_change_required` — from every other route, which is exactly what
    the client-side form pretends is already true.
    """
    if token and not full_path.startswith("/api/control/"):
        current = store.session(token)
        if (
            current
            and current.user.must_change_password
            and (method, full_path) not in APP_PASSWORD_CHANGE_ALLOWED
        ):
            raise ApiError(
                403,
                "Avval parolni almashtiring.",
                "password_change_required",
            )
    if staff_token and full_path.startswith("/api/control/"):
        current = store.session(staff_token, scope=Session.STAFF_SCOPE)
        if (
            current
            and current.user.must_change_password
            and (method, full_path) not in STAFF_PASSWORD_CHANGE_ALLOWED
        ):
            raise ApiError(
                403,
                "Avval parolni almashtiring.",
                "password_change_required",
            )


def dispatch(request, path):
    method = request.method
    full_path = "/api" + (path or "")
    token = request.COOKIES.get(COOKIE_NAME)
    # Two independent credentials: the family's and the panel's. Which one a
    # route may read is decided by the handler, never by the browser.
    staff_token = request.COOKIES.get(STAFF_COOKIE_NAME)

    if method == "GET" and full_path == "/api/health":
        return json_response(200, {"ok": True})

    enforce_password_change(token, staff_token, method, full_path)

    if method == "GET" and full_path == "/api/auth/options":
        nonce = store.family.google_challenge() if settings.GOOGLE_CLIENT_ID else None
        response = json_response(
            200, {"googleClientId": settings.GOOGLE_CLIENT_ID or "", "nonce": nonce}
        )
        if nonce:
            set_google_nonce_cookie(response, nonce)
        return response

    if method == "GET" and full_path == "/api/parent/status":
        return json_response(200, store.family.parent_state(token))
    if method == "GET" and full_path == "/api/parent/overview":
        return json_response(200, store.family.family_summary(token))
    if method == "GET" and full_path == "/api/session":
        return json_response(200, store.session_view(token))
    if method == "GET" and full_path == "/api/videos":
        return json_response(200, {"videos": store.video_overrides(token)})
    if method == "GET" and full_path == "/api/parent/videos":
        store.family.require_parent(token)
        return json_response(200, {"videos": store.video_overrides(token)})

    if method == "GET" and full_path == "/api/content":
        return json_response(200, content_library.public_library(content_access(token)))
    content_story_match = CONTENT_STORY_RE.fullmatch(full_path)
    if method == "GET" and content_story_match:
        return json_response(
            200,
            content_library.public_story(
                content_story_match.group(1), content_access(token)
            ),
        )

    if method == "GET" and full_path == "/api/pricing":
        return json_response(200, pricing.public_pricing())
    if method == "GET" and full_path == "/api/news":
        items = NewsItem.objects.filter(active=True)
        return json_response(
            200,
            {
                "news": [
                    {
                        "id": item.pk,
                        "title": item.title,
                        "body": item.body,
                        "createdAt": item.created_at.isoformat(),
                    }
                    for item in items
                ]
            },
        )
    if method == "GET" and full_path == "/api/guides":
        items = Guide.objects.filter(active=True)
        grouped: dict[str, list[dict]] = {}
        for item in items:
            grouped.setdefault(item.section or "Umumiy", []).append(
                {"id": item.pk, "title": item.title, "body": item.body}
            )
        return json_response(200, {"guides": grouped})

    # -- staff control panel (read) ----------------------------------------
    #
    # The panel reads its own cookie only. `session` answers 401 when there is
    # no panel sign-in, which is what lets the page show its own login form
    # instead of bouncing the visitor to the family sign-in.

    if method == "GET" and full_path == "/api/control/session":
        return json_response(200, store.staff_view(staff_token))
    if method == "GET" and full_path == "/api/control/overview":
        return json_response(200, store.control.overview(staff_token))
    if method == "GET" and full_path == "/api/control/users":
        return json_response(
            200,
            store.control.users(
                staff_token,
                q=request.GET.get("q", ""),
                offset=int_param(request, "offset", 0, 0, 100000),
                limit=int_param(request, "limit", 50, 1, 100),
            ),
        )
    control_user_match = CONTROL_USER_RE.fullmatch(full_path)
    if method == "GET" and control_user_match:
        return json_response(
            200, store.control.user_detail(staff_token, control_user_match.group(1))
        )
    if method == "GET" and full_path == "/api/control/requests":
        return json_response(
            200, store.control.requests(staff_token, status=request.GET.get("status", ""))
        )
    if method == "GET" and full_path == "/api/control/subscriptions":
        return json_response(
            200,
            store.control.subscribers(
                staff_token,
                status=request.GET.get("status", ""),
                q=request.GET.get("q", ""),
                offset=int_param(request, "offset", 0, 0, 100000),
                limit=int_param(request, "limit", 50, 1, 100),
            ),
        )
    if method == "GET" and full_path == "/api/control/audit":
        return json_response(200, store.control.audit(staff_token))
    if method == "GET" and full_path == "/api/control/entitlements/options":
        return json_response(200, store.control.entitlement_options(staff_token))
    if method == "GET" and full_path == "/api/control/stories":
        return json_response(
            200,
            store.control.stories(
                staff_token,
                q=request.GET.get("q", ""),
                category=request.GET.get("category", ""),
                premium=request.GET.get("premium", ""),
                status=request.GET.get("status", ""),
            ),
        )
    control_story_match = CONTROL_STORY_RE.fullmatch(full_path)
    if method == "GET" and control_story_match:
        return json_response(
            200, store.control.story(staff_token, control_story_match.group(1))
        )
    if method == "GET" and full_path == "/api/control/pricing":
        return json_response(200, store.control.pricing(staff_token))

    if method not in ("GET", "HEAD"):
        write_check(request)

    if method == "POST" and full_path == "/api/auth/google":
        store.rate("google-login", client_ip(request), 20, 15 * 60000)
        body = json_body(request)
        if (
            not isinstance(body, dict)
            or any(key not in ("credential", "link") for key in body)
            or ("link" in body and not isinstance(body["link"], bool))
        ):
            raise ApiError(400, "So‘rov noto‘g‘ri.")
        nonce = request.COOKIES.get(GOOGLE_NONCE_COOKIE)
        claims = get_google_verifier()(body["credential"], nonce)
        result = store.family.google_login(
            token, claims, nonce, body.get("link") is True
        )
        if body.get("link"):
            return json_response(200, result)
        session_token = result.pop("token")
        remember = result.pop("remember", False)
        response = json_response(200, result)
        set_session_cookie(response, session_token, remember)
        return response

    if method == "POST" and full_path == "/api/parent/unlock":
        return json_response(200, store.family.unlock_parent(token, json_body(request)))
    if method == "POST" and full_path == "/api/parent/lock":
        json_body(request)
        return json_response(200, store.family.lock_parent(token))
    if method == "POST" and full_path == "/api/parent/pin":
        return json_response(200, store.family.set_parent_pin(token, json_body(request)))
    if method == "POST" and full_path == "/api/parent/videos":
        return json_response(200, store.save_story_video(token, json_body(request)))
    if method == "POST" and full_path == "/api/parent/videos/remove":
        return json_response(200, store.remove_story_video(token, json_body(request)))

    if method == "POST" and full_path == "/api/subscribe/checkout":
        store.rate("subscribe", client_ip(request), 10, 3600000)
        return json_response(200, store.subscribe(token, json_body(request)))

    if method == "POST" and full_path == "/api/subscribe/request":
        return json_response(201, store.subscribe_request(token, json_body(request)))

    if method == "POST" and full_path == "/api/auth/password-change":
        return json_response(200, store.change_password(token, json_body(request)))

    # -- staff control panel (write) ---------------------------------------

    if method == "POST" and full_path == "/api/control/login":
        result = store.staff_login(json_body(request), client_ip(request))
        panel_token = result.pop("token")
        response = json_response(200, result)
        set_staff_cookie(response, panel_token)
        return response

    if method == "POST" and full_path == "/api/control/logout":
        # Drops the panel row and its cookie; the family session is untouched.
        json_body(request)
        store.logout(staff_token, scope=Session.STAFF_SCOPE)
        response = json_response(200, {"ok": True})
        set_staff_cookie(response, "")
        return response

    if method == "POST" and full_path == "/api/control/password":
        return json_response(
            200, store.staff_change_password(staff_token, json_body(request))
        )

    if method == "POST" and full_path == "/api/control/users":
        return json_response(201, store.control.create_user(staff_token, json_body(request)))

    if method == "POST" and full_path == "/api/control/stories":
        return json_response(
            201, store.control.create_story(staff_token, json_body(request, MAX_STORY_BODY))
        )

    if control_story_match:
        story_id = control_story_match.group(1)
        if method == "PATCH":
            return json_response(
                200,
                store.control.update_story(
                    staff_token, story_id, json_body(request, MAX_STORY_BODY)
                ),
            )
        if method == "DELETE":
            return json_response(200, store.control.delete_story(staff_token, story_id))

    control_entitlement_match = CONTROL_ENTITLEMENT_RE.fullmatch(full_path)
    if method == "POST" and control_entitlement_match:
        return json_response(
            200,
            store.control.grant_entitlement(
                staff_token, control_entitlement_match.group(1), json_body(request)
            ),
        )

    control_entitlement_item_match = CONTROL_ENTITLEMENT_ITEM_RE.fullmatch(full_path)
    if method == "DELETE" and control_entitlement_item_match:
        uid, kind, key = control_entitlement_item_match.groups()
        return json_response(200, store.control.revoke_entitlement(staff_token, uid, kind, key))

    # -- paid content (pricing) ---------------------------------------------
    if method == "POST" and CONTROL_NEW_PLAN_RE.fullmatch(full_path):
        return json_response(201, store.control.create_plan(staff_token, json_body(request)))

    control_plan_match = CONTROL_PLAN_RE.fullmatch(full_path)
    if method == "PATCH" and control_plan_match:
        return json_response(
            200,
            store.control.update_plan(
                staff_token, control_plan_match.group(1), json_body(request)
            ),
        )

    control_theme_price_match = CONTROL_THEME_PRICE_RE.fullmatch(full_path)
    if method == "PATCH" and control_theme_price_match:
        return json_response(
            200,
            store.control.update_theme_price(
                staff_token, control_theme_price_match.group(1), json_body(request)
            ),
        )

    control_action_match = CONTROL_USER_ACTION_RE.fullmatch(full_path)
    if method == "DELETE" and control_action_match:
        # Only the subscription is cancellable; a password cannot be un-reset.
        if control_action_match.group(2) != "subscription":
            raise ApiError(405, "Bu amal mavjud emas.", "method_not_allowed")
        return json_response(
            200, store.control.cancel_subscription(staff_token, control_action_match.group(1))
        )
    if method == "POST" and control_action_match:
        uid, action = control_action_match.groups()
        if action == "subscription":
            return json_response(
                200, store.control.grant_subscription(staff_token, uid, json_body(request))
            )
        return json_response(200, store.control.reset_password(staff_token, uid))

    control_request_match = CONTROL_REQUEST_RE.fullmatch(full_path)
    if method == "POST" and control_request_match:
        request_id, action = control_request_match.groups()
        return json_response(
            200,
            store.control.review_request(
                staff_token, int(request_id), action == "approve", json_body(request)
            ),
        )

    if method == "POST" and full_path == "/api/shop/purchase":
        store.rate("purchase", client_ip(request), 30, 3600000)
        return json_response(200, store.purchase(token, json_body(request)))

    if method == "POST" and full_path in ("/api/auth/register", "/api/auth/login"):
        body = json_body(request)
        result = (
            store.register(body, client_ip(request))
            if full_path.endswith("register")
            else store.login(body, client_ip(request))
        )
        session_token = result.pop("token")
        remember = result.pop("remember", False)
        response = json_response(200, result)
        set_session_cookie(response, session_token, remember)
        return response

    if method == "POST" and full_path == "/api/auth/password-reset/confirm":
        result = store.confirm_password_reset(json_body(request), client_ip(request))
        session_token = result.pop("token")
        remember = result.pop("remember", False)
        response = json_response(200, result)
        set_session_cookie(response, session_token, remember)
        return response

    if method == "POST" and full_path == "/api/auth/logout":
        json_body(request)
        store.logout(token)
        response = json_response(200, {"ok": True})
        set_session_cookie(response, "")
        return response

    if method == "POST" and full_path == "/api/children":
        return json_response(201, store.create_child(token, json_body(request)))

    child_match = CHILD_RE.fullmatch(full_path)
    if child_match:
        child_id = child_match.group(1)
        if method == "PATCH":
            return json_response(200, store.update_child(token, child_id, json_body(request)))
        if method == "DELETE":
            return json_response(200, store.delete_child(token, child_id))

    action_match = ACTION_RE.fullmatch(full_path)
    if action_match:
        child_id, action = action_match.groups()
        if method == "GET" and action == "progress":
            return json_response(200, store.progress(token, child_id))
        if method == "POST" and action == "select":
            json_body(request)
            return json_response(200, store.select_child(token, child_id))
        if method == "POST" and action == "activity":
            return json_response(200, store.family.activity(token, child_id, json_body(request)))
        if method == "POST" and action == "events":
            return json_response(200, store.apply_events(token, child_id, json_body(request)))

    raise ApiError(404, "Manzil topilmadi.", "not_found")


@csrf_exempt
def api(request, path=None):
    try:
        return dispatch(request, path)
    except ApiError as error:
        return json_response(
            error.status, {"error": str(error), "code": error.code}, error.retry_after
        )
    except Exception:
        logger.exception("API request failed")
        return json_response(
            500,
            {"error": "Serverda xatolik. Qayta urinib ko‘ring.", "code": "server_error"},
        )
