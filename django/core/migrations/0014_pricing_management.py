"""Pricing management for the staff panel.

Plan feature lists and the one-off price of each reading world used to live in
the frontend bundle (`planFeatures` in ParentShopTab.tsx and `THEME_PRICES` in
service.py), so a price change needed a rebuild. This migration moves both into
the database and seeds the values the app shipped with, so nothing changes for
existing families until staff edit them.
"""

from django.db import migrations, models

PLAN_FEATURES = {
    "oilaviy": [
        "Barcha oddiy hikoyalar",
        "30 kunlik o‘qish hisoboti",
        "1 ta farzand profili",
    ],
    "premium-oila": [
        "Premium kitoblar va olamlar",
        "Butun davr hisoboti",
        "Telegramga haftalik hisobot",
    ],
    "vip": [
        "Premium’dagi hamma narsa",
        "Pullik kitoblar avtomatik ochiladi",
        "Yangi mavzular birinchi bo‘lib",
        "Yillik to‘lov — eng tejamkor",
    ],
}

THEME_PRICES = [
    {"theme": "kitty", "price": 9000, "order": 1},
    {"theme": "ghost", "price": 9000, "order": 2},
]


def seed_pricing(apps, schema_editor):
    SubscriptionPlan = apps.get_model("core", "SubscriptionPlan")
    ThemePrice = apps.get_model("core", "ThemePrice")
    for slug, features in PLAN_FEATURES.items():
        SubscriptionPlan.objects.filter(slug=slug).update(features=features)
    for row in THEME_PRICES:
        ThemePrice.objects.update_or_create(
            theme=row["theme"],
            defaults={"price": row["price"], "active": True, "order": row["order"]},
        )


def unseed_pricing(apps, schema_editor):
    SubscriptionPlan = apps.get_model("core", "SubscriptionPlan")
    ThemePrice = apps.get_model("core", "ThemePrice")
    SubscriptionPlan.objects.update(features=[])
    ThemePrice.objects.all().delete()


class Migration(migrations.Migration):
    dependencies = [("core", "0013_purchase_grants")]

    operations = [
        migrations.AddField(
            model_name="subscriptionplan",
            name="features",
            field=models.JSONField(default=list),
        ),
        migrations.CreateModel(
            name="ThemePrice",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("theme", models.CharField(max_length=32, unique=True)),
                ("price", models.IntegerField(default=0)),
                ("active", models.BooleanField(default=True)),
                ("order", models.IntegerField(default=0)),
            ],
            options={
                "db_table": "core_themeprice",
                "ordering": ["order", "theme"],
            },
        ),
        migrations.RunPython(seed_pricing, unseed_pricing),
    ]
