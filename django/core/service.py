"""Session/auth store ported from server/store.mjs onto the Django ORM.

Every endpoint semantic, validation message and status code matches the Node
implementation so the React client and the ported test suite behave
identically. Sessions are custom rows (core_session), not Django sessions;
the bearer token lives in the wbooks_session cookie and only its SHA-256
digest is stored.
"""

import math
from datetime import datetime, timezone
from uuid import uuid4

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import F, Q

from .catalog import get_catalog, story_by_id
from .control import Control
from .family import Family
from .helpers import (
    ApiError,
    AVATARS,
    CONTROL_CHARS,
    DUMMY_HASH,
    EVENT_ID_RE,
    digest,
    event_payload_hash,
    iso,
    keys,
    new_token,
    normalize_theme,
    now_dt,
    password_hash,
    password_matches,
    require_value,
    valid_email,
    valid_password,
    valid_phone,
)
from .models import (
    Child,
    Event,
    PasswordResetToken,
    Purchase,
    QuizResult,
    RateLimit,
    ReadingProgress,
    Session,
    Story,
    StoryVideo,
    Subscription,
    SubscriptionPlan,
    SubscriptionRequest,
    User,
)
from .notify import notify_admin
from . import pricing
from .youtube import canonical_youtube_url

PREMIUM_PLAN_SLUGS = {"premium-oila", "vip"}
# Fallback one-off shop prices for the premium reading worlds (so’m), used only
# when the pricing table has no rows (an unmigrated database). The staff panel edits
# the database copy through core.pricing.
THEME_PRICES = {"kitty": 9000, "ghost": 9000}


class Store:
    session_days = 7
    remember_days = 30
    # Panel sign-ins are shorter than a family's: an unattended admin tab should
    # fall back to a password, not stay open for a month.
    staff_session_hours = 12

    def __init__(self):
        self.family = Family(self)
        self.control = Control(self)

    def clock(self):
        # Settings-backed so tests can freeze time via override_settings.
        return settings.CLOCK()

    # -- request plumbing ---------------------------------------------------

    def session(self, token, scope=Session.APP_SCOPE):
        """Look a bearer token up, restricted to one kind of sign-in.

        The family app and the control panel hold separate cookies, and a row
        only authenticates inside its own scope: a staff token never opens
        `/api/session`, an app token never opens `/api/control/*`.
        """
        if not isinstance(token, str) or not token:
            return None
        return (
            Session.objects.select_related("user", "selected_child")
            .filter(
                token_hash=digest(token),
                scope=scope,
                expires_at__gt=self.clock(),
            )
            .first()
        )

    def authenticated(self, token, scope=Session.APP_SCOPE):
        current = self.session(token, scope)
        if not current:
            raise ApiError(401, "Akkauntga qayta kiring.", "unauthorized")
        return current

    def owned(self, token, id_value):
        current = self.authenticated(token)
        child = current.user.children.filter(uid=id_value).first()
        if not child:
            raise ApiError(404, "Profil topilmadi.", "not_found")
        return current, child

    def rate(self, action, key, limit, window_ms):
        bucket = digest(f"{action}:{key}")
        now = self.clock()
        RateLimit.objects.filter(reset_at__lt=now).delete()
        old = RateLimit.objects.filter(bucket=bucket).first()
        if old and old.count >= limit:
            raise ApiError(
                429,
                "Urinishlar ko‘payib ketdi. Birozdan keyin qayta urinib ko‘ring.",
                "rate_limited",
                retry_after=math.ceil((old.reset_at - now) / 1000),
            )
        if old:
            RateLimit.objects.filter(pk=old.pk).update(count=F("count") + 1)
        else:
            RateLimit.objects.create(bucket=bucket, count=1, reset_at=now + window_ms)

    def clear_rate(self, action, key):
        RateLimit.objects.filter(bucket=digest(f"{action}:{key}")).delete()

    # -- session view --------------------------------------------------------

    def public_child(self, child):
        return {
            "id": child.uid,
            "name": child.name,
            "avatar": child.avatar,
            "createdAt": iso(child.created_at),
        }

    def session_view(self, token):
        current = self.session(token)
        if not current:
            return {
                "user": None,
                "children": [],
                "selectedChildId": None,
                "parent": None,
                "subscription": None,
                "entitlements": {"stories": [], "themes": []},
            }
        children = list(current.user.children.all())
        return {
            "user": {
                "id": current.user.uid,
                "email": current.user.email,
                "phone": current.user.phone,
                "name": current.user.name,
                "isStaff": current.user.is_staff,
                "mustChangePassword": current.user.must_change_password,
            },
            "parent": self.family.parent_state(token),
            "children": [self.public_child(child) for child in children],
            "selectedChildId": (
                current.selected_child.uid
                if current.selected_child_id
                else (children[0].uid if children else None)
            ),
            "subscription": self.active_subscription(current.user),
            "entitlements": self.owned_items(current.user),
        }

    # -- subscription ---------------------------------------------------------

    def owned_items(self, user):
        """Stories and themes open without a subscription.

        Rows with a deadline count only while it has not passed, so a staff
        grant ("Ruxsat") expires on its own.
        """
        now = self.clock()
        rows = Purchase.objects.filter(user=user).filter(
            Q(expires_at__isnull=True) | Q(expires_at__gt=now)
        )
        return {
            "stories": sorted(row.item_key for row in rows if row.kind == "story"),
            "themes": sorted(row.item_key for row in rows if row.kind == "theme"),
        }

    def access_level(self, user):
        subscription = self.active_subscription(user)
        slug = subscription["plan"] if subscription else None
        return {
            "plan": slug,
            "premium": slug in PREMIUM_PLAN_SLUGS,
            "vip": slug == "vip",
            **self.owned_items(user),
        }

    def _active_subscription_row(self, user):
        return (
            Subscription.objects.select_related("plan")
            .filter(user=user, expires_at__gt=self.clock())
            .first()
        )

    def max_children_for(self, user):
        row = self._active_subscription_row(user)
        if not row:
            return 1
        if row.plan.max_children is None:
            return 6
        return max(1, min(6, row.plan.max_children))

    def active_subscription(self, user):
        row = self._active_subscription_row(user)
        if not row:
            return None
        return {
            "plan": row.plan.slug,
            "planName": row.plan.name,
            "provider": row.provider,
            "maxChildren": row.plan.max_children,
            "expiresAt": iso(
                datetime.fromtimestamp(row.expires_at / 1000, tz=timezone.utc)
            ),
        }

    def subscribe(self, token, body):
        keys(body, ["plan"])
        self.family.require_parent(token)
        plan = SubscriptionPlan.objects.filter(
            slug=body.get("plan"), active=True
        ).first()
        if not plan:
            raise ApiError(404, "Tarif topilmadi.", "not_found")
        # Online checkout is not wired up yet: never grant a plan without a
        # real payment. The shop UI sends parents to Telegram instead.
        raise ApiError(
            402,
            "To‘lovni rasmiylashtirish uchun Telegram’da @idrok_admin ga yozing.",
            "manual_payment",
        )

    def purchase(self, token, body):
        """One-off purchases are manual too: validate, then point to Telegram."""
        keys(body, ["kind", "key"])
        self.family.require_parent(token)
        kind = body.get("kind")
        item = body.get("key")
        require_value(
            kind in ("story", "theme")
            and isinstance(item, str)
            and 0 < len(item) <= 64,
            "Xarid so‘rovi noto‘g‘ri.",
        )
        if kind == "story":
            story = Story.objects.filter(story_id=item).first()
            if not story or story.price <= 0:
                raise ApiError(404, "Bu kitob sotilmaydi.", "not_found")
            price = story.price
        else:
            price = pricing.theme_price(item)
            if not price:
                raise ApiError(404, "Bu mavzu sotilmaydi.", "not_found")
        raise ApiError(
            402,
            "Xaridni rasmiylashtirish uchun Telegram’da @idrok_admin ga yozing.",
            "manual_payment",
        )

    def public_request(self, req):
        return {
            "id": req.pk,
            "plan": req.plan.slug if req.plan else None,
            "planName": req.plan.name if req.plan else "Maslahat kerak",
            "name": req.name,
            "contact": req.contact,
            "note": req.note,
            "status": req.status,
            "createdAt": iso(req.created_at),
            "reviewedAt": iso(req.reviewed_at),
            "reviewNote": req.review_note,
        }

    def subscribe_request(self, token, body):
        """The shop's application form: save a pending request for staff review.

        Payment stays manual (Telegram/cash); approving in the panel creates
        the Subscription. No SMS verification in the MVP. An empty plan means
        "Maslahat kerak" — staff contacts the parent and grants the plan later.
        """
        keys(body, ["plan", "contact", "note", "name"])
        current = self.family.require_parent(token)
        slug = body.get("plan") or ""
        plan = None
        if slug:
            plan = SubscriptionPlan.objects.filter(slug=slug, active=True).first()
            if not plan:
                raise ApiError(404, "Tarif topilmadi.", "not_found")
        name = body.get("name", "")
        contact = body.get("contact", "")
        note = body.get("note", "")
        require_value(
            isinstance(name, str) and len(name.strip()) <= 120
            and not CONTROL_CHARS.search(name),
            "Ism 120 belgidan oshmasin.",
        )
        require_value(
            isinstance(contact, str) and len(contact.strip()) <= 120
            and not CONTROL_CHARS.search(contact),
            "Aloqa ma’lumoti 120 belgidan oshmasin.",
        )
        require_value(
            isinstance(note, str) and len(note.strip()) <= 500
            and not CONTROL_CHARS.search(note),
            "Izoh 500 belgidan oshmasin.",
        )
        self.rate("subscribe-request", current.user.uid, 5, 3600000)
        pending = SubscriptionRequest.objects.filter(
            user=current.user, status="pending"
        )
        pending = pending.filter(plan=plan) if plan else pending.filter(plan__isnull=True)
        if pending.exists():
            raise ApiError(
                409,
                "Bu tarif uchun arizangiz allaqachon ko‘rib chiqilmoqda."
                if plan
                else "Maslahat arizangiz allaqachon ko‘rib chiqilmoqda.",
                "request_pending",
            )
        req = SubscriptionRequest.objects.create(
            user=current.user,
            plan=plan,
            name=name.strip(),
            contact=contact.strip(),
            note=note.strip(),
        )
        notify_admin(
            "📥 Yangi obuna arizasi\n"
            f"Hisob: {current.user.email or current.user.phone}\n"
            f"Ism: {req.name or '—'}\n"
            + (f"Tarif: {plan.name} ({plan.slug})\n" if plan else "Tarif: Maslahat kerak\n")
            + f"Aloqa: {req.contact or '—'}\n"
            f"Izoh: {req.note or '—'}\n"
            f"Ariza #{req.pk} — boshqaruv panelida ko‘rib chiqing."
        )
        return {"request": self.public_request(req)}

    def issue_session(self, user, remember=False):
        token = new_token()
        days = self.remember_days if remember else self.session_days
        Session.objects.filter(expires_at__lte=self.clock()).delete()
        Session.objects.create(
            token_hash=digest(token),
            user=user,
            expires_at=self.clock() + days * 86400000,
        )
        User.objects.filter(pk=user.pk).update(last_login_at=now_dt())
        self.family.unlock_session(token)
        # `remember` travels back to the view so the cookie's lifetime matches
        # the session row (7 days, or 30 when "Meni eslab qol" was ticked).
        return {**self.session_view(token), "token": token, "remember": remember}

    # -- auth -----------------------------------------------------------------

    def register(self, body, ip):
        keys(body, ["email", "phone", "password", "name", "remember"])
        require_value(
            body.get("phone") is not None or body.get("email") is not None,
            "Telefon raqam yoki e-mail kiriting.",
        )
        secret = valid_password(body["password"])
        phone = valid_phone(body["phone"]) if body.get("phone") is not None else None
        address = valid_email(body["email"]) if body.get("email") is not None else None
        name = body.get("name", "")
        require_value(
            isinstance(name, str) and len(name.strip()) <= 60
            and not CONTROL_CHARS.search(name),
            "Ism 60 belgidan oshmasin.",
        )
        remember = body.get("remember", False)
        require_value(isinstance(remember, bool), "So‘rov noto‘g‘ri.")
        self.rate("register", ip, settings.WBOOKS_REGISTER_LIMIT, 3600000)
        hash_value = password_hash(secret)
        user = User(
            uid=str(uuid4()),
            email=address,
            phone=phone,
            name=name.strip(),
            password_hash=hash_value,
        )
        try:
            with transaction.atomic():
                user.save()
        except IntegrityError:
            if phone and User.objects.filter(phone=phone).exists():
                raise ApiError(
                    409,
                    "Bu telefon raqam bilan akkaunt bor. Kirish bo‘limidan foydalaning.",
                    "already_registered",
                )
            if address and User.objects.filter(email=address).exists():
                raise ApiError(
                    409,
                    "Bu e-mail bilan akkaunt bor. Kirish bo‘limidan foydalaning.",
                    "already_registered",
                )
            raise
        return self.issue_session(user, remember=remember)

    def login(self, body, ip):
        keys(body, ["email", "phone", "password", "remember"])
        self.rate("login", ip, settings.WBOOKS_LOGIN_LIMIT, 900000)
        secret = (
            body["password"]
            if isinstance(body["password"], str) and len(body["password"]) <= 128
            else ""
        )
        remember = body.get("remember", False)
        require_value(isinstance(remember, bool), "So‘rov noto‘g‘ri.")
        if body.get("phone") is not None:
            phone = valid_phone(body["phone"])
            user = User.objects.filter(phone=phone).first()
            failure = "Telefon yoki parol noto‘g‘ri."
        else:
            address = (
                body["email"].strip().lower()
                if isinstance(body.get("email"), str)
                else ""
            )
            user = User.objects.filter(email=address).first()
            failure = "E-mail yoki parol noto‘g‘ri."
        matches = password_matches(
            secret,
            user.password_hash if user and user.password_enabled else DUMMY_HASH,
        )
        if not user or not user.password_enabled or not matches:
            raise ApiError(401, failure, "invalid_credentials")
        return self.issue_session(user, remember=remember)

    # -- staff (control panel) sessions ---------------------------------------
    #
    # The panel is a separate sign-in on purpose. It rides on its own cookie
    # (`wbooks_staff`, path-scoped to /api/control) and its own Session rows,
    # so signing into the panel cannot replace the child profile a family is
    # reading with, and signing out of the panel cannot end their session.

    def staff_public(self, user):
        return {
            "id": user.uid,
            "name": user.name,
            "email": user.email,
            "phone": user.phone,
            "isStaff": user.is_staff,
            "mustChangePassword": user.must_change_password,
        }

    def staff_login(self, body, ip):
        keys(body, ["phone", "email", "password"])
        self.rate("staff-login", ip, settings.WBOOKS_STAFF_LOGIN_LIMIT, 15 * 60000)
        secret = (
            body["password"]
            if isinstance(body["password"], str) and len(body["password"]) <= 128
            else ""
        )
        if body.get("phone") is not None:
            user = User.objects.filter(phone=valid_phone(body["phone"])).first()
        else:
            address = (
                body["email"].strip().lower() if isinstance(body.get("email"), str) else ""
            )
            user = User.objects.filter(email=address).first()
        matches = password_matches(
            secret,
            user.password_hash if user and user.password_enabled else DUMMY_HASH,
        )
        if not user or not user.password_enabled or not matches or not user.is_staff:
            # One status and one sentence for every failure — including an
            # account that exists but is not staff. The panel URL is secret, and
            # it must never become an account-existence oracle.
            raise ApiError(401, "Telefon yoki parol noto‘g‘ri.", "invalid_credentials")
        token = new_token()
        Session.objects.filter(expires_at__lte=self.clock()).delete()
        Session.objects.create(
            token_hash=digest(token),
            user=user,
            scope=Session.STAFF_SCOPE,
            expires_at=self.clock() + self.staff_session_hours * 3600000,
        )
        User.objects.filter(pk=user.pk).update(last_login_at=now_dt())
        return {"staff": self.staff_public(user), "token": token}

    def staff_view(self, token):
        """Answers `/api/control/session` — the panel's "who am I" probe.

        `require_staff` (not a bare session lookup) so a session that outlived
        the account's staff rights reports as unusable here too, exactly like it
        does on every data endpoint.
        """
        current = self.control.require_staff(token)
        return {"staff": self.staff_public(current.user)}

    def staff_change_password(self, token, body):
        """Panel-side password change (accounts minted by `create_staff`)."""
        keys(body, ["password"])
        current = self.control.require_staff(token)
        secret = valid_password(body["password"])
        with transaction.atomic():
            User.objects.filter(pk=current.user.pk).update(
                password_hash=password_hash(secret),
                password_enabled=True,
                must_change_password=False,
            )
            Session.objects.filter(
                user=current.user, scope=Session.STAFF_SCOPE
            ).exclude(pk=current.pk).delete()
        # `.update()` skips the in-memory instance, and the answer has to say the
        # flag is gone or the panel would ask for a new password again.
        current.user.refresh_from_db()
        return {"staff": self.staff_public(current.user)}

    def logout(self, token, scope=Session.APP_SCOPE):
        if token:
            Session.objects.filter(
                token_hash=digest(token), scope=scope
            ).delete()

    def change_password(self, token, body):
        """Self-service password change; also clears the admin-set temp flag."""
        keys(body, ["password"])
        current = self.authenticated(token)
        secret = valid_password(body["password"])
        with transaction.atomic():
            User.objects.filter(pk=current.user.pk).update(
                password_hash=password_hash(secret),
                password_enabled=True,
                must_change_password=False,
            )
            Session.objects.filter(user=current.user).exclude(pk=current.pk).delete()
        return self.session_view(token)

    # Password reset is admin-assisted: the parent contacts @idrok_admin and
    # Django Admin mints a one-time link (see core/admin.py). This endpoint
    # only consumes such a link.

    def confirm_password_reset(self, body, ip):
        keys(body, ["token", "password"])
        self.rate("reset-confirm", ip, settings.WBOOKS_RESET_LIMIT, 3600000)
        token = (
            body["token"]
            if isinstance(body["token"], str) and len(body["token"]) <= 128
            else ""
        )
        record = (
            PasswordResetToken.objects.select_related("user")
            .filter(
                token_hash=digest(token),
                used_at__isnull=True,
                expires_at__gt=self.clock(),
            )
            .first()
        )
        if not record:
            raise ApiError(
                400,
                "Bu tiklash havolasi yaroqsiz yoki muddati tugagan. "
                "Qaytadan so‘rov yuboring.",
                "invalid_reset",
            )
        secret = valid_password(body["password"])
        with transaction.atomic():
            user = record.user
            user.password_hash = password_hash(secret)
            user.password_enabled = True
            user.save()
            record.used_at = now_dt()
            record.save(update_fields=["used_at"])
            # A reset invalidates every existing session for safety.
            Session.objects.filter(user=user).delete()
        return self.issue_session(user)

    # -- videos ---------------------------------------------------------------

    def video_overrides(self, token):
        current = self.session(token)
        if not current:
            return {}
        return {
            row.story_id: {
                "url": row.url,
                "title": row.title,
                "updatedAt": iso(row.updated_at),
            }
            for row in StoryVideo.objects.filter(user=current.user)
        }

    def save_story_video(self, token, body):
        keys(body, ["storyId", "url", "title"])
        current = self.family.require_parent(token)
        if not story_by_id(body.get("storyId")):
            raise ApiError(404, "Hikoya topilmadi.", "not_found")
        require_value(
            isinstance(body.get("url"), str)
            and len(body["url"]) <= 500
            and bool(canonical_youtube_url(body["url"])),
            "YouTube video havolasini tekshiring.",
        )
        require_value(
            isinstance(body.get("title"), str)
            and 1 <= len(body["title"].strip()) <= 120
            and not CONTROL_CHARS.search(body["title"]),
            "Video nomi 1–120 belgidan iborat bo‘lsin.",
        )
        url = canonical_youtube_url(body["url"])
        title = body["title"].strip()
        time = now_dt()
        StoryVideo.objects.update_or_create(
            user=current.user,
            story_id=body["storyId"],
            defaults={"url": url, "title": title, "updated_at": time},
        )
        return {
            "video": {
                "storyId": body["storyId"],
                "url": url,
                "title": title,
                "updatedAt": iso(time),
            }
        }

    def remove_story_video(self, token, body):
        keys(body, ["storyId"])
        current = self.family.require_parent(token)
        StoryVideo.objects.filter(
            user=current.user, story_id=body.get("storyId")
        ).delete()
        return {"ok": True}

    # -- children ---------------------------------------------------------------

    def create_child(self, token, body):
        keys(body, ["name", "avatar"])
        current = self.authenticated(token)
        require_value(
            isinstance(body.get("name"), str)
            and 1 <= len(body["name"].strip()) <= 30
            and not CONTROL_CHARS.search(body["name"]),
            "Ism 1–30 belgidan iborat bo‘lsin.",
        )
        require_value(body.get("avatar") in AVATARS, "Belgi tanlang.")
        user = current.user
        if user.pin_hash:
            self.family.require_parent(token)
        with transaction.atomic():
            limit = self.max_children_for(user)
            count = user.children.count()
            if count >= limit and limit < 6:
                message = (
                    "Tarifingizdagi farzand profillari limiti to‘ldi. Yana profil qo‘shish uchun obunani yangilang."
                    if self.active_subscription(user)
                    else "Tekin tarifda bitta bola profili bo‘ladi. Yana profil qo‘shish uchun obunani rasmiylashtiring."
                )
                raise ApiError(403, message, "child_limit")
            require_value(
                count < 6,
                "Bitta akkauntga ko‘pi bilan 6 profil qo‘shiladi.",
            )
            child = Child.objects.create(
                uid=str(uuid4()),
                user=user,
                name=body["name"].strip(),
                avatar=body["avatar"],
            )
            Session.objects.filter(pk=current.pk).update(selected_child=child)
            return self.session_view(token)

    def select_child(self, token, id_value):
        # Switching who is reading is a child-side action: no parent gate.
        current, _child = self.owned(token, id_value)
        Session.objects.filter(pk=current.pk).update(
            selected_child_id=_child.pk
        )
        return self.session_view(token)

    def update_child(self, token, id_value, body):
        current, child = self.owned(token, id_value)
        self.family.require_parent(token)
        keys(body, ["name", "avatar"])
        if "name" in body:
            require_value(
                isinstance(body["name"], str)
                and 1 <= len(body["name"].strip()) <= 30
                and not CONTROL_CHARS.search(body["name"]),
                "Ism 1–30 belgidan iborat bo‘lsin.",
            )
        if "avatar" in body:
            require_value(body["avatar"] in AVATARS, "Belgi tanlang.")
        with transaction.atomic():
            fields = {}
            if "name" in body:
                fields["name"] = body["name"].strip()
            if "avatar" in body:
                fields["avatar"] = body["avatar"]
            if fields:
                Child.objects.filter(pk=child.pk).update(**fields)
            return self.session_view(token)

    def delete_child(self, token, id_value):
        current, child = self.owned(token, id_value)
        self.family.require_parent(token)
        with transaction.atomic():
            Child.objects.filter(pk=child.pk).delete()
            remaining = list(current.user.children.all())
            next_selected = remaining[0] if remaining else None
            Session.objects.filter(pk=current.pk).update(
                selected_child=next_selected
            )
            return self.session_view(token)

    # -- progress and events -----------------------------------------------------

    def progress(self, token, id_value):
        current, child = self.owned(token, id_value)
        reading = {}
        for row in child.reading.all():
            entry = {"page": row.page, "startedAt": iso(row.started_at)}
            if row.completed_at:
                entry["completedAt"] = iso(row.completed_at)
            reading[row.story_id] = entry
        quizzes = {}
        for row in child.quizzes.all():
            quizzes[row.quiz_id] = {
                "score": row.score,
                "total": row.total,
                "attempts": row.attempts,
                "attemptedAt": iso(row.attempted_at),
            }
        return {
            "revision": child.revision,
            "progress": {
                "version": 1,
                "theme": normalize_theme(child.theme) or "classic",
                "reading": reading,
                "quizzes": quizzes,
            },
        }

    def validate_event(self, event):
        require_value(isinstance(event, dict), "Natija noto‘g‘ri.")
        require_value(
            isinstance(event.get("id"), str)
            and bool(EVENT_ID_RE.fullmatch(event["id"])),
            "Natija identifikatori noto‘g‘ri.",
        )
        event_type = event.get("type")
        if event_type == "theme":
            keys(event, ["id", "type", "theme"])
            theme = normalize_theme(event.get("theme"))
            require_value(theme, "Olam noto‘g‘ri.")
            event["theme"] = theme
        elif event_type == "reading":
            keys(event, ["id", "type", "storyId", "page", "complete"])
            story = story_by_id(event.get("storyId"))
            require_value(
                bool(story)
                and isinstance(event.get("page"), int)
                and not isinstance(event.get("page"), bool)
                and 0 <= event["page"] < story["pages"],
                "Kitob sahifasi noto‘g‘ri.",
            )
            require_value(
                isinstance(event.get("complete"), bool)
                and (not event["complete"] or event["page"] == story["pages"] - 1),
                "Kitob oxirigacha o‘qilsin.",
            )
        elif event_type == "quiz":
            keys(event, ["id", "type", "quizId", "answers"])
            quiz = (
                get_catalog()["general"]
                if event.get("quizId") == "general"
                else story_by_id(event.get("quizId"))
            )
            require_value(
                bool(quiz)
                and isinstance(event.get("answers"), list)
                and len(event["answers"]) == len(quiz["answers"])
                and all(
                    isinstance(answer, int)
                    and not isinstance(answer, bool)
                    and 0 <= answer < quiz["options"][index]
                    for index, answer in enumerate(event["answers"])
                ),
                "Savol javoblari noto‘g‘ri.",
            )
        else:
            raise ApiError(400, "Natija turi noto‘g‘ri.")

    def apply_events(self, token, id_value, body):
        current, child = self.owned(token, id_value)
        keys(body, ["events"])
        require_value(
            isinstance(body.get("events"), list)
            and 1 <= len(body["events"]) <= 50,
            "Bir so‘rovda 1–50 ta natija yuborilsin.",
        )
        access = self.access_level(current.user)
        paid_themes = pricing.premium_themes()
        for event in body["events"]:
            self.validate_event(event)
            if (
                not access["premium"]
                and event["type"] == "theme"
                and event["theme"] in paid_themes
                and event["theme"] not in access["themes"]
            ):
                raise ApiError(
                    402,
                    "Bu olam premium obunaga kiradi. Ota-onangizdan so‘rang!",
                    "premium_required",
                )
            story_id = (
                event.get("storyId")
                if event["type"] == "reading"
                else (
                    event.get("quizId")
                    if event["type"] == "quiz" and event.get("quizId") != "general"
                    else None
                )
            )
            story = story_by_id(story_id) if story_id else None
            if story:
                premium_story = bool(story.get("premium"))
                priced = int(story.get("price") or 0) > 0
                if premium_story or priced:
                    allowed = (
                        story_id in access["stories"]
                        or access["vip"]
                        or (premium_story and access["premium"])
                    )
                    if not allowed:
                        raise ApiError(
                            402,
                            "Bu kitob alohida sotiladi yoki premium obunaga kiradi. "
                            "Ota-onangizdan so‘rang!",
                            "premium_required",
                        )
        with transaction.atomic():
            for event in body["events"]:
                payload = event_payload_hash(event)
                old = Event.objects.filter(
                    child=child, event_id=event["id"]
                ).first()
                if old:
                    if old.payload_hash != payload:
                        raise ApiError(
                            409,
                            "Natija identifikatori qayta ishlatilgan.",
                            "event_conflict",
                        )
                    continue
                time = now_dt()
                if event["type"] == "theme":
                    Child.objects.filter(pk=child.pk).update(theme=event["theme"])
                elif event["type"] == "reading":
                    row = ReadingProgress.objects.filter(
                        child=child, story_id=event["storyId"]
                    ).first()
                    if row:
                        row.page = event["page"]
                        row.completed_at = row.completed_at or (
                            time if event["complete"] else None
                        )
                        row.save(update_fields=["page", "completed_at"])
                    else:
                        ReadingProgress.objects.create(
                            child=child,
                            story_id=event["storyId"],
                            page=event["page"],
                            started_at=time,
                            completed_at=time if event["complete"] else None,
                        )
                else:
                    if event["quizId"] != "general":
                        reading_row = ReadingProgress.objects.filter(
                            child=child, story_id=event["quizId"]
                        ).first()
                        if not reading_row or not reading_row.completed_at:
                            raise ApiError(
                                409,
                                "Avval kitobni o‘qib tugating.",
                                "reading_required",
                            )
                    quiz = (
                        get_catalog()["general"]
                        if event["quizId"] == "general"
                        else story_by_id(event["quizId"])
                    )
                    score = sum(
                        1
                        for index, answer in enumerate(event["answers"])
                        if answer == quiz["answers"][index]
                    )
                    result = QuizResult.objects.filter(
                        child=child, quiz_id=event["quizId"]
                    ).first()
                    if result:
                        result.score = max(result.score, score)
                        result.attempts += 1
                        result.attempted_at = time
                        result.save(
                            update_fields=["score", "attempts", "attempted_at"]
                        )
                    else:
                        QuizResult.objects.create(
                            child=child,
                            quiz_id=event["quizId"],
                            score=score,
                            total=len(quiz["answers"]),
                            attempts=1,
                            attempted_at=time,
                        )
                self.family.log_event(
                    child,
                    (
                        {**event, "attemptScore": score}
                        if event["type"] == "quiz"
                        else event
                    ),
                    time,
                )
                Event.objects.create(
                    child=child,
                    event_id=event["id"],
                    payload_hash=payload,
                    created_at=time,
                )
                Child.objects.filter(pk=child.pk).update(revision=F("revision") + 1)
        return self.progress(token, id_value)


store = Store()
