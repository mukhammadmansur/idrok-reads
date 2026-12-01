"""Seed the three subscription plans.

Previously plans existed only after manually running `manage.py seed_plans`,
so fresh production databases (Neon) showed an empty Obunalar tab. A data
migration makes every deploy self-seeding; prices are updated in place.
"""

from django.db import migrations

PLANS = [
    {
        "slug": "oilaviy",
        "name": "Oilaviy",
        "price": 33000,
        "period": "/oy",
        "max_children": 1,
        "note": "Bitta farzand uchun. Oylik hisobot va barcha oddiy kitoblar.",
        "featured": False,
        "order": 1,
    },
    {
        "slug": "premium-oila",
        "name": "Premium oila",
        "price": 119000,
        "period": "/oy",
        "max_children": None,
        "note": "Cheksiz farzand. Premium kitoblar, sehrli olamlar, to‘liq "
        "hisobot va Telegram hisobot.",
        "featured": True,
        "order": 2,
    },
    {
        "slug": "vip",
        "name": "VIP",
        "price": 1068000,
        "period": "/yil",
        "max_children": None,
        "note": "Yillik to‘lov (~89 000 so‘m/oy). Hamma narsa: pullik "
        "kitoblar, yangi mavzular va Telegram hisobot.",
        "featured": False,
        "order": 3,
    },
]


def seed_plans(apps, schema_editor):
    SubscriptionPlan = apps.get_model("core", "SubscriptionPlan")
    for plan in PLANS:
        fields = dict(plan)
        slug = fields.pop("slug")
        SubscriptionPlan.objects.update_or_create(slug=slug, defaults=fields)


def unseed_plans(apps, schema_editor):
    SubscriptionPlan = apps.get_model("core", "SubscriptionPlan")
    SubscriptionPlan.objects.filter(slug__in=[p["slug"] for p in PLANS]).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0005_purchase"),
    ]

    operations = [
        migrations.RunPython(seed_plans, unseed_plans),
    ]
