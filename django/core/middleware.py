"""Security headers for everything Django serves.

The public SPA is hosted by Vercel (which sets its own headers in
`vercel.json`); Django answers the API and the staff `/admin` backup. The API
only returns JSON, so it gets the strictest policy that can never break a page.
`/admin` keeps Django's own scripts and inline widgets working while still
refusing to be framed.

Request-level hints (`X-Forwarded-For`) are handled in `views.client_ip`,
because they are input, not output.
"""

# No document is ever rendered from an API response.
API_CSP = (
    "default-src 'none'; "
    "frame-ancestors 'none'; "
    "base-uri 'none'; "
    "form-action 'none'"
)

# Django admin loads its own JS/CSS and a few inline values (the theme toggle,
# the calendar widgets), so same-origin scripts and inline styles must stay
# allowed. It is staff-only and now cannot be framed or used as a base tag.
ADMIN_CSP = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; "
    "font-src 'self' data:; "
    "connect-src 'self'; "
    "frame-ancestors 'none'; "
    "base-uri 'self'; "
    "form-action 'self'; "
    "object-src 'none'"
)


def content_security_policy(request, response):
    content_type = (response.get("Content-Type") or "").lower()
    if request.path.startswith("/api/"):
        return API_CSP
    if content_type.startswith("text/html"):
        return ADMIN_CSP
    return None


class SecurityHeadersMiddleware:
    """Attach the baseline headers to every Django response."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        response.setdefault("X-Content-Type-Options", "nosniff")
        response.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.setdefault("X-Frame-Options", "DENY")
        response.setdefault(
            "Cross-Origin-Opener-Policy", "same-origin-allow-popups"
        )
        policy = content_security_policy(request, response)
        if policy:
            response.setdefault("Content-Security-Policy", policy)
        return response
