"""Security regressions: headers, temporary-password gate, proxy IP, parent gate.

These are attack-surface tests rather than happy-path feature tests:
- a response from anywhere Django serves must carry the baseline headers;
- `must_change_password` must block the API, not just the UI;
- a forged X-Forwarded-For prefix must not move a rate-limit bucket;
- every parent-only endpoint must answer 403 until the parent unlocks.
"""

import json

from django.test import Client, override_settings

from core.models import User
from core.tests import ApiBase, ORIGIN, PASSWORD

NEW_PASSWORD = "brand-new-long-passphrase"


def post_json(client, path, body, **extra):
    return client.post(
        path,
        data=json.dumps(body),
        content_type="application/json",
        HTTP_ORIGIN=ORIGIN,
        HTTP_X_WBOOKS_CLIENT="web",
        **extra,
    )


class SecurityHeaderTests(ApiBase):
    def test_api_answers_carry_the_baseline_headers_and_a_json_csp(self):
        response = Client().get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["X-Content-Type-Options"], "nosniff")
        self.assertEqual(
            response.headers["Referrer-Policy"], "strict-origin-when-cross-origin"
        )
        self.assertEqual(response.headers["X-Frame-Options"], "DENY")
        self.assertEqual(response["Cache-Control"], "no-store")
        policy = response.headers["Content-Security-Policy"]
        self.assertIn("default-src 'none'", policy)
        self.assertIn("frame-ancestors 'none'", policy)

    def test_admin_html_is_framed_out_but_keeps_its_own_scripts(self):
        response = Client().get("/admin/login/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["X-Frame-Options"], "DENY")
        self.assertEqual(response.headers["X-Content-Type-Options"], "nosniff")
        policy = response.headers["Content-Security-Policy"]
        self.assertIn("frame-ancestors 'none'", policy)
        self.assertIn("script-src 'self'", policy)
        # The panel's own assets are same-origin, never a remote script host.
        self.assertNotIn("https://", policy.split("frame-ancestors")[0])


class PasswordChangeGateTests(ApiBase):
    def test_a_temporary_family_password_blocks_the_api_until_it_is_replaced(self):
        client = Client()
        self.register(client)
        User.objects.update(must_change_password=True)

        for path, method, body in (
            ("/api/content", "GET", None),
            ("/api/children", "POST", {"name": "Bola", "avatar": "sun"}),
            ("/api/parent/overview", "GET", None),
        ):
            response = (
                client.get(path)
                if method == "GET"
                else post_json(client, path, body)
            )
            self.assertEqual(response.status_code, 403, path)
            self.assertEqual(response.json()["code"], "password_change_required")

        # The form needs to know who it is changing, so the session stays
        # readable while everything else waits.
        response, data = self.request(client, "/api/session")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(data["user"]["mustChangePassword"])

        response, data = self.request(
            client, "/api/auth/password-change", "POST", {"password": NEW_PASSWORD}
        )
        self.assertEqual(response.status_code, 200)
        self.assertFalse(data["user"]["mustChangePassword"])
        self.assertNotIn(
            "password_change_required",
            client.get("/api/content").content.decode(),
        )

    def test_a_temporary_staff_password_only_blocks_the_panel(self):
        client = Client()
        self.register(client, email="staff@example.invalid")
        User.objects.update(is_staff=True, must_change_password=True)
        response, _ = self.request(
            client,
            "/api/control/login",
            "POST",
            {"email": "staff@example.invalid", "password": PASSWORD},
        )
        self.assertEqual(response.status_code, 200)

        response, data = self.request(client, "/api/control/overview")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(data["code"], "password_change_required")

        response, data = self.request(client, "/api/control/session")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(data["staff"]["mustChangePassword"])

        response, data = self.request(
            client, "/api/control/password", "POST", {"password": NEW_PASSWORD}
        )
        self.assertEqual(response.status_code, 200)
        self.assertFalse(data["staff"]["mustChangePassword"])
        response, _ = self.request(client, "/api/control/overview")
        self.assertEqual(response.status_code, 200)


class ParentGateApiTests(ApiBase):
    def test_parent_only_endpoints_stay_locked_until_a_secret_is_verified(self):
        client = Client()
        self.register(client)
        child_id = self.child(client, "Aziza")
        # A fresh sign-in opens the parent area for setup; close it first so
        # every request below starts from a child's point of view.
        response, _ = self.request(client, "/api/parent/lock", "POST", {})
        self.assertEqual(response.status_code, 200)

        blocked = (
            ("GET", "/api/parent/overview", None),
            ("GET", "/api/parent/videos", None),
            ("POST", "/api/subscribe/request", {"contact": "@parent", "plan": ""}),
            ("POST", "/api/subscribe/checkout", {"plan": "oilaviy"}),
            (
                "PATCH",
                f"/api/children/{child_id}",
                {"name": "Boshqa ism"},
            ),
            ("DELETE", f"/api/children/{child_id}", None),
        )
        for method, path, body in blocked:
            if method == "GET":
                response = client.get(path)
            elif method == "DELETE":
                response = client.delete(
                    path,
                    data=json.dumps({}),
                    content_type="application/json",
                    HTTP_ORIGIN=ORIGIN,
                    HTTP_X_WBOOKS_CLIENT="web",
                )
            else:
                response = client.patch if method == "PATCH" else client.post
                response = response(
                    path,
                    data=json.dumps(body),
                    content_type="application/json",
                    HTTP_ORIGIN=ORIGIN,
                    HTTP_X_WBOOKS_CLIENT="web",
                )
            self.assertEqual(response.status_code, 403, path)
            self.assertEqual(response.json()["code"], "parent_locked", path)

        response, _ = self.request(
            client,
            "/api/parent/unlock",
            "POST",
            {"method": "password", "secret": PASSWORD},
        )
        self.assertEqual(response.status_code, 200)
        response, _ = self.request(client, "/api/parent/overview")
        self.assertEqual(response.status_code, 200)
        response, _ = self.request(
            client,
            "/api/subscribe/request",
            "POST",
            {"contact": "@parent", "plan": ""},
        )
        self.assertEqual(response.status_code, 201)


class ForwardedForRateLimitTests(ApiBase):
    def login(self, client, forwarded_for):
        return post_json(
            client,
            "/api/auth/login",
            {"email": "missing@example.invalid", "password": "wrong-long-passphrase"},
            HTTP_X_FORWARDED_FOR=forwarded_for,
        )

    @override_settings(WBOOKS_LOGIN_LIMIT=2)
    def test_a_forged_forwarded_for_prefix_cannot_escape_the_bucket(self):
        client = Client()
        self.register(client)
        for forged in ("1.1.1.1", "2.2.2.2"):
            response = self.login(client, f"{forged}, 198.51.100.9")
            self.assertEqual(response.status_code, 401)
        # Same rightmost (proxy-observed) address, new forged prefix: the
        # bucket is already full.
        response = self.login(client, "3.3.3.3, 198.51.100.9")
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.json()["code"], "rate_limited")

        # A genuinely different client address gets its own bucket.
        response = self.login(client, "1.1.1.1, 203.0.113.77")
        self.assertEqual(response.status_code, 401)

    @override_settings(
        WBOOKS_LOGIN_LIMIT=1, WBOOKS_TRUSTED_IP_HEADER="cf-connecting-ip"
    )
    def test_a_configured_proxy_header_is_used_instead_of_forwarded_for(self):
        client = Client()
        self.register(client)
        first = post_json(
            client,
            "/api/auth/login",
            {"email": "missing@example.invalid", "password": "wrong-long-passphrase"},
            HTTP_X_FORWARDED_FOR="198.51.100.9",
            HTTP_CF_CONNECTING_IP="203.0.113.5",
        )
        self.assertEqual(first.status_code, 401)
        second = post_json(
            client,
            "/api/auth/login",
            {"email": "missing@example.invalid", "password": "wrong-long-passphrase"},
            HTTP_X_FORWARDED_FOR="198.51.100.10",
            HTTP_CF_CONNECTING_IP="203.0.113.5",
        )
        self.assertEqual(second.status_code, 429)

    @override_settings(WBOOKS_LOGIN_LIMIT=1, WBOOKS_TRUSTED_IP_HEADER="")
    def test_an_unconfigured_proxy_header_is_ignored(self):
        client = Client()
        self.register(client)
        first = post_json(
            client,
            "/api/auth/login",
            {"email": "missing@example.invalid", "password": "wrong-long-passphrase"},
            HTTP_X_FORWARDED_FOR="198.51.100.9",
            HTTP_CF_CONNECTING_IP="203.0.113.5",
        )
        self.assertEqual(first.status_code, 401)
        second = post_json(
            client,
            "/api/auth/login",
            {"email": "missing@example.invalid", "password": "wrong-long-passphrase"},
            HTTP_X_FORWARDED_FOR="198.51.100.9",
            HTTP_CF_CONNECTING_IP="203.0.113.6",
        )
        self.assertEqual(second.status_code, 429)
