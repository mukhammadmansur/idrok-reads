"""Idempotently seed the three subscription tiers the product sells."""

from django.core.management.base import BaseCommand

from core.models import SubscriptionPlan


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
        "max_children": None,  # unlimited children on one plan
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


class Command(BaseCommand):
    help = "Create or update the IdrokReads subscription plans."

    def handle(self, *args, **options):
        for plan in PLANS:
            fields = dict(plan)
            slug = fields.pop("slug")
            SubscriptionPlan.objects.update_or_create(slug=slug, defaults=fields)
            self.stdout.write(f"[ok] {slug}: {plan['price']} UZS")
        self.stdout.write(self.style.SUCCESS("Subscription plans saved."))