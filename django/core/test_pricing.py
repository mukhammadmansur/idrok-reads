"""Pricing management tests: /api/pricing and the staff plan/world editors.

Content and prices now live in the database, so a staff edit must reach the
shop and the child-facing gates on the next request — no rebuild anywhere.
"""

from core.helpers import THEMES
from core.models import AuditLog, Story, SubscriptionPlan, ThemePrice
from core.test_control import ControlBase, PHONE


class PricingTests(ControlBase):
    def test_public_pricing_lists_plans_and_world_prices(self):
        client = self.client  # anonymous
        response, data = self.request(client, "/api/pricing")
        self.assertEqual(response.status_code, 200)
        slugs = [plan["slug"] for plan in data["plans"]]
        self.assertIn("premium-oila", slugs)
        plan = next(p for p in data["plans"] if p["slug"] == "premium-oila")
        # The feature bullets come from the database now, not the bundle.
        self.assertIn("Premium kitoblar va olamlar", plan["features"])
        self.assertEqual(
            {row["id"]: row["price"] for row in data["themes"]},
            {"kitty": 9000, "ghost": 9000},
        )
        # Inactive plans stay out of the shop.
        SubscriptionPlan.objects.filter(slug="oilaviy").update(active=False)
        response, data = self.request(client, "/api/pricing")
        self.assertNotIn("oilaviy", [plan["slug"] for plan in data["plans"]])

    def test_staff_plan_edit_reaches_the_shop_immediately(self):
        staff = self.staff_client()
        response, data = self.request(staff, "/api/control/pricing")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(any(plan["slug"] == "vip" for plan in data["plans"]))
        # The staff copy also shows the plans the shop hides.
        self.assertIn("features", data["plans"][0])
        self.assertEqual(data["periods"], ["/oy", "/yil"])

        response, plan = self.request(
            staff,
            "/api/control/pricing/plans/premium-oila",
            "PATCH",
            {
                "name": "Premium oila+",
                "price": 99000,
                "features": ["Premium kitoblar", "Yangi imkoniyat"],
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(plan["price"], 99000)
        self.assertEqual(plan["features"], ["Premium kitoblar", "Yangi imkoniyat"])

        response, data = self.request(self.client, "/api/pricing")
        edited = next(p for p in data["plans"] if p["slug"] == "premium-oila")
        self.assertEqual(edited["name"], "Premium oila+")
        self.assertEqual(edited["price"], 99000)
        self.assertEqual(
            AuditLog.objects.filter(action="plan.update").count(), 1
        )
        self.assertEqual(
            AuditLog.objects.filter(action="plan.update").first().detail["changed"],
            ["features", "name", "price"],
        )

    def test_plan_creation_and_validation(self):
        staff = self.staff_client()
        response, plan = self.request(
            staff,
            "/api/control/pricing/plans",
            "POST",
            {
                "slug": "sinov",
                "name": "Sinov tarif",
                "price": 15000,
                "period": "/oy",
                "maxChildren": 2,
                "features": ["Ikki farzand"],
            },
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(plan["slug"], "sinov")
        self.assertTrue(plan["active"])
        response, data = self.request(self.client, "/api/pricing")
        self.assertIn("sinov", [p["slug"] for p in data["plans"]])
        self.assertTrue(
            AuditLog.objects.filter(action="plan.create", detail__slug="sinov").exists()
        )

        response, data = self.request(
            staff,
            "/api/control/pricing/plans",
            "POST",
            {"slug": "sinov", "name": " nusxa", "price": 1, "period": "/oy"},
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(data["code"], "already_exists")

        bad_bodies = [
            # price
            {"slug": "yomon", "name": "N", "price": -5, "period": "/oy"},
            {"slug": "yomon", "name": "N", "price": "15000", "period": "/oy"},
            {"slug": "yomon", "name": "N", "price": 10_000_001, "period": "/oy"},
            {"slug": "yomon", "name": "N", "price": True, "period": "/oy"},
            # period
            {"slug": "yomon", "name": "N", "price": 1, "period": "oy"},
            {"slug": "yomon", "name": "N", "price": 1, "period": "/hafta"},
            # slug
            {"slug": "Sinov Tarif", "name": "N", "price": 1, "period": "/oy"},
            {"slug": "a" * 33, "name": "N", "price": 1, "period": "/oy"},
            {"slug": "yomon", "name": "N" * 65, "price": 1, "period": "/oy"},
            {"slug": "yomon", "name": "Nom\x00", "price": 1, "period": "/oy"},
            # max children
            {"slug": "yomon", "name": "N", "price": 1, "period": "/oy", "maxChildren": 0},
            {"slug": "yomon", "name": "N", "price": 1, "period": "/oy", "maxChildren": 21},
            {"slug": "yomon", "name": "N", "price": 1, "period": "/oy", "maxChildren": "ko‘p"},
            # features
            {"slug": "yomon", "name": "N", "price": 1, "period": "/oy", "features": "bir"},
            {"slug": "yomon", "name": "N", "price": 1, "period": "/oy", "features": [""]},
            {"slug": "yomon", "name": "N", "price": 1, "period": "/oy", "features": [1, 2]},
            {
                "slug": "yomon",
                "name": "N",
                "price": 1,
                "period": "/oy",
                "features": ["x" * 121],
            },
            {
                "slug": "yomon",
                "name": "N",
                "price": 1,
                "period": "/oy",
                "features": [f"imkoniyat {index}" for index in range(9)],
            },
            # flags / order
            {"slug": "yomon", "name": "N", "price": 1, "period": "/oy", "featured": "ha"},
            {"slug": "yomon", "name": "N", "price": 1, "period": "/oy", "order": -3},
            # unknown field
            {"slug": "yomon", "name": "N", "price": 1, "period": "/oy", "admin": True},
        ]
        for body in bad_bodies:
            response, data = self.request(
                staff, "/api/control/pricing/plans", "POST", body
            )
            self.assertEqual(response.status_code, 400, body)
        # Nothing half-validated reached the database.
        self.assertFalse(SubscriptionPlan.objects.filter(slug="yomon").exists())

        # Updating keeps the slug and rejects an empty patch or a missing plan.
        response, data = self.request(
            staff, "/api/control/pricing/plans/sinov", "PATCH", {}
        )
        self.assertEqual(response.status_code, 400)
        response, data = self.request(
            staff, "/api/control/pricing/plans/yoq", "PATCH", {"price": 5000}
        )
        self.assertEqual(response.status_code, 404)

    def test_pricing_endpoints_are_staff_only(self):
        parent, _ = self.parent_client(phone=PHONE)
        # Both are 401 now: the panel answers only its own `wbooks_staff`
        # cookie, so a family session — staff account or not — never gets far
        # enough to be told it is not staff (that 403 lives in
        # ControlAccessTests.test_staff_rights_removed_after_sign_in_are_honoured).
        for client, expected in ((self.client, 401), (parent, 401)):
            response, data = self.request(client, "/api/control/pricing")
            self.assertEqual(response.status_code, expected, data)
            response, _ = self.request(
                client, "/api/control/pricing/plans/vip", "PATCH", {"price": 1}
            )
            self.assertEqual(response.status_code, expected)
            response, _ = self.request(
                client,
                "/api/control/pricing/plans",
                "POST",
                {"slug": "maxfiy", "name": "N", "price": 1, "period": "/oy"},
            )
            self.assertEqual(response.status_code, expected)
            response, _ = self.request(
                client, "/api/control/pricing/themes/kitty", "PATCH", {"price": 1}
            )
            self.assertEqual(response.status_code, expected)
        self.assertFalse(SubscriptionPlan.objects.filter(slug="maxfiy").exists())

    def test_world_price_change_gates_the_world(self):
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        child_id = self.child(parent)

        def theme_event(theme):
            return self.request(
                parent,
                f"/api/children/{child_id}/events",
                "POST",
                {"events": [{"id": self.event_id(), "type": "theme", "theme": theme}]},
            )

        # Shipped state: "magic" is free, "kitty" is a paid world.
        response, _ = theme_event("magic")
        self.assertEqual(response.status_code, 200)
        response, _ = theme_event("kitty")
        self.assertEqual(response.status_code, 402)

        # Staff puts a price on "magic": it becomes premium for every family,
        # and the shop lists the new price.
        response, row = self.request(
            staff, "/api/control/pricing/themes/magic", "PATCH", {"price": 12000}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(row["price"], 12000)
        response, _ = theme_event("magic")
        self.assertEqual(response.status_code, 402)
        response, data = self.request(self.client, "/api/pricing")
        self.assertEqual(
            {item["id"]: item["price"] for item in data["themes"]},
            {"kitty": 9000, "ghost": 9000, "magic": 12000},
        )
        # The grant picker offers the newly paid world too.
        response, options = self.request(staff, "/api/control/entitlements/options")
        self.assertIn("magic", [theme["id"] for theme in options["themes"]])
        response, data = self.request(
            staff, f"/api/control/users/{pdata['user']['id']}/entitlements", "POST",
            {"kind": "theme", "key": "magic", "days": 30},
        )
        self.assertEqual(response.status_code, 200)
        response, _ = theme_event("magic")
        self.assertEqual(response.status_code, 200)

        # Freeing "kitty" opens it for everyone without a subscription.
        response, _ = self.request(
            staff, "/api/control/pricing/themes/kitty", "PATCH", {"price": 0}
        )
        self.assertEqual(response.status_code, 200)
        response, _ = theme_event("kitty")
        self.assertEqual(response.status_code, 200)
        response, data = self.request(self.client, "/api/pricing")
        self.assertNotIn("kitty", [item["id"] for item in data["themes"]])
        self.assertEqual(
            ThemePrice.objects.get(theme="kitty").price, 0
        )
        self.assertTrue(
            AuditLog.objects.filter(action="theme_price.update").exists()
        )

        # The panel lists every world, even one nobody has priced yet, and the
        # legacy id edits the same row as the canonical one.
        response, staff_data = self.request(staff, "/api/control/pricing")
        self.assertEqual([row["id"] for row in staff_data["themes"]], THEMES)
        response, row = self.request(
            staff, "/api/control/pricing/themes/forest", "PATCH", {"price": 4000}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(row["id"], "magic")
        self.assertEqual(row["price"], 4000)
        self.assertEqual(ThemePrice.objects.filter(theme="magic").count(), 1)
        response, data = self.request(self.client, "/api/pricing")
        self.assertEqual(
            {item["id"]: item["price"] for item in data["themes"]},
            {"magic": 4000, "ghost": 9000},
        )

    def test_world_price_validation(self):
        staff = self.staff_client()
        bad_bodies = [
            {"price": -1},
            {"price": "9000"},
            {"price": 10_000_001},
            {"active": "ha"},
            {"order": "birinchi"},
            {"narx": 9000},
        ]
        for body in bad_bodies:
            response, data = self.request(
                staff, "/api/control/pricing/themes/kitty", "PATCH", body
            )
            self.assertEqual(response.status_code, 400, body)
        response, data = self.request(
            staff, "/api/control/pricing/themes/oy", "PATCH", {"price": 1000}
        )
        self.assertEqual(response.status_code, 400)
        response, data = self.request(
            staff, "/api/control/pricing/themes/kitty", "PATCH", {}
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(ThemePrice.objects.get(theme="kitty").price, 9000)

    def test_single_book_price_edit_reaches_cards_and_the_shop(self):
        staff = self.staff_client()
        parent, _ = self.parent_client(phone=PHONE)
        child_id = self.child(parent)
        response, story = self.request(staff, "/api/control/stories/kitty-bogi")
        self.assertEqual(response.status_code, 200)

        response, _ = self.request(
            staff, "/api/control/stories/kitty-bogi", "PATCH", {"price": 25000}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Story.objects.get(story_id="kitty-bogi").price, 25000)

        # The public library payload carries the new price for the cards.
        response, data = self.request(self.client, "/api/content/stories/kitty-bogi")
        self.assertEqual(data["price"], 25000)
        # A priced book cannot be read without a subscription or a grant.
        response, _ = self.request(
            parent,
            f"/api/children/{child_id}/events",
            "POST",
            {
                "events": [
                    {
                        "id": self.event_id(),
                        "type": "reading",
                        "storyId": "kitty-bogi",
                        "page": 0,
                        "complete": False,
                    }
                ]
            },
        )
        self.assertEqual(response.status_code, 402)
        # The shop validates the new price before pointing at Telegram.
        response, data = self.request(
            parent, "/api/shop/purchase", "POST",
            {"kind": "story", "key": "kitty-bogi"},
        )
        self.assertEqual(response.status_code, 402)
        self.assertEqual(data["code"], "manual_payment")
        # Clearing the price removes it from the paid shelf.
        response, _ = self.request(
            staff, "/api/control/stories/kitty-bogi", "PATCH", {"price": 0, "premium": False}
        )
        self.assertEqual(response.status_code, 200)
        response, data = self.request(
            staff, "/api/control/entitlements/options"
        )
        self.assertNotIn(
            "kitty-bogi", [item["id"] for item in data["stories"]]
        )
