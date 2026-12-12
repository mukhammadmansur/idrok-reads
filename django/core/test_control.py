"""Control-panel MVP tests: phone auth, staff API, requests, audit, static.

Runs on the in-memory test DB (WBOOKS_DB_PATH=":memory:"), never the real
dev database. Reuses ApiBase request helpers from core.tests.
"""

import time as time_module
from unittest import mock
from urllib.parse import quote

from django.conf import settings
from django.contrib.staticfiles import finders
from django.test import Client, override_settings

from core.helpers import digest
from core.models import (
    AuditLog,
    Identity,
    Purchase,
    Session,
    Subscription,
    SubscriptionPlan,
    SubscriptionRequest,
    User,
    Story,
)
from core.service import Store
from core.tests import ApiBase, PASSWORD

PHONE = "+998901234567"


class ControlBase(ApiBase):
    def staff_client(self, email="staff@example.invalid"):
        """A panel client: family sign-in first, then the staff cookie.

        The panel only accepts `wbooks_staff`, so every control test has to log
        in there; the app cookie the register call leaves behind is deliberately
        kept, which also proves a family session alone is not enough.
        """
        client = Client()
        self.register(client, email=email)
        User.objects.filter(email=email).update(is_staff=True)
        response, data = self.request(
            client,
            "/api/control/login",
            "POST",
            {"email": email, "password": PASSWORD},
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(data["staff"]["isStaff"])
        return client

    def parent_client(self, email="parent@example.invalid", phone=None):
        client = Client()
        body = {"password": PASSWORD}
        if phone:
            body["phone"] = phone
        else:
            body["email"] = email
        response, data = self.request(client, "/api/auth/register", "POST", body)
        self.assertEqual(response.status_code, 200)
        return client, data

    def plan(self, slug="premium-oila"):
        return SubscriptionPlan.objects.get(slug=slug)


class PhoneAuthTests(ControlBase):
    def test_register_with_phone_only_and_normalized_login(self):
        client = Client()
        response, data = self.request(
            client, "/api/auth/register", "POST",
            {"phone": "90 123-45-67", "password": PASSWORD},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["user"]["phone"], PHONE)
        self.assertIsNone(data["user"]["email"])
        self.assertFalse(data["user"]["isStaff"])

        # Login with the local 9-digit form resolves to the same account.
        other = Client()
        response, data = self.request(
            other, "/api/auth/login", "POST", {"phone": "901234567", "password": PASSWORD}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["user"]["phone"], PHONE)

    def test_register_phone_with_optional_email_and_name(self):
        client = Client()
        response, data = self.request(
            client, "/api/auth/register", "POST",
            {"phone": PHONE, "email": "opt@example.invalid", "name": "Aziz", "password": PASSWORD},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["user"]["email"], "opt@example.invalid")
        self.assertEqual(data["user"]["name"], "Aziz")

    def test_duplicate_phone_conflict_and_invalid_phone(self):
        client = Client()
        self.request(client, "/api/auth/register", "POST", {"phone": PHONE, "password": PASSWORD})
        response, data = self.request(
            Client(), "/api/auth/register", "POST", {"phone": PHONE, "password": PASSWORD}
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(data["code"], "already_registered")
        response, _ = self.request(
            Client(), "/api/auth/register", "POST", {"phone": "123", "password": PASSWORD}
        )
        self.assertEqual(response.status_code, 400)
        response, _ = self.request(
            Client(), "/api/auth/register", "POST", {"password": PASSWORD}
        )
        self.assertEqual(response.status_code, 400)

    def test_wrong_phone_password_and_remember_session_length(self):
        client = Client()
        self.request(client, "/api/auth/register", "POST", {"phone": PHONE, "password": PASSWORD})
        response, data = self.request(
            Client(), "/api/auth/login", "POST", {"phone": PHONE, "password": "wrong-long-passphrase"}
        )
        self.assertEqual(response.status_code, 401)
        self.assertEqual(data["error"], "Telefon yoki parol noto‘g‘ri.")

        normal = Client()
        normal_response, _ = self.request(
            normal, "/api/auth/login", "POST", {"phone": PHONE, "password": PASSWORD}
        )
        remembered = Client()
        remembered_response, _ = self.request(
            remembered, "/api/auth/login", "POST",
            {"phone": PHONE, "password": PASSWORD, "remember": True},
        )
        # The cookie's own lifetime must match the session row; otherwise
        # "Meni eslab qol" stops working when the browser drops the cookie.
        self.assertEqual(
            normal_response.cookies["wbooks_session"]["max-age"], 7 * 86400
        )
        self.assertEqual(
            remembered_response.cookies["wbooks_session"]["max-age"], 30 * 86400
        )
        now = int(time_module.time() * 1000)
        normal_exp = Session.objects.get(
            token_hash=digest(normal.cookies["wbooks_session"].value)
        ).expires_at
        remember_exp = Session.objects.get(
            token_hash=digest(remembered.cookies["wbooks_session"].value)
        ).expires_at
        self.assertAlmostEqual((normal_exp - now) / 86400000, 7, delta=0.01)
        self.assertAlmostEqual((remember_exp - now) / 86400000, 30, delta=0.01)

    def test_last_login_recorded(self):
        client, data = self.parent_client(phone=PHONE)
        user = User.objects.get(uid=data["user"]["id"])
        self.assertIsNotNone(user.last_login_at)


class PasswordChangeTests(ControlBase):
    def test_change_password_revokes_other_sessions_and_clears_temp_flag(self):
        client, data = self.parent_client(phone=PHONE)
        User.objects.filter(uid=data["user"]["id"]).update(must_change_password=True)
        response, session = self.request(client, "/api/session")
        self.assertTrue(session["user"]["mustChangePassword"])

        other = Client()
        self.request(other, "/api/auth/login", "POST", {"phone": PHONE, "password": PASSWORD})
        new_password = "brand-new-long-passphrase"
        response, session = self.request(
            client, "/api/auth/password-change", "POST", {"password": new_password}
        )
        self.assertEqual(response.status_code, 200)
        self.assertFalse(session["user"]["mustChangePassword"])
        # The other session is revoked; the current one survives.
        response, _ = self.request(other, "/api/session")
        self.assertIsNone(response.json()["user"])
        response, _ = self.request(client, "/api/session")
        self.assertIsNotNone(response.json()["user"])
        # Old password no longer works, new one does.
        response, _ = self.request(
            Client(), "/api/auth/login", "POST", {"phone": PHONE, "password": PASSWORD}
        )
        self.assertEqual(response.status_code, 401)
        response, _ = self.request(
            Client(), "/api/auth/login", "POST", {"phone": PHONE, "password": new_password}
        )
        self.assertEqual(response.status_code, 200)


class ControlAccessTests(ControlBase):
    PANEL_PATHS = (
        "/api/control/overview",
        "/api/control/users",
        "/api/control/requests",
        "/api/control/audit",
    )

    def test_anonymous_and_non_staff_rejected(self):
        for path in self.PANEL_PATHS:
            response, data = self.request(Client(), path)
            self.assertEqual(response.status_code, 401)
        # A family session — even a valid one — is not a panel credential.
        parent, _ = self.parent_client()
        for path in self.PANEL_PATHS:
            response, data = self.request(parent, path)
            self.assertEqual(response.status_code, 401)
            self.assertEqual(data["code"], "unauthorized")
        response, _ = self.request(
            parent, "/api/control/users", "POST", {"phone": "+998901112233"}
        )
        self.assertEqual(response.status_code, 401)

    def test_a_family_cookie_never_opens_the_panel_even_for_a_staff_account(self):
        """The replay case: a staff person's own app cookie is not a panel pass.

        The panel cookie and the family cookie hold different tokens, and a
        Session row only authenticates inside its own scope.
        """
        staff = self.staff_client()
        family_cookie = staff.cookies["wbooks_session"].value
        self.assertNotEqual(family_cookie, staff.cookies["wbooks_staff"].value)
        solo = Client()
        solo.cookies["wbooks_session"] = family_cookie
        for path in self.PANEL_PATHS:
            response, data = self.request(solo, path)
            self.assertEqual(response.status_code, 401)
            self.assertEqual(data["code"], "unauthorized")
        # ... while the same cookie is still a perfectly good family session.
        response, data = self.request(solo, "/api/session")
        self.assertEqual(data["user"]["email"], "staff@example.invalid")

    def test_a_panel_cookie_never_opens_the_family_app(self):
        staff = self.staff_client()
        panel_only = Client()
        panel_only.cookies["wbooks_session"] = staff.cookies["wbooks_staff"].value
        response, data = self.request(panel_only, "/api/session")
        self.assertIsNone(data["user"])
        response, _ = self.request(panel_only, "/api/parent/status")
        self.assertEqual(response.status_code, 401)

    def test_staff_rights_removed_after_sign_in_are_honoured(self):
        """A live panel session stops working the moment is_staff is cleared."""
        staff = self.staff_client()
        response, _ = self.request(staff, "/api/control/overview")
        self.assertEqual(response.status_code, 200)
        User.objects.filter(email="staff@example.invalid").update(is_staff=False)
        response, data = self.request(staff, "/api/control/overview")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(data["code"], "staff_required")

    def test_panel_login_rejects_wrong_password_and_non_staff(self):
        self.parent_client(phone=PHONE)
        for body in (
            {"phone": PHONE, "password": "wrong-long-passphrase"},
            {"phone": "+998901234567", "password": PASSWORD},  # not staff
            {"phone": "+998909999999", "password": PASSWORD},  # no such account
        ):
            response, data = self.request(
                Client(), "/api/control/login", "POST", body
            )
            self.assertEqual(response.status_code, 401)
            self.assertEqual(data["error"], "Telefon yoki parol noto‘g‘ri.")
            self.assertNotIn("wbooks_staff", response.cookies)

    def test_panel_login_is_rate_limited_per_ip(self):
        staff = self.staff_client()
        keeper = Client(REMOTE_ADDR="203.0.113.9")
        with override_settings(WBOOKS_STAFF_LOGIN_LIMIT=2):
            for _ in range(2):
                response, _ = self.request(
                    keeper,
                    "/api/control/login",
                    "POST",
                    {"email": "staff@example.invalid", "password": PASSWORD},
                )
                self.assertEqual(response.status_code, 200)
            response, data = self.request(
                keeper,
                "/api/control/login",
                "POST",
                {"email": "staff@example.invalid", "password": PASSWORD},
            )
            self.assertEqual(response.status_code, 429)
            self.assertEqual(data["code"], "rate_limited")
            # The family login keeps its own bucket, so a blocked panel cannot
            # lock parents out of the app.
            response, _ = self.request(
                keeper,
                "/api/auth/login",
                "POST",
                {"phone": PHONE, "password": "wrong-long-passphrase"},
            )
            self.assertEqual(response.status_code, 401)
        # The panel session already held by the staff client is unaffected.
        response, _ = self.request(staff, "/api/control/overview")
        self.assertEqual(response.status_code, 200)

    def test_staff_can_read(self):
        staff = self.staff_client()
        response, data = self.request(staff, "/api/control/overview")
        self.assertEqual(response.status_code, 200)
        self.assertIn("counts", data)


class StaffSessionTests(ControlBase):
    """The panel's own sign-in: separate cookie, separate rows, separate logout."""

    def test_panel_sign_out_keeps_the_family_session(self):
        staff = self.staff_client()
        response, _ = self.request(staff, "/api/control/overview")
        self.assertEqual(response.status_code, 200)

        response, data = self.request(staff, "/api/control/logout", "POST", {})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.cookies["wbooks_staff"].value, "")
        # The logout response never rewrites the family cookie, and the account
        # behind it is still signed in.
        self.assertNotIn("wbooks_session", response.cookies)
        response, data = self.request(staff, "/api/session")
        self.assertEqual(data["user"]["email"], "staff@example.invalid")
        response, _ = self.request(staff, "/api/control/overview")
        self.assertEqual(response.status_code, 401)

    def test_family_sign_out_keeps_the_panel_session(self):
        staff = self.staff_client()
        response, _ = self.request(staff, "/api/auth/logout", "POST", {})
        self.assertEqual(response.status_code, 200)
        response, data = self.request(staff, "/api/session")
        self.assertIsNone(data["user"])
        # The staff person can keep working in the panel after leaving the app.
        response, _ = self.request(staff, "/api/control/overview")
        self.assertEqual(response.status_code, 200)

    def test_panel_login_does_not_select_a_child_or_unlock_the_parent(self):
        staff = Client()
        self.register(staff, email="staff@example.invalid")
        self.child(staff, "Panel bolasi")
        User.objects.filter(email="staff@example.invalid").update(is_staff=True)
        before = Session.objects.get(
            token_hash=digest(staff.cookies["wbooks_session"].value)
        )
        selected, parent_until = before.selected_child_id, before.parent_until

        response, data = self.request(
            staff,
            "/api/control/login",
            "POST",
            {"email": "staff@example.invalid", "password": PASSWORD},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["staff"]["name"], "")
        panel = Session.objects.get(
            token_hash=digest(response.cookies["wbooks_staff"].value)
        )
        self.assertEqual(panel.scope, Session.STAFF_SCOPE)
        self.assertIsNone(panel.selected_child_id)
        self.assertEqual(panel.parent_until, 0)
        after = Session.objects.get(pk=before.pk)
        self.assertEqual((after.selected_child_id, after.parent_until), (selected, parent_until))
        self.assertEqual(after.scope, Session.APP_SCOPE)
        # Only the panel cookie is issued to a fresh client, never the family one.
        fresh = Client()
        response, _ = self.request(
            fresh,
            "/api/control/login",
            "POST",
            {"email": "staff@example.invalid", "password": PASSWORD},
        )
        self.assertIn("wbooks_staff", response.cookies)
        self.assertEqual(response.cookies.get("wbooks_session"), None)

    def test_panel_session_is_shorter_than_a_family_session(self):
        staff = self.staff_client()
        panel = Session.objects.get(
            token_hash=digest(staff.cookies["wbooks_staff"].value)
        )
        family = Session.objects.get(
            token_hash=digest(staff.cookies["wbooks_session"].value)
        )
        now = int(time_module.time() * 1000)
        self.assertAlmostEqual(
            (panel.expires_at - now) / 3600000,
            Store.staff_session_hours,
            delta=0.01,
        )
        self.assertLess(panel.expires_at, family.expires_at)

    def test_panel_password_change_clears_the_temporary_flag(self):
        staff = self.staff_client()
        User.objects.filter(email="staff@example.invalid").update(
            must_change_password=True
        )
        response, data = self.request(staff, "/api/control/session")
        self.assertTrue(data["staff"]["mustChangePassword"])

        new_password = "brand-new-long-passphrase"
        response, data = self.request(
            staff, "/api/control/password", "POST", {"password": new_password}
        )
        self.assertEqual(response.status_code, 200)
        self.assertFalse(data["staff"]["mustChangePassword"])
        # The panel keeps working, and the new password is the real one now.
        response, _ = self.request(staff, "/api/control/overview")
        self.assertEqual(response.status_code, 200)
        response, _ = self.request(
            Client(),
            "/api/control/login",
            "POST",
            {"email": "staff@example.invalid", "password": new_password},
        )
        self.assertEqual(response.status_code, 200)
        response, _ = self.request(
            Client(),
            "/api/control/login",
            "POST",
            {"email": "staff@example.invalid", "password": PASSWORD},
        )
        self.assertEqual(response.status_code, 401)

    def test_panel_session_view_matches_the_signed_in_staff(self):
        staff = self.staff_client()
        response, data = self.request(staff, "/api/control/session")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["staff"]["email"], "staff@example.invalid")
        self.assertTrue(data["staff"]["isStaff"])
        response, _ = self.request(Client(), "/api/control/session")
        self.assertEqual(response.status_code, 401)

    def test_demoted_staff_cannot_read_or_rewrite_their_panel_session(self):
        """/api/control/session is a control endpoint like any other.

        The page asks it who is signed in before it draws anything, so a session
        that outlived the account's staff rights has to fail here too — and the
        password form must not stay reachable through it.
        """
        staff = self.staff_client()
        response, _ = self.request(staff, "/api/control/session")
        self.assertEqual(response.status_code, 200)
        User.objects.filter(email="staff@example.invalid").update(is_staff=False)
        response, data = self.request(staff, "/api/control/session")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(data["code"], "staff_required")
        response, _ = self.request(
            staff, "/api/control/password", "POST", {"password": "another-long-passphrase"}
        )
        self.assertEqual(response.status_code, 403)
        # The family side is untouched by all of this.
        response, data = self.request(staff, "/api/session")
        self.assertEqual(data["user"]["email"], "staff@example.invalid")


class ControlDashboardTests(ControlBase):
    def test_counts_and_child_name_table(self):
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        # Free plan allows one child; grant premium before adding two.
        now = int(time_module.time() * 1000)
        Subscription.objects.create(
            user=User.objects.get(uid=pdata["user"]["id"]), plan=self.plan(),
            provider="manual", created_at=now, expires_at=now + 86400000,
        )
        self.request(parent, "/api/children", "POST", {"name": "Ali", "avatar": "sun"})
        self.request(parent, "/api/children", "POST", {"name": "Vali", "avatar": "owl"})
        other, odata = self.parent_client(email="second@example.invalid")
        self.request(other, "/api/children", "POST", {"name": "Ali", "avatar": "cat"})
        Identity.objects.create(
            provider="google", subject="sub-1", user=User.objects.get(uid=odata["user"]["id"])
        )
        SubscriptionRequest.objects.create(
            user=User.objects.get(uid=odata["user"]["id"]), plan=self.plan("oilaviy")
        )
        response, data = self.request(staff, "/api/control/overview")
        counts = data["counts"]
        self.assertEqual(counts["parents"], 2)  # staff excluded
        self.assertEqual(counts["children"], 3)
        self.assertEqual(counts["activeSubscriptions"], 1)
        self.assertEqual(counts["todayRegistrations"], 3)  # both parents + staff today
        self.assertEqual(counts["pendingRequests"], 1)
        self.assertEqual(counts["googleLinked"], 1)
        self.assertEqual(counts["googleNotLinked"], 1)
        self.assertEqual(data["childNames"][0], {"name": "Ali", "count": 2})
        self.assertEqual(data["childNames"][1], {"name": "Vali", "count": 1})


class ControlUsersTests(ControlBase):
    def test_search_by_phone_email_name_and_child_name(self):
        staff = self.staff_client()
        parent, _ = self.parent_client(phone=PHONE)
        User.objects.filter(phone=PHONE).update(name="Aziz opa")
        self.request(parent, "/api/children", "POST", {"name": "Zuhra", "avatar": "fox"})
        self.parent_client(email="findme@example.invalid")
        for query, expected in ((quote(PHONE), 1), ("findme", 1), ("Aziz", 1), ("Zuhra", 1), ("zzz", 0)):
            response, data = self.request(staff, f"/api/control/users?q={query}")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(data["total"], expected, query)

    def test_user_card_details(self):
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        self.request(parent, "/api/children", "POST", {"name": "Ali", "avatar": "sun"})
        now = int(time_module.time() * 1000)
        Subscription.objects.create(
            user=User.objects.get(uid=pdata["user"]["id"]), plan=self.plan(),
            provider="manual", created_at=now, expires_at=now + 86400000,
        )
        response, data = self.request(staff, f"/api/control/users/{pdata['user']['id']}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["phone"], PHONE)
        self.assertEqual(len(data["children"]), 1)
        self.assertEqual(data["children"][0]["name"], "Ali")
        self.assertTrue(data["subscriptions"][0]["active"])
        self.assertIsNotNone(data["lastLoginAt"])
        response, _ = self.request(staff, "/api/control/users/00000000-0000-0000-0000-000000000000")
        self.assertEqual(response.status_code, 404)


class RequestFlowTests(ControlBase):
    def test_request_approve_creates_subscription_and_unlocks_premium(self):
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        response, data = self.request(
            parent, "/api/subscribe/request", "POST",
            {"plan": "premium-oila", "contact": "@aziz", "note": "To‘lov qilindi"},
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(data["request"]["status"], "pending")
        request_id = data["request"]["id"]
        # Duplicate pending request is rejected.
        response, _ = self.request(
            parent, "/api/subscribe/request", "POST", {"plan": "premium-oila"}
        )
        self.assertEqual(response.status_code, 409)
        # Staff sees it in the pending list.
        response, data = self.request(staff, "/api/control/requests?status=pending")
        self.assertEqual(len(data["requests"]), 1)
        self.assertEqual(data["requests"][0]["user"]["phone"], PHONE)
        # Approve.
        response, data = self.request(
            staff, f"/api/control/requests/{request_id}/approve", "POST", {"note": "OK"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["request"]["status"], "approved")
        sub = Subscription.objects.get(user__uid=pdata["user"]["id"])
        self.assertEqual(sub.provider, "manual")
        self.assertAlmostEqual(
            (sub.expires_at - sub.created_at) / 86400000, 30, delta=0.01
        )
        # The parent's session now carries premium access.
        response, session = self.request(parent, "/api/session")
        self.assertEqual(session["subscription"]["plan"], "premium-oila")
        # Audit trail recorded.
        self.assertTrue(
            AuditLog.objects.filter(action="request.approve", target_user__uid=pdata["user"]["id"]).exists()
        )
        # Re-approval conflicts.
        response, _ = self.request(
            staff, f"/api/control/requests/{request_id}/approve", "POST", {}
        )
        self.assertEqual(response.status_code, 409)

    def test_yearly_plan_and_reject_flow(self):
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        response, data = self.request(
            parent, "/api/subscribe/request", "POST", {"plan": "vip"}
        )
        request_id = data["request"]["id"]
        response, _ = self.request(
            staff, f"/api/control/requests/{request_id}/approve", "POST", {}
        )
        sub = Subscription.objects.get(user__uid=pdata["user"]["id"])
        self.assertAlmostEqual(
            (sub.expires_at - sub.created_at) / 86400000, 365, delta=0.01
        )
        # A second request can be rejected.
        response, data = self.request(
            parent, "/api/subscribe/request", "POST", {"plan": "oilaviy"}
        )
        rid = data["request"]["id"]
        response, data = self.request(
            staff, f"/api/control/requests/{rid}/reject", "POST", {"note": "To‘lov yo‘q"}
        )
        self.assertEqual(data["request"]["status"], "rejected")
        self.assertTrue(AuditLog.objects.filter(action="request.reject").exists())

    def test_request_requires_parent_unlock(self):
        parent, _ = self.parent_client(phone=PHONE)
        self.request(parent, "/api/parent/lock", "POST", {})
        response, data = self.request(
            parent, "/api/subscribe/request", "POST", {"plan": "premium-oila"}
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(data["code"], "parent_locked")

    def test_advice_request_without_plan_is_saved_and_needs_a_manual_plan(self):
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        response, data = self.request(
            parent, "/api/subscribe/request", "POST",
            {"plan": "", "name": "Aziza", "contact": PHONE, "note": "Qaysi tarif mos?"},
        )
        self.assertEqual(response.status_code, 201)
        self.assertIsNone(data["request"]["plan"])
        self.assertEqual(data["request"]["planName"], "Maslahat kerak")
        self.assertEqual(data["request"]["name"], "Aziza")
        # A second advice request while the first is pending is rejected.
        response, data = self.request(
            parent, "/api/subscribe/request", "POST", {"plan": "", "contact": PHONE}
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(data["code"], "request_pending")
        # Staff sees it in the pending list.
        response, data = self.request(staff, "/api/control/requests?status=pending")
        self.assertEqual(len(data["requests"]), 1)
        request_id = data["requests"][0]["id"]
        # Approval needs a plan, so it fails without creating a subscription.
        response, data = self.request(
            staff, f"/api/control/requests/{request_id}/approve", "POST", {}
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(data["code"], "request_plan_missing")
        self.assertFalse(Subscription.objects.exists())
        # A plan request from the same parent still goes through.
        response, _ = self.request(
            parent, "/api/subscribe/request", "POST",
            {"plan": "premium-oila", "contact": PHONE},
        )
        self.assertEqual(response.status_code, 201)
        # The advice request can be closed by rejecting it.
        response, data = self.request(
            staff, f"/api/control/requests/{request_id}/reject", "POST",
            {"note": "Bog‘landik"},
        )
        self.assertEqual(data["request"]["status"], "rejected")
        # An unknown plan slug is still a 404, not an advice request.
        response, data = self.request(
            parent, "/api/subscribe/request", "POST", {"plan": "yoq-tarif"}
        )
        self.assertEqual(response.status_code, 404)
        self.assertEqual(data["code"], "not_found")

    def test_telegram_notify_env_gated(self):
        import json
        import os

        from core.notify import notify_admin

        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("TELEGRAM_BOT_TOKEN", None)
            os.environ.pop("TELEGRAM_ADMIN_CHAT_ID", None)
            with mock.patch("core.notify.urllib.request.urlopen") as urlopen:
                self.assertFalse(notify_admin("test"))
                urlopen.assert_not_called()
        with mock.patch.dict(
            os.environ,
            {"TELEGRAM_BOT_TOKEN": "fixture-token", "TELEGRAM_ADMIN_CHAT_ID": "123"},
        ):
            with mock.patch("core.notify.urllib.request.urlopen") as urlopen:
                urlopen.return_value.__enter__.return_value.status = 200
                self.assertTrue(notify_admin("test"))
                urlopen.assert_called_once()
                sent = urlopen.call_args.args[0]
                self.assertEqual(json.loads(sent.data)["text"], "test")
                self.assertEqual(json.loads(sent.data)["chat_id"], "123")


class StaffMutationTests(ControlBase):
    def test_create_user_with_plan_and_forced_password_change(self):
        staff = self.staff_client()
        response, data = self.request(
            staff, "/api/control/users", "POST",
            {"phone": "+998931112233", "name": "Yangi oila", "plan": "premium-oila"},
        )
        self.assertEqual(response.status_code, 201)
        temp = data["tempPassword"]
        self.assertGreaterEqual(len(temp), 12)
        self.assertTrue(data["user"]["mustChangePassword"])
        self.assertEqual(data["subscription"]["plan"], "premium-oila")
        # The customer can sign in with the temporary password.
        customer = Client()
        response, session = self.request(
            customer, "/api/auth/login", "POST", {"phone": "+998931112233", "password": temp}
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(session["user"]["mustChangePassword"])
        response, session = self.request(
            customer, "/api/auth/password-change", "POST", {"password": "my-own-long-passphrase"}
        )
        self.assertFalse(session["user"]["mustChangePassword"])
        self.assertTrue(AuditLog.objects.filter(action="user.create").exists())
        # Duplicate contact conflicts.
        response, _ = self.request(
            staff, "/api/control/users", "POST", {"phone": "+998931112233"}
        )
        self.assertEqual(response.status_code, 409)

    def test_grant_subscription_and_reset_password(self):
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        uid = pdata["user"]["id"]
        response, data = self.request(
            staff, f"/api/control/users/{uid}/subscription", "POST",
            {"plan": "oilaviy", "days": 10},
        )
        self.assertEqual(response.status_code, 200)
        sub = Subscription.objects.get(user__uid=uid)
        self.assertAlmostEqual((sub.expires_at - sub.created_at) / 86400000, 10, delta=0.01)
        response, data = self.request(
            staff, f"/api/control/users/{uid}/reset-password", "POST", {}
        )
        self.assertEqual(response.status_code, 200)
        temp = data["tempPassword"]
        # Old session revoked; temp password works and forces a change.
        response, session = self.request(parent, "/api/session")
        self.assertIsNone(session["user"])
        response, session = self.request(
            Client(), "/api/auth/login", "POST", {"phone": PHONE, "password": temp}
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(session["user"]["mustChangePassword"])
        self.assertTrue(AuditLog.objects.filter(action="user.reset_password").exists())

    def test_audit_listing(self):
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        self.request(
            staff, f"/api/control/users/{pdata['user']['id']}/subscription", "POST",
            {"plan": "oilaviy"},
        )
        response, data = self.request(staff, "/api/control/audit")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["entries"][0]["action"], "subscription.grant")
        self.assertEqual(data["entries"][0]["actor"], "staff@example.invalid")


class SubscriberPanelTests(ControlBase):
    """Simplified staff flows: give / replace / cancel a subscription and the
    Obunachilar list that shows who is subscribed."""

    DAY = 86400000

    def subs(self, client, status="", q=""):
        return self.request(
            client,
            f"/api/control/subscriptions?status={status}&q={quote(q)}",
        )

    def test_grant_replaces_the_previous_staff_subscription(self):
        staff = self.staff_client()
        _parent, pdata = self.parent_client(phone=PHONE)
        uid = pdata["user"]["id"]
        response, data = self.request(
            staff, f"/api/control/users/{uid}/subscription", "POST",
            {"plan": "oilaviy", "days": 30},
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(data["takesEffect"])
        self.assertEqual(data["subscription"]["plan"], "oilaviy")
        response, data = self.request(
            staff, f"/api/control/users/{uid}/subscription", "POST",
            {"plan": "vip", "days": 90},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["replaced"], 1)
        self.assertEqual(data["subscription"]["plan"], "vip")
        # Exactly one running row is left, so the panel and the family agree.
        now = int(time_module.time() * 1000)
        running = Subscription.objects.filter(user__uid=uid, expires_at__gt=now)
        self.assertEqual([row.plan.slug for row in running], ["vip"])
        self.assertEqual(
            AuditLog.objects.filter(action="subscription.grant").count(), 2
        )

    def test_grant_never_cancels_a_subscription_the_family_paid_for(self):
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        uid = pdata["user"]["id"]
        now = int(time_module.time() * 1000)
        paid = Subscription.objects.create(
            user=User.objects.get(uid=uid), plan=self.plan("premium-oila"),
            provider="demo", created_at=now, expires_at=now + 300 * self.DAY,
        )
        response, data = self.request(
            staff, f"/api/control/users/{uid}/subscription", "POST",
            {"plan": "oilaviy", "days": 30},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["replaced"], 0)
        self.assertFalse(data["takesEffect"])
        self.assertEqual(data["subscription"]["plan"], "premium-oila")
        paid.refresh_from_db()
        self.assertEqual(paid.expires_at, now + 300 * self.DAY)

    def test_cancel_ends_the_subscription_and_keeps_the_history(self):
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        uid = pdata["user"]["id"]
        self.request(
            staff, f"/api/control/users/{uid}/subscription", "POST",
            {"plan": "premium-oila", "days": 365},
        )
        response, session = self.request(parent, "/api/session")
        self.assertEqual(session["subscription"]["plan"], "premium-oila")
        response, data = self.request(
            staff, f"/api/control/users/{uid}/subscription", "DELETE"
        )
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(data["subscription"])
        response, session = self.request(parent, "/api/session")
        self.assertIsNone(session["subscription"])
        # The row survives as history (Obunachilar still shows it as expired).
        self.assertEqual(Subscription.objects.filter(user__uid=uid).count(), 1)
        self.assertTrue(
            AuditLog.objects.filter(action="subscription.cancel").exists()
        )
        response, _ = self.request(
            staff, f"/api/control/users/{uid}/subscription", "DELETE"
        )
        self.assertEqual(response.status_code, 404)
        self.assertEqual(AuditLog.objects.filter(action="subscription.cancel").count(), 1)

    def test_subscribers_lists_families_with_status_filter_and_search(self):
        staff = self.staff_client()
        _active, adata = self.parent_client(phone="+998901111111")
        _expired_client, edata = self.parent_client(email="expired@example.invalid")
        now = int(time_module.time() * 1000)
        User.objects.filter(uid=adata["user"]["id"]).update(name="Dilnoza")
        # The active family has an old row too: only the newest one is listed.
        for user_uid, plan_slug, provider, expires in (
            (adata["user"]["id"], "oilaviy", "manual", now - 40 * self.DAY),
            (adata["user"]["id"], "vip", "manual", now + 20 * self.DAY),
            (edata["user"]["id"], "premium-oila", "manual", now - 5 * self.DAY),
        ):
            Subscription.objects.create(
                user=User.objects.get(uid=user_uid), plan=self.plan(plan_slug),
                provider=provider, created_at=now - 60 * self.DAY, expires_at=expires,
            )
        self.request(
            staff,
            f"/api/control/users/{adata['user']['id']}/entitlements",
            "POST",
            {"kind": "story", "key": "kitty-bogi", "days": 30},
        )
        response, data = self.subs(staff)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["total"], 2)
        self.assertEqual(data["counts"], {"active": 1, "expired": 1})
        first = data["subscriptions"][0]
        self.assertEqual(first["name"], "Dilnoza")
        self.assertEqual(first["plan"], "vip")  # the running row, not the old one
        self.assertTrue(first["active"])
        self.assertEqual(first["daysLeft"], 20)
        self.assertEqual(first["grants"], 1)
        self.assertEqual(data["subscriptions"][1]["active"], False)
        self.assertEqual(data["subscriptions"][1]["daysLeft"], 0)
        for status, expected in (("active", ["vip"]), ("expired", ["premium-oila"]), ("all", ["vip", "premium-oila"])):
            response, filtered = self.subs(staff, status=status)
            self.assertEqual(response.status_code, 200)
            self.assertEqual([row["plan"] for row in filtered["subscriptions"]], expected)
        response, found = self.subs(staff, q="+998901111111")
        self.assertEqual(found["total"], 1)
        response, found = self.subs(staff, q="Dilnoza")
        self.assertEqual(found["total"], 1)
        response, found = self.subs(staff, q="yo‘q")
        self.assertEqual(found["total"], 0)
        response, _ = self.subs(staff, status="bogus")
        self.assertEqual(response.status_code, 400)

    def test_subscriber_endpoints_are_staff_only(self):
        parent, _ = self.parent_client(phone=PHONE)
        response, data = self.subs(parent)
        self.assertEqual(response.status_code, 401)
        self.assertEqual(data["code"], "unauthorized")
        response, _ = self.request(
            parent, f"/api/control/users/{'0' * 36}/subscription", "DELETE"
        )
        self.assertEqual(response.status_code, 401)
        anon = Client()
        response, _ = self.subs(anon)
        self.assertEqual(response.status_code, 401)


class EntitlementTests(ControlBase):
    """Staff "Ruxsatlar": open one exact book or world for one family."""

    def grant(self, staff, uid, body):
        return self.request(staff, f"/api/control/users/{uid}/entitlements", "POST", body)

    def test_grant_opens_a_book_and_a_world_without_any_subscription(self):
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        uid = pdata["user"]["id"]
        child_id = self.child(parent)

        # Before the grant the premium book and world are locked.
        response, data = self.request(
            parent, f"/api/children/{child_id}/events", "POST",
            {"events": [{"id": self.event_id(), "type": "reading",
                         "storyId": "kitty-bogi", "page": 0, "complete": False}]},
        )
        self.assertEqual(response.status_code, 402)
        response, _ = self.request(
            parent, f"/api/children/{child_id}/events", "POST",
            {"events": [{"id": self.event_id(), "type": "theme", "theme": "ghost"}]},
        )
        self.assertEqual(response.status_code, 402)

        response, data = self.grant(
            staff, uid, {"kind": "story", "key": "kitty-bogi", "days": 30, "note": "To‘lov qilindi"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["entitlement"]["title"], "Kitty va Sehrli Bog‘")
        self.assertTrue(data["entitlement"]["active"])
        self.assertIsNotNone(data["entitlement"]["expiresAt"])
        self.assertEqual(data["entitlement"]["grantedBy"], "staff@example.invalid")

        response, data = self.grant(staff, uid, {"kind": "theme", "key": "ghost", "days": None})
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(data["entitlement"]["expiresAt"])

        response, session = self.request(parent, "/api/session")
        self.assertEqual(session["entitlements"]["stories"], ["kitty-bogi"])
        self.assertEqual(session["entitlements"]["themes"], ["ghost"])
        self.assertIsNone(session["subscription"])

        # The child can now read the book and switch to the world.
        response, _ = self.request(
            parent, f"/api/children/{child_id}/events", "POST",
            {"events": [{"id": self.event_id(), "type": "reading",
                         "storyId": "kitty-bogi", "page": 0, "complete": False}]},
        )
        self.assertEqual(response.status_code, 200)
        response, _ = self.request(
            parent, f"/api/children/{child_id}/events", "POST",
            {"events": [{"id": self.event_id(), "type": "theme", "theme": "ghost"}]},
        )
        self.assertEqual(response.status_code, 200)

        # The user card lists what was opened, by whom and until when.
        response, detail = self.request(staff, f"/api/control/users/{uid}")
        self.assertEqual(len(detail["entitlements"]), 2)
        self.assertEqual(
            {row["key"] for row in detail["entitlements"]}, {"kitty-bogi", "ghost"}
        )
        self.assertTrue(
            AuditLog.objects.filter(action="entitlement.grant", target_user__uid=uid).count() == 2
        )

    def test_expired_grant_stops_counting_and_revoke_removes_it(self):
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        uid = pdata["user"]["id"]
        self.grant(staff, uid, {"kind": "story", "key": "kitty-bogi", "days": 30})
        response, session = self.request(parent, "/api/session")
        self.assertEqual(session["entitlements"]["stories"], ["kitty-bogi"])

        # Move the deadline into the past: the grant expires on its own.
        Purchase.objects.filter(user__uid=uid).update(
            expires_at=int(time_module.time() * 1000) - 1000
        )
        response, session = self.request(parent, "/api/session")
        self.assertEqual(session["entitlements"]["stories"], [])
        response, detail = self.request(staff, f"/api/control/users/{uid}")
        self.assertFalse(detail["entitlements"][0]["active"])

        # Re-granting extends it; revoking removes the row entirely.
        response, _ = self.grant(staff, uid, {"kind": "story", "key": "kitty-bogi", "days": 90})
        self.assertEqual(response.status_code, 200)
        response, session = self.request(parent, "/api/session")
        self.assertEqual(session["entitlements"]["stories"], ["kitty-bogi"])
        response, data = self.request(
            staff, f"/api/control/users/{uid}/entitlements/story/kitty-bogi", "DELETE"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["revoked"], {"kind": "story", "key": "kitty-bogi"})
        response, session = self.request(parent, "/api/session")
        self.assertEqual(session["entitlements"]["stories"], [])
        self.assertTrue(
            AuditLog.objects.filter(action="entitlement.revoke", target_user__uid=uid).exists()
        )
        response, _ = self.request(
            staff, f"/api/control/users/{uid}/entitlements/story/kitty-bogi", "DELETE"
        )
        self.assertEqual(response.status_code, 404)

    def test_validation_and_staff_only(self):
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        uid = pdata["user"]["id"]
        # A parent cannot grant anything, not even to themselves: the panel
        # cookie is missing, so every route answers 401.
        response, data = self.grant(parent, uid, {"kind": "story", "key": "kitty-bogi", "days": 30})
        self.assertEqual(response.status_code, 401)
        self.assertEqual(data["code"], "unauthorized")
        response, _ = self.request(
            parent, f"/api/control/users/{uid}/entitlements/story/kitty-bogi", "DELETE"
        )
        self.assertEqual(response.status_code, 401)
        response, _ = self.request(parent, "/api/control/entitlements/options")
        self.assertEqual(response.status_code, 401)

        for body in (
            {"kind": "kitob", "key": "kitty-bogi", "days": 30},
            {"kind": "story", "key": "kitty-bogi", "days": 7},
            {"kind": "story", "key": "kitty-bogi", "days": "30"},
            {"kind": "story", "key": "kitty-bogi", "days": 30, "note": "x" * 201},
            {"kind": "story", "key": "kitty-bogi", "days": 30, "noma": 1},
        ):
            response, _ = self.grant(staff, uid, body)
            self.assertEqual(response.status_code, 400, body)
        for body in (
            {"kind": "story", "key": "yoq-kitob", "days": 30},
            {"kind": "theme", "key": "forest", "days": 30},
        ):
            response, data = self.grant(staff, uid, body)
            self.assertEqual(response.status_code, 404, body)
            self.assertEqual(data["code"], "not_found")
        response, _ = self.request(
            staff, "/api/control/users/00000000-0000-0000-0000-000000000000/entitlements",
            "POST", {"kind": "story", "key": "kitty-bogi", "days": 30},
        )
        self.assertEqual(response.status_code, 404)
        self.assertFalse(Purchase.objects.exists())

    def test_options_list_premium_books_and_worlds(self):
        staff = self.staff_client()
        response, data = self.request(staff, "/api/control/entitlements/options")
        self.assertEqual(response.status_code, 200)
        self.assertIn("kitty-bogi", [row["id"] for row in data["stories"]])
        self.assertTrue(all(row["premium"] or row["price"] > 0 for row in data["stories"]))
        self.assertEqual([row["id"] for row in data["themes"]], ["ghost", "kitty"])
        self.assertEqual(data["durations"], [30, 90, None])


class AuditJournalTests(ControlBase):
    """The journal must be readable: names, not slugs, and a who-snapshot."""

    DAY = 86400000

    def latest(self, action):
        row = AuditLog.objects.filter(action=action).order_by("-id").first()
        self.assertIsNotNone(row, f"no {action} audit row")
        return row.detail

    def journal(self, staff, action):
        response, data = self.request(staff, "/api/control/audit")
        self.assertEqual(response.status_code, 200)
        rows = [row for row in data["entries"] if row["action"] == action]
        self.assertTrue(rows, f"{action} missing from /api/control/audit")
        return rows[0]

    def test_grant_row_names_the_plan_and_the_family(self):
        staff = self.staff_client()
        _parent, pdata = self.parent_client(phone=PHONE)
        uid = pdata["user"]["id"]
        User.objects.filter(uid=uid).update(name="Aziza")
        self.request(
            staff, f"/api/control/users/{uid}/subscription", "POST",
            {"plan": "oilaviy", "days": 30},
        )
        detail = self.latest("subscription.grant")
        self.assertEqual(detail["planName"], self.plan("oilaviy").name)
        self.assertEqual(detail["days"], 30)
        self.assertIsNotNone(detail["expiresAt"])
        self.assertEqual(detail["target"], {"name": "Aziza", "phone": PHONE, "email": None})
        self.assertNotIn("previousPlan", detail)

        row = self.journal(staff, "subscription.grant")
        self.assertEqual(row["targetName"], "Aziza")
        self.assertEqual(row["targetPhone"], PHONE)
        self.assertEqual(row["targetUser"], "Aziza")

    def test_replaced_grant_records_the_plan_it_swapped_out(self):
        staff = self.staff_client()
        _parent, pdata = self.parent_client(phone=PHONE)
        uid = pdata["user"]["id"]
        self.request(
            staff, f"/api/control/users/{uid}/subscription", "POST",
            {"plan": "oilaviy", "days": 30},
        )
        self.request(
            staff, f"/api/control/users/{uid}/subscription", "POST",
            {"plan": "vip", "days": 90},
        )
        detail = self.latest("subscription.grant")
        self.assertEqual(detail["previousPlan"], "oilaviy")
        self.assertEqual(detail["previousPlanName"], self.plan("oilaviy").name)
        self.assertEqual(len(detail["replaced"]), 1)

    def test_cancel_row_names_every_plan_it_closed(self):
        staff = self.staff_client()
        _parent, pdata = self.parent_client(phone=PHONE)
        uid = pdata["user"]["id"]
        self.request(
            staff, f"/api/control/users/{uid}/subscription", "POST",
            {"plan": "premium-oila", "days": 365},
        )
        self.request(staff, f"/api/control/users/{uid}/subscription", "DELETE")
        detail = self.latest("subscription.cancel")
        self.assertEqual(detail["planNames"], [self.plan("premium-oila").name])
        self.assertEqual(detail["target"]["phone"], PHONE)
        # Old keys are untouched, so nothing that read them before breaks.
        self.assertEqual(detail["plans"], ["premium-oila"])

    def test_entitlement_rows_carry_the_book_title(self):
        staff = self.staff_client()
        _parent, pdata = self.parent_client(phone=PHONE)
        uid = pdata["user"]["id"]
        self.request(
            staff, f"/api/control/users/{uid}/entitlements", "POST",
            {"kind": "story", "key": "kitty-bogi", "days": 30},
        )
        detail = self.latest("entitlement.grant")
        self.assertEqual(detail["title"], Story.objects.get(story_id="kitty-bogi").title)
        self.assertNotEqual(detail["title"], "kitty-bogi")
        self.assertEqual(detail["target"]["phone"], PHONE)
        self.request(
            staff,
            "/api/control/users/%s/entitlements/story/kitty-bogi" % uid,
            "DELETE",
        )
        revoke = self.latest("entitlement.revoke")
        self.assertEqual(revoke["title"], Story.objects.get(story_id="kitty-bogi").title)
        self.assertEqual(revoke["target"]["phone"], PHONE)

    def test_request_and_user_rows_snapshot_the_family_too(self):
        """Every family-facing action stays readable, not just grants."""
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        User.objects.filter(uid=pdata["user"]["id"]).update(name="Aziza")
        _, created = self.request(
            parent,
            "/api/subscribe/request",
            "POST",
            {"plan": "premium-oila", "contact": PHONE},
        )
        self.request(
            staff, "/api/control/requests/%s/approve" % created["request"]["id"], "POST", {}
        )
        detail = self.latest("request.approve")
        self.assertEqual(detail["planName"], self.plan("premium-oila").name)
        self.assertEqual(detail["target"], {"name": "Aziza", "phone": PHONE, "email": None})
        row = self.journal(staff, "request.approve")
        self.assertEqual(row["targetName"], "Aziza")
        self.assertEqual(row["targetUser"], "Aziza")

        new_phone = "+998931114455"
        self.request(
            staff, "/api/control/users", "POST", {"phone": new_phone, "name": "Yangi oila"}
        )
        created_detail = self.latest("user.create")
        self.assertEqual(created_detail["target"]["phone"], new_phone)
        self.assertEqual(created_detail["target"]["name"], "Yangi oila")
        new_uid = User.objects.get(phone=new_phone).uid
        self.request(
            staff, f"/api/control/users/{new_uid}/reset-password", "POST", {}
        )
        self.assertEqual(
            self.latest("user.reset_password")["target"]["phone"], new_phone
        )

    def test_history_rows_without_the_new_keys_still_list(self):
        """Rows written before the payload grew names must keep rendering."""
        staff = self.staff_client()
        parent, pdata = self.parent_client(phone=PHONE)
        user = User.objects.get(uid=pdata["user"]["id"])
        AuditLog.objects.create(
            actor=User.objects.get(email="staff@example.invalid"),
            action="subscription.cancel",
            target_user=user,
            detail={"plans": ["oilaviy"], "subscriptions": [5]},
        )
        row = self.journal(staff, "subscription.cancel")
        self.assertEqual(row["detail"], {"plans": ["oilaviy"], "subscriptions": [5]})
        self.assertEqual(row["targetUser"], PHONE)
        self.assertEqual(row["targetPhone"], PHONE)
        # A content row has no family at all and must not invent one.
        AuditLog.objects.create(
            actor=User.objects.get(email="staff@example.invalid"),
            action="plan.update",
            detail={"slug": "oilaviy", "changed": ["price"]},
        )
        row = self.journal(staff, "plan.update")
        self.assertIsNone(row["targetUser"])
        self.assertEqual(row["targetName"], "")
        self.assertIsNone(row["targetPhone"])


class StaticConfigTests(ControlBase):
    def test_whitenoise_configured_and_admin_assets_findable(self):
        self.assertIn("whitenoise.middleware.WhiteNoiseMiddleware", settings.MIDDLEWARE)
        self.assertTrue(settings.STATIC_ROOT)
        self.assertTrue(finders.find("admin/css/base.css"))
        self.assertTrue(finders.find("admin/css/login.css"))