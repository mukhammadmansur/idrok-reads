"""Paid content pricing: subscription plans and one-off prices.

Plans and world prices live in the database so the staff panel can change them
without a rebuild: `/api/pricing` and the book/world cards read the same rows
the staff panel edits. Every mutation is staff-only and writes an AuditLog row.
"""

import re

from django.db import transaction

from .helpers import (
    ApiError,
    CONTROL_CHARS,
    PREMIUM_THEMES,
    THEMES,
    THEME_NAMES,
    keys,
    normalize_theme,
    require_value,
)
from .models import AuditLog, SubscriptionPlan, ThemePrice

PLAN_SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
PERIODS = ("/oy", "/yil")
MAX_PRICE = 10_000_000
MAX_FEATURES = 8
MAX_FEATURE_LEN = 120
MAX_CHILDREN = 20

PLAN_KEYS = [
    "name",
    "price",
    "period",
    "maxChildren",
    "note",
    "features",
    "featured",
    "active",
    "order",
]
CREATE_PLAN_KEYS = ["slug"] + PLAN_KEYS
THEME_PRICE_KEYS = ["price", "active", "order"]


# -- readers ----------------------------------------------------------------


def theme_price_rows():
    """Every configured world price; empty when the table is not migrated yet."""
    try:
        return list(ThemePrice.objects.order_by("order", "theme"))
    except Exception:  # pragma: no cover - unmigrated checkout
        return []


def theme_prices():
    """{theme: price} for the worlds that are actually sold."""
    return {
        row.theme: row.price
        for row in theme_price_rows()
        if row.active and row.price > 0
    }


def premium_themes():
    """Worlds that need a subscription, a purchase or a staff grant.

    Falls back to the shipped constant when no price rows exist (a database
    that has not run the pricing migration yet keeps its old behaviour).
    """
    rows = theme_price_rows()
    if not rows:
        return set(PREMIUM_THEMES)
    return {row.theme for row in rows if row.active and row.price > 0}


def theme_price(theme):
    return theme_prices().get(theme)


def plan_payload(plan):
    features = plan.features if isinstance(plan.features, list) else []
    return {
        "slug": plan.slug,
        "name": plan.name,
        "price": plan.price,
        "period": plan.period,
        "maxChildren": plan.max_children,
        "note": plan.note,
        "features": [str(item) for item in features],
        "featured": plan.featured,
        "active": plan.active,
        "order": plan.order,
    }


def theme_payload(row):
    return {
        "id": row.theme,
        "name": THEME_NAMES.get(row.theme, row.theme),
        "price": row.price,
        "active": row.active,
        "order": row.order,
    }


def public_pricing():
    """What the shop shows: active plans and the worlds sold separately."""
    plans = SubscriptionPlan.objects.filter(active=True).order_by("order", "slug")
    return {
        "plans": [plan_payload(plan) for plan in plans],
        "themes": [
            {"id": row.theme, "name": THEME_NAMES.get(row.theme, row.theme), "price": row.price}
            for row in theme_price_rows()
            if row.active and row.price > 0
        ],
    }


def staff_pricing():
    """Everything the panel edits, including inactive rows.

    Every world is listed, not only the ones that already have a price row, so
    staff can put a price on a free world from the panel.
    """
    rows = {row.theme: row for row in theme_price_rows()}
    themes = [
        theme_payload(
            rows[key]
            if key in rows
            else ThemePrice(theme=key, price=0, active=True, order=index)
        )
        for index, key in enumerate(THEMES)
    ]
    return {
        "plans": [
            plan_payload(plan)
            for plan in SubscriptionPlan.objects.order_by("order", "slug")
        ],
        "themes": themes,
        "periods": list(PERIODS),
    }


# -- validators --------------------------------------------------------------


def _text(value, label, limit, *, required=True):
    require_value(
        isinstance(value, str)
        and len(value) <= limit
        and not CONTROL_CHARS.search(value)
        and (value.strip() or not required),
        f"{label} {limit} belgidan oshmasin.",
    )
    return value.strip()


def _price(value, label="Narx"):
    require_value(
        isinstance(value, int)
        and not isinstance(value, bool)
        and 0 <= value <= MAX_PRICE,
        f"{label} 0–{MAX_PRICE} oralig‘ida butun son bo‘lsin.",
    )
    return value


def _bool(value, label):
    require_value(isinstance(value, bool), f"{label} ha/yo‘q bo‘lsin.")
    return value


def _order(value):
    require_value(
        isinstance(value, int) and not isinstance(value, bool) and 0 <= value <= 100000,
        "Tartib 0–100000 oralig‘ida bo‘lsin.",
    )
    return value


def _features(value):
    require_value(
        isinstance(value, list) and len(value) <= MAX_FEATURES,
        f"Imkoniyatlar ro‘yxati {MAX_FEATURES} tadan oshmasin.",
    )
    cleaned = []
    for item in value:
        require_value(
            isinstance(item, str)
            and item.strip()
            and len(item) <= MAX_FEATURE_LEN
            and not CONTROL_CHARS.search(item),
            f"Har bir imkoniyat {MAX_FEATURE_LEN} belgidan oshmasin.",
        )
        cleaned.append(item.strip())
    return cleaned


def _max_children(value):
    if value is None:
        return None
    require_value(
        isinstance(value, int)
        and not isinstance(value, bool)
        and 1 <= value <= MAX_CHILDREN,
        f"Farzandlar soni 1–{MAX_CHILDREN} yoki cheksiz bo‘lsin.",
    )
    return value


def _period(value):
    require_value(value in PERIODS, "Davr «/oy» yoki «/yil» bo‘lsin.")
    return value


def _plan_fields(body, *, creating=False):
    fields = {}
    if creating:
        slug = body.get("slug")
        require_value(
            isinstance(slug, str) and len(slug) <= 32 and PLAN_SLUG_RE.fullmatch(slug),
            "Slug kichik harf va chiziqchalardan iborat bo‘lsin.",
        )
        fields["slug"] = slug
        for key in ("name", "price", "period"):
            require_value(key in body, f"«{key}» maydoni kerak.")
    if "name" in body:
        fields["name"] = _text(body["name"], "Nomi", 64)
    if "price" in body:
        fields["price"] = _price(body["price"])
    if "period" in body:
        fields["period"] = _period(body["period"])
    if "maxChildren" in body:
        fields["max_children"] = _max_children(body["maxChildren"])
    if "note" in body:
        fields["note"] = _text(body["note"], "Izoh", 200, required=False)
    if "features" in body:
        fields["features"] = _features(body["features"])
    if "featured" in body:
        fields["featured"] = _bool(body["featured"], "Tavsiya")
    if "active" in body:
        fields["active"] = _bool(body["active"], "Faol")
    if "order" in body:
        fields["order"] = _order(body["order"])
    return fields


# -- staff mutations ---------------------------------------------------------


def create_plan(body, actor):
    keys(body, CREATE_PLAN_KEYS)
    fields = _plan_fields(body, creating=True)
    if SubscriptionPlan.objects.filter(slug=fields["slug"]).exists():
        raise ApiError(409, "Bunday slugli tarif bor.", "already_exists")
    with transaction.atomic():
        row = {
            "note": "",
            "features": [],
            "featured": False,
            "active": True,
            "order": 0,
            "max_children": None,
        }
        row.update(fields)
        plan = SubscriptionPlan.objects.create(**row)
        AuditLog.objects.create(
            actor=actor,
            action="plan.create",
            detail={"slug": plan.slug, "name": plan.name, "price": plan.price},
        )
    return plan_payload(plan)


def update_plan(slug, body, actor):
    keys(body, PLAN_KEYS)
    require_value(body, "O‘zgartiriladigan maydon kerak.")
    plan = SubscriptionPlan.objects.filter(slug=slug).first()
    if not plan:
        raise ApiError(404, "Tarif topilmadi.", "not_found")
    fields = _plan_fields(body)
    with transaction.atomic():
        for name, value in fields.items():
            setattr(plan, name, value)
        plan.save()
        AuditLog.objects.create(
            actor=actor,
            action="plan.update",
            detail={"slug": plan.slug, "changed": sorted(fields)},
        )
    return plan_payload(plan)


def update_theme_price(theme, body, actor):
    keys(body, THEME_PRICE_KEYS)
    require_value(body, "O‘zgartiriladigan maydon kerak.")
    # "forest" is the id older clients and saved progress still use.
    theme = normalize_theme(theme) or theme
    require_value(theme in THEMES, "Bunday olam yo‘q.")
    fields = {}
    if "price" in body:
        fields["price"] = _price(body["price"], "Olam narxi")
    if "active" in body:
        fields["active"] = _bool(body["active"], "Faol")
    if "order" in body:
        fields["order"] = _order(body["order"])
    row, _ = ThemePrice.objects.get_or_create(
        theme=theme, defaults={"price": 0, "active": True, "order": 0}
    )
    with transaction.atomic():
        for name, value in fields.items():
            setattr(row, name, value)
        row.save()
        AuditLog.objects.create(
            actor=actor,
            action="theme_price.update",
            detail={"theme": theme, "price": row.price, "active": row.active},
        )
    return theme_payload(row)
