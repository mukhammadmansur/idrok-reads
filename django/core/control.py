"""Staff-only control panel API logic.

Authentication uses the panel's own cookie sessions (`wbooks_staff` →
core.Session rows with scope="staff", core.User.is_staff), NOT django.contrib
auth and NOT the family `wbooks_session` cookie — the two sign-ins are
independent. /admin stays a separate backup system.
Every mutation writes an AuditLog row. No secrets live here; Telegram
notifications are env-configured in notify.py.
"""

import secrets
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count, Q

from .helpers import (
    ApiError,
    CONTROL_CHARS,
    THEME_NAMES,
    day_key,
    iso,
    keys,
    now_dt,
    password_hash,
    require_value,
    valid_email,
    valid_password,
    valid_phone,
)
from .models import (
    AuditLog,
    Child,
    Identity,
    Purchase,
    Session,
    Story,
    Subscription,
    SubscriptionPlan,
    SubscriptionRequest,
    User,
)
from . import pricing
from . import stories

REQUEST_STATUSES = ("pending", "approved", "rejected")
# Staff may open an item for 30 or 90 days, or permanently (days=None).
GRANT_DURATIONS = (30, 90)
# The Obunachilar filter: a family is "active" while any subscription row of
# theirs still has runway, "expired" once the last one ran out.
SUBSCRIBER_STATUSES = ("active", "expired")
# One query per page is enough for this product's size; the cap keeps a
# runaway table from being pulled into memory.
SUBSCRIBER_SCAN = 2000


def plan_days(plan, override=None):
    if override is not None:
        require_value(
            isinstance(override, int) and not isinstance(override, bool)
            and 1 <= override <= 3650,
            "Kunlar 1–3650 oralig‘ida bo‘lsin.",
        )
        return override
    return 365 if plan.period == "/yil" else 30


def target_ref(user):
    """Who the action was about, copied into the audit payload.

    The `target_user` foreign key already points at the family, but it goes
    null when the account is deleted — and a journal line that says "an action
    happened to nobody" is what made staff read the raw JSON instead. Keeping a
    name/phone snapshot in `detail` means the row stays readable forever.
    """
    return {
        "name": user.name or "",
        "phone": user.phone,
        "email": user.email,
    }


def target_label(row):
    """Readable "Kimga" for both new rows (FK) and old ones (payload only)."""
    user = row.target_user
    if user is not None:
        return user.name or user.phone or user.email
    stored = (row.detail or {}).get("target")
    if isinstance(stored, dict):
        return stored.get("name") or stored.get("phone") or stored.get("email")
    return None


def approve_request_record(req, actor=None, days=None, note=""):
    """Shared by the staff panel and the Django admin backup action.

    Creates the Subscription automatically and marks the request reviewed.
    `actor` is a core.User staff account (None for /admin actions).
    """
    if req.status != "pending":
        raise ApiError(409, "Ariza allaqachon ko‘rib chiqilgan.", "request_reviewed")
    if req.plan_id is None:
        raise ApiError(
            409,
            "Maslahat arizasiga tarif biriktirilmagan. Mijoz bilan bog‘laning va "
            "«Obuna berish» orqali tarif bering.",
            "request_plan_missing",
        )
    now_ms = settings.CLOCK()
    with transaction.atomic():
        subscription = Subscription.objects.create(
            user=req.user,
            plan=req.plan,
            provider="manual",
            created_at=now_ms,
            expires_at=now_ms + plan_days(req.plan, days) * 86400000,
        )
        req.status = "approved"
        req.reviewed_by = actor
        req.reviewed_at = now_dt()
        req.review_note = note[:300]
        req.save(update_fields=["status", "reviewed_by", "reviewed_at", "review_note"])
        AuditLog.objects.create(
            actor=actor,
            action="request.approve",
            target_user=req.user,
            detail={
                "request": req.pk,
                "plan": req.plan.slug,
                "planName": req.plan.name,
                "subscription": subscription.pk,
                "target": target_ref(req.user),
            },
        )
    return subscription


def temp_password():
    # 12 chars — satisfies the 12–128 password policy.
    return secrets.token_urlsafe(9)


class Control:
    def __init__(self, store):
        self.store = store

    def require_staff(self, token):
        """Only a panel-scoped session of a staff account reaches this far.

        Two guards, both needed: the lookup is restricted to `staff` rows, so a
        family cookie cannot be replayed here even when its owner is staff; and
        the account check still runs, so a panel session opened before someone
        lost their staff rights stops working the moment the flag is cleared.
        """
        current = self.store.authenticated(token, scope=Session.STAFF_SCOPE)
        if not current.user.is_staff:
            raise ApiError(403, "Bu bo‘lim faqat xodimlar uchun.", "staff_required")
        return current

    # -- dashboard ----------------------------------------------------------

    def overview(self, token):
        self.require_staff(token)
        now = self.store.clock()
        parents = User.objects.filter(is_staff=False)
        parent_count = parents.count()
        linked = Identity.objects.filter(provider="google").values_list("user_id", flat=True)
        google_linked = parents.filter(id__in=linked).count()
        today = day_key(now)
        day_start = datetime.strptime(today, "%Y-%m-%d").replace(tzinfo=timezone.utc) - timedelta(hours=5)
        name_rows = (
            Child.objects.values("name")
            .annotate(count=Count("id"))
            .order_by("-count", "name")[:300]
        )
        return {
            "generatedAt": iso(datetime.fromtimestamp(now / 1000, tz=timezone.utc)),
            "counts": {
                "parents": parent_count,
                "children": Child.objects.count(),
                "activeSubscriptions": Subscription.objects.filter(expires_at__gt=now).count(),
                "todayRegistrations": User.objects.filter(created_at__gte=day_start).count(),
                "pendingRequests": SubscriptionRequest.objects.filter(status="pending").count(),
                "googleLinked": google_linked,
                "googleNotLinked": parent_count - google_linked,
                "staff": User.objects.filter(is_staff=True).count(),
            },
            "childNames": [{"name": row["name"], "count": row["count"]} for row in name_rows],
        }

    # -- users ----------------------------------------------------------------

    def _brief(self, user):
        return {
            "id": user.uid,
            "name": user.name,
            "email": user.email,
            "phone": user.phone,
            "isStaff": user.is_staff,
            "mustChangePassword": user.must_change_password,
            "googleLinked": any(i.provider == "google" for i in user.identities.all()),
            "children": [
                {"id": c.uid, "name": c.name, "avatar": c.avatar}
                for c in user.children.all()
            ],
            "subscription": self.store.active_subscription(user),
            "lastLoginAt": iso(user.last_login_at),
            "createdAt": iso(user.created_at),
        }

    def users(self, token, q="", offset=0, limit=50):
        self.require_staff(token)
        require_value(isinstance(q, str) and len(q) <= 100, "Qidiruv so‘rovi noto‘g‘ri.")
        qs = User.objects.all().order_by("-created_at", "-id")
        q = q.strip()
        if q:
            qs = qs.filter(
                Q(name__icontains=q)
                | Q(phone__icontains=q)
                | Q(email__icontains=q)
                | Q(children__name__icontains=q)
            ).distinct()
        total = qs.count()
        rows = qs.prefetch_related("children", "identities")[offset:offset + limit]
        return {"total": total, "users": [self._brief(user) for user in rows]}

    def _find_user(self, uid):
        user = User.objects.filter(uid=uid).first()
        if not user:
            raise ApiError(404, "Foydalanuvchi topilmadi.", "not_found")
        return user

    def user_detail(self, token, uid):
        self.require_staff(token)
        user = (
            User.objects.prefetch_related("children", "identities")
            .filter(uid=uid)
            .first()
        )
        if not user:
            raise ApiError(404, "Foydalanuvchi topilmadi.", "not_found")
        now = self.store.clock()
        children = []
        for child in user.children.all():
            children.append(
                {
                    "id": child.uid,
                    "name": child.name,
                    "avatar": child.avatar,
                    "createdAt": iso(child.created_at),
                    "completedBooks": child.reading.filter(completed_at__isnull=False).count(),
                    "lastActiveAt": iso(child.last_active_at),
                }
            )
        subscriptions = [
            {
                "plan": row.plan.slug,
                "planName": row.plan.name,
                "provider": row.provider,
                "createdAt": iso(datetime.fromtimestamp(row.created_at / 1000, tz=timezone.utc)),
                "expiresAt": iso(datetime.fromtimestamp(row.expires_at / 1000, tz=timezone.utc)),
                "active": row.expires_at > now,
            }
            for row in user.subscriptions.select_related("plan").order_by("-expires_at")
        ]
        requests = [
            self.store.public_request(req)
            for req in user.subscription_requests.select_related("plan")[:20]
        ]
        return {
            **self._brief(user),
            "children": children,
            "subscriptions": subscriptions,
            "requests": requests,
            "entitlements": [
                self._entitlement(row, now)
                for row in user.purchases.select_related("granted_by").order_by("-created_at")
            ],
        }

    # -- subscription requests --------------------------------------------------

    def requests(self, token, status=""):
        self.require_staff(token)
        require_value(status in ("",) + REQUEST_STATUSES, "Status noto‘g‘ri.")
        qs = SubscriptionRequest.objects.select_related("user", "plan")
        if status:
            qs = qs.filter(status=status)
        return {
            "requests": [
                {
                    **self.store.public_request(req),
                    "user": {
                        "id": req.user.uid,
                        "name": req.user.name,
                        "email": req.user.email,
                        "phone": req.user.phone,
                    },
                }
                for req in qs[:200]
            ]
        }

    def review_request(self, token, request_id, approve, body=None):
        staff = self.require_staff(token)
        body = body or {}
        keys(body, ["note", "days"])
        note = body.get("note", "")
        require_value(
            isinstance(note, str) and len(note) <= 300 and not CONTROL_CHARS.search(note),
            "Izoh 300 belgidan oshmasin.",
        )
        req = (
            SubscriptionRequest.objects.select_related("plan", "user")
            .filter(pk=request_id)
            .first()
        )
        if not req:
            raise ApiError(404, "Ariza topilmadi.", "not_found")
        if approve:
            approve_request_record(req, actor=staff.user, days=body.get("days"), note=note)
        else:
            if req.status != "pending":
                raise ApiError(409, "Ariza allaqachon ko‘rib chiqilgan.", "request_reviewed")
            req.status = "rejected"
            req.reviewed_by = staff.user
            req.reviewed_at = now_dt()
            req.review_note = note[:300]
            req.save(update_fields=["status", "reviewed_by", "reviewed_at", "review_note"])
            AuditLog.objects.create(
                actor=staff.user,
                action="request.reject",
                target_user=req.user,
                detail={
                    "request": req.pk,
                    "plan": req.plan.slug if req.plan else None,
                    "planName": req.plan.name if req.plan else None,
                    "target": target_ref(req.user),
                },
            )
        return {"request": self.store.public_request(req)}

    # -- staff mutations ---------------------------------------------------------

    def create_user(self, token, body):
        staff = self.require_staff(token)
        keys(body, ["phone", "email", "name", "plan", "password"])
        require_value(
            body.get("phone") is not None or body.get("email") is not None,
            "Telefon raqam yoki e-mail kiriting.",
        )
        phone = valid_phone(body["phone"]) if body.get("phone") is not None else None
        address = valid_email(body["email"]) if body.get("email") is not None else None
        name = body.get("name", "")
        require_value(
            isinstance(name, str) and len(name.strip()) <= 60 and not CONTROL_CHARS.search(name),
            "Ism 60 belgidan oshmasin.",
        )
        secret = body.get("password") or temp_password()
        valid_password(secret)
        plan = None
        if body.get("plan"):
            plan = SubscriptionPlan.objects.filter(slug=body["plan"], active=True).first()
            if not plan:
                raise ApiError(404, "Tarif topilmadi.", "not_found")
        try:
            with transaction.atomic():
                user = User.objects.create(
                    uid=str(uuid4()),
                    email=address,
                    phone=phone,
                    name=name.strip(),
                    password_hash=password_hash(secret),
                    must_change_password=True,
                )
                subscription = None
                if plan:
                    now = self.store.clock()
                    subscription = Subscription.objects.create(
                        user=user,
                        plan=plan,
                        provider="manual",
                        created_at=now,
                        expires_at=now + plan_days(plan) * 86400000,
                    )
                AuditLog.objects.create(
                    actor=staff.user,
                    action="user.create",
                    target_user=user,
                    detail={
                        "plan": plan.slug if plan else None,
                        "planName": plan.name if plan else None,
                        "target": target_ref(user),
                    },
                )
        except IntegrityError:
            raise ApiError(
                409,
                "Bu telefon yoki e-mail bilan akkaunt allaqachon bor.",
                "already_registered",
            )
        return {
            "user": self._brief(user),
            "tempPassword": secret,
            "subscription": self.store.active_subscription(user) if subscription else None,
        }

    def grant_subscription(self, token, uid, body):
        staff = self.require_staff(token)
        keys(body, ["plan", "days"])
        user = self._find_user(uid)
        plan = SubscriptionPlan.objects.filter(slug=body.get("plan"), active=True).first()
        if not plan:
            raise ApiError(404, "Tarif topilmadi.", "not_found")
        now = self.store.clock()
        days = plan_days(plan, body.get("days"))
        expires_at = now + days * 86400000
        with transaction.atomic():
            # «Obuna berish» means "this family's subscription is now this one",
            # so an earlier *staff* grant is closed instead of piling up. Rows the
            # family paid for themselves are never cancelled from here; if one is
            # still running it stays the current one and `takesEffect` is False.
            superseded = list(
                Subscription.objects.filter(
                    user=user, provider="manual", expires_at__gt=now
                ).select_related("plan")
            )
            replaced = [row.pk for row in superseded]
            if replaced:
                Subscription.objects.filter(pk__in=replaced).update(expires_at=now)
            Subscription.objects.create(
                user=user,
                plan=plan,
                provider="manual",
                created_at=now,
                expires_at=expires_at,
            )
            detail = {
                "plan": plan.slug,
                "planName": plan.name,
                "days": days,
                "expiresAt": iso(
                    datetime.fromtimestamp(expires_at / 1000, tz=timezone.utc)
                ),
                "replaced": replaced,
                "target": target_ref(user),
            }
            # Only a superseded staff grant is really a "replacement": the
            # sentence must not claim one while a paid plan still wins.
            if superseded:
                detail["previousPlan"] = superseded[0].plan.slug
                detail["previousPlanName"] = superseded[0].plan.name
            AuditLog.objects.create(
                actor=staff.user,
                action="subscription.grant",
                target_user=user,
                detail=detail,
            )
        current = self.store.active_subscription(user)
        return {
            "subscription": current,
            "replaced": len(replaced),
            "takesEffect": bool(current) and current["plan"] == plan.slug,
        }

    def cancel_subscription(self, token, uid):
        """Ends every running subscription of one family (staff "Bekor qilish").

        The rows are kept with `expires_at` moved to now, so the Obunachilar
        list still shows the family under "Muddati o‘tgan" and the paid history
        survives. Books opened separately stay open — they are their own grant.
        """
        staff = self.require_staff(token)
        user = self._find_user(uid)
        now = self.store.clock()
        running = list(
            Subscription.objects.filter(user=user, expires_at__gt=now).select_related("plan")
        )
        if not running:
            raise ApiError(404, "Faol obuna topilmadi.", "not_found")
        with transaction.atomic():
            Subscription.objects.filter(pk__in=[row.pk for row in running]).update(
                expires_at=now
            )
            AuditLog.objects.create(
                actor=staff.user,
                action="subscription.cancel",
                target_user=user,
                detail={
                    "plans": [row.plan.slug for row in running],
                    "planNames": [row.plan.name for row in running],
                    "subscriptions": [row.pk for row in running],
                    "target": target_ref(user),
                },
            )
        return {"subscription": self.store.active_subscription(user)}

    def subscribers(self, token, status="", q="", offset=0, limit=50):
        """One row per family that has ever had a subscription.

        Newest-expiring row wins, which is the running subscription when there is
        one (Subscription ordering is `-expires_at`).
        """
        self.require_staff(token)
        require_value(status in ("", "all") + SUBSCRIBER_STATUSES, "Holat noto‘g‘ri.")
        require_value(isinstance(q, str) and len(q) <= 100, "Qidiruv so‘rovi noto‘g‘ri.")
        now = self.store.clock()
        rows_qs = Subscription.objects.select_related("user", "plan").order_by(
            "-expires_at", "-created_at"
        )
        q = q.strip()
        if q:
            rows_qs = rows_qs.filter(
                Q(user__name__icontains=q)
                | Q(user__phone__icontains=q)
                | Q(user__email__icontains=q)
            )
        newest: dict[int, Subscription] = {}
        for row in rows_qs[:SUBSCRIBER_SCAN]:
            newest.setdefault(row.user_id, row)
        open_grants: dict[int, int] = {}
        for row in Purchase.objects.filter(
            Q(expires_at__isnull=True) | Q(expires_at__gt=now)
        ).values("user_id"):
            open_grants[row["user_id"]] = open_grants.get(row["user_id"], 0) + 1
        wanted = status if status in SUBSCRIBER_STATUSES else ""
        result = []
        counts = {"active": 0, "expired": 0}
        for row in newest.values():
            active = row.expires_at > now
            counts["active" if active else "expired"] += 1
            if wanted and wanted != ("active" if active else "expired"):
                continue
            result.append(
                {
                    "userId": row.user.uid,
                    "name": row.user.name,
                    "phone": row.user.phone,
                    "email": row.user.email,
                    "plan": row.plan.slug,
                    "planName": row.plan.name,
                    "provider": row.provider,
                    "createdAt": iso(
                        datetime.fromtimestamp(row.created_at / 1000, tz=timezone.utc)
                    ),
                    "expiresAt": iso(
                        datetime.fromtimestamp(row.expires_at / 1000, tz=timezone.utc)
                    ),
                    "expiresAtMs": row.expires_at,
                    "active": active,
                    "daysLeft": (
                        max(1, -(-(row.expires_at - now) // 86400000)) if active else 0
                    ),
                    "grants": open_grants.get(row.user_id, 0),
                }
            )
        result.sort(key=lambda item: (-item["expiresAtMs"], (item["name"] or "").lower()))
        return {
            "total": len(result),
            "counts": counts,
            "subscriptions": result[offset:offset + limit],
        }

    def reset_password(self, token, uid):
        staff = self.require_staff(token)
        user = self._find_user(uid)
        secret = temp_password()
        with transaction.atomic():
            User.objects.filter(pk=user.pk).update(
                password_hash=password_hash(secret),
                password_enabled=True,
                must_change_password=True,
            )
            user.sessions.all().delete()
            AuditLog.objects.create(
                actor=staff.user,
                action="user.reset_password",
                target_user=user,
                detail={"target": target_ref(user)},
            )
        return {"tempPassword": secret}

    def audit(self, token):
        self.require_staff(token)
        rows = AuditLog.objects.select_related("actor", "target_user")[:100]
        entries = []
        for row in rows:
            target = target_label(row)
            stored = (row.detail or {}).get("target")
            stored = stored if isinstance(stored, dict) else {}
            entries.append(
                {
                    "id": row.pk,
                    "actor": (row.actor.email or row.actor.phone) if row.actor else None,
                    "action": row.action,
                    # `targetUser` keeps its old key and stays a single string
                    # (name when known, otherwise phone/email); the panel also
                    # gets the parts separately for the "Ism · telefon" cell.
                    "targetUser": target,
                    "targetName": (row.target_user.name if row.target_user else "")
                    or stored.get("name")
                    or "",
                    "targetPhone": (
                        row.target_user.phone if row.target_user else None
                    )
                    or stored.get("phone"),
                    "targetEmail": (
                        row.target_user.email if row.target_user else None
                    )
                    or stored.get("email"),
                    "detail": row.detail,
                    "createdAt": iso(row.created_at),
                }
            )
        return {"entries": entries}

    # -- entitlements ("Ruxsatlar") ---------------------------------------------

    def _item_title(self, kind, key):
        if kind == "story":
            story = Story.objects.filter(story_id=key).first()
            return story.title if story else key
        return THEME_NAMES.get(key, key)

    def _entitlement(self, row, now):
        return {
            "kind": row.kind,
            "key": row.item_key,
            "title": self._item_title(row.kind, row.item_key),
            "price": row.price,
            "provider": row.provider,
            "note": row.note,
            "createdAt": iso(
                datetime.fromtimestamp(row.created_at / 1000, tz=timezone.utc)
            ),
            "expiresAt": (
                iso(datetime.fromtimestamp(row.expires_at / 1000, tz=timezone.utc))
                if row.expires_at
                else None
            ),
            "active": row.expires_at is None or row.expires_at > now,
            "grantedBy": (
                (row.granted_by.email or row.granted_by.phone)
                if row.granted_by
                else None
            ),
        }

    def entitlement_options(self, token):
        """What staff may open: premium or priced books and the premium worlds."""
        self.require_staff(token)
        rows = (
            Story.objects.filter(status="published", archived=False)
            .filter(Q(premium=True) | Q(price__gt=0))
            .order_by("order", "story_id")
        )
        return {
            "stories": [
                {
                    "id": row.story_id,
                    "title": row.title,
                    "category": row.category,
                    "premium": row.premium,
                    "price": row.price,
                }
                for row in rows
            ],
            "themes": [
                {"id": key, "name": THEME_NAMES.get(key, key)}
                for key in sorted(pricing.premium_themes())
            ],
            "durations": [30, 90, None],
        }

    def grant_entitlement(self, token, uid, body):
        staff = self.require_staff(token)
        keys(body, ["kind", "key", "days", "note"])
        user = self._find_user(uid)
        kind = body.get("kind")
        key = body.get("key")
        require_value(
            kind in ("story", "theme")
            and isinstance(key, str)
            and 0 < len(key) <= 64,
            "Ruxsat so‘rovi noto‘g‘ri.",
        )
        days = body.get("days")
        require_value(
            days is None
            or (
                isinstance(days, int)
                and not isinstance(days, bool)
                and days in GRANT_DURATIONS
            ),
            "Muddat 30 kun, 90 kun yoki doimiy bo‘lsin.",
        )
        note = body.get("note", "")
        require_value(
            isinstance(note, str) and len(note) <= 200 and not CONTROL_CHARS.search(note),
            "Izoh 200 belgidan oshmasin.",
        )
        if kind == "story":
            if not Story.objects.filter(story_id=key, archived=False).exists():
                raise ApiError(404, "Kitob topilmadi.", "not_found")
        elif key not in pricing.premium_themes():
            raise ApiError(404, "Bunday premium olam yo‘q.", "not_found")
        now = self.store.clock()
        expires_at = now + days * 86400000 if days else None
        with transaction.atomic():
            row, _ = Purchase.objects.update_or_create(
                user=user,
                kind=kind,
                item_key=key,
                defaults={
                    "price": 0,
                    "provider": "staff",
                    "created_at": now,
                    "expires_at": expires_at,
                    "granted_by": staff.user,
                    "note": note,
                },
            )
            AuditLog.objects.create(
                actor=staff.user,
                action="entitlement.grant",
                target_user=user,
                detail={
                    "kind": kind,
                    "key": key,
                    "title": self._item_title(kind, key),
                    "days": days,
                    "expiresAt": (
                        iso(datetime.fromtimestamp(expires_at / 1000, tz=timezone.utc))
                        if expires_at
                        else None
                    ),
                    "target": target_ref(user),
                },
            )
        return {"entitlement": self._entitlement(row, now)}

    def revoke_entitlement(self, token, uid, kind, key):
        staff = self.require_staff(token)
        require_value(kind in ("story", "theme"), "Ruxsat turi noto‘g‘ri.")
        user = self._find_user(uid)
        row = Purchase.objects.filter(user=user, kind=kind, item_key=key).first()
        if not row:
            raise ApiError(404, "Ruxsat topilmadi.", "not_found")
        with transaction.atomic():
            row.delete()
            AuditLog.objects.create(
                actor=staff.user,
                action="entitlement.revoke",
                target_user=user,
                detail={
                    "kind": kind,
                    "key": key,
                    "title": self._item_title(kind, key),
                    "target": target_ref(user),
                },
            )
        return {"revoked": {"kind": kind, "key": key}}

    # -- books (content) -------------------------------------------------------

    def stories(self, token, q="", category="", premium="", status=""):
        self.require_staff(token)
        return stories.list_stories(q=q, category=category, premium=premium, status=status)

    def story(self, token, story_id):
        self.require_staff(token)
        return stories.story_detail(stories.get_story(story_id))

    def create_story(self, token, body):
        staff = self.require_staff(token)
        return stories.create_story(body, actor=staff.user)

    def update_story(self, token, story_id, body):
        staff = self.require_staff(token)
        return stories.update_story(story_id, body, actor=staff.user)

    def delete_story(self, token, story_id):
        staff = self.require_staff(token)
        return stories.delete_story(story_id, actor=staff.user)

    # -- paid content (pricing) -------------------------------------------------

    def pricing(self, token):
        self.require_staff(token)
        return pricing.staff_pricing()

    def create_plan(self, token, body):
        staff = self.require_staff(token)
        return pricing.create_plan(body, actor=staff.user)

    def update_plan(self, token, slug, body):
        staff = self.require_staff(token)
        return pricing.update_plan(slug, body, actor=staff.user)

    def update_theme_price(self, token, theme, body):
        staff = self.require_staff(token)
        return pricing.update_theme_price(theme, body, actor=staff.user)