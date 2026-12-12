"""Django settings for the IdrokReads (iqro-kids) backend.

Port of the Node.js backend (server/store.mjs). Kept minimal; django.contrib
auth/admin/messages/staticfiles are enabled for the content-management /admin
site (P2). API views live under /api, hence SESSION_COOKIE_PATH and
APPEND_SLASH below.
"""

import os
from pathlib import Path

# django/ directory.
BASE_DIR = Path(__file__).resolve().parent.parent

# Production flag: Render sets RENDER=true automatically.
_IS_RENDER = os.environ.get("RENDER", "").lower() in ("1", "true")

DEBUG = os.environ.get(
    "DJANGO_DEBUG", "0" if _IS_RENDER else "1"
).lower() in ("1", "true", "yes")

# In production set DJANGO_SECRET_KEY in environment variables.
SECRET_KEY = (
    os.environ.get("DJANGO_SECRET_KEY")
    or os.environ.get("SECRET_KEY")
    or "django-insecure-idrokreads-dev-only-key"
)

# Public hostnames allowed as browser Origin when a proxy (Vercel rewrite)
# fronts the backend, whose own Host header is the onrender domain.
WBOOKS_ALLOWED_REQUEST_HOSTS = [
    host.strip()
    for host in os.environ.get(
        "WBOOKS_ALLOWED_HOSTS",
        "idrok-reads.vercel.app,idrok-reads.onrender.com",
    ).split(",")
    if host.strip()
]

_raw_allowed_hosts = os.environ.get("DJANGO_ALLOWED_HOSTS", "")
ALLOWED_HOSTS = (
    [host.strip() for host in _raw_allowed_hosts.split(",") if host.strip()]
    if _raw_allowed_hosts.strip()
    else (
        ["*"]
        if DEBUG
        else [
            "127.0.0.1",
            "localhost",
            "testserver",
            "[::1]",
            ".onrender.com",
            *WBOOKS_ALLOWED_REQUEST_HOSTS,
        ]
    )
)

INSTALLED_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.auth",
    "django.contrib.admin",
    "django.contrib.staticfiles",
    "core.apps.CoreConfig",
]

MIDDLEWARE = [
    # Outermost so every response (API, admin, WhiteNoise static) carries the
    # baseline security headers.
    "core.middleware.SecurityHeadersMiddleware",
    # WhiteNoise serves /static (Django admin CSS/JS) even with DEBUG=0,
    # where runserver's static helper is disabled. Must stay near the top.
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    # django.contrib.auth's middleware is only needed for the /admin site;
    # the app's own accounts (core.User) use the custom cookie auth below.
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    # CSRF left at Django defaults; the API slice exempts API views.
    "django.middleware.csrf.CsrfViewMiddleware",
]

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# /admin static assets: collected into STATIC_ROOT (gitignored) and served
# by WhiteNoise in both development and production (DEBUG=0 on Render).
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    # Compressed (no manifest) so a missing collectstatic step degrades to
    # plain files instead of raising ValueError on every {% static %} call.
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedStaticFilesStorage"},
}

ROOT_URLCONF = "idrok.urls"

WSGI_APPLICATION = "idrok.wsgi.application"

# Same env var the Node backend used (server/index.mjs); ":memory:" for tests.
# WAL + IMMEDIATE + a generous busy timeout match Node's better-sqlite3 (which
# ran WAL): the dev server is multithreaded and the app fires parallel
# activity/event writes, which deadlock under the default rollback journal.
DATABASE_URL = os.environ.get("DATABASE_URL", "")

if DATABASE_URL.startswith(("postgres://", "postgresql://")):
    # Hosted Postgres (e.g. Neon free tier) survives Render redeploys.
    from urllib.parse import unquote, urlparse

    _db = urlparse(DATABASE_URL)
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": unquote(_db.path.lstrip("/")),
            "USER": unquote(_db.username or ""),
            "PASSWORD": unquote(_db.password or ""),
            "HOST": _db.hostname or "",
            "PORT": _db.port or "",
            "OPTIONS": {"sslmode": "require"},
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": os.environ.get("WBOOKS_DB_PATH", BASE_DIR / "db.sqlite3"),
            "OPTIONS": {
                "timeout": 20,
                "transaction_mode": "IMMEDIATE",
                "init_command": "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;",
            },
        }
    }

# Google Sign-In client id; empty disables Google login (same as Node).
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "")

# Optional test hook: callable returning Google JWKS ({"keys": [...]}).
GOOGLE_FETCH_KEYS = None

# Render terminates TLS at its edge, so cookies there are always Secure.
WBOOKS_COOKIE_SECURE = (
    os.environ.get("WBOOKS_COOKIE_SECURE", "0") == "1"
    or os.environ.get("RENDER", "").lower() in ("1", "true")
)

# Same knobs the Node store accepted; override in tests via override_settings.
WBOOKS_REGISTER_LIMIT = int(os.environ.get("WBOOKS_REGISTER_LIMIT", "10"))
WBOOKS_LOGIN_LIMIT = int(os.environ.get("WBOOKS_LOGIN_LIMIT", "20"))
WBOOKS_RESET_LIMIT = int(os.environ.get("WBOOKS_RESET_LIMIT", "5"))
# The staff panel is reached through a secret URL, but a URL is not a control:
# its sign-in gets its own, tighter bucket so a leaked link cannot be ground
# through at the family-login rate.
WBOOKS_STAFF_LOGIN_LIMIT = int(os.environ.get("WBOOKS_STAFF_LOGIN_LIMIT", "10"))

# Which address a rate-limit bucket belongs to. Render's proxy appends the
# address it actually saw to X-Forwarded-For, so only the rightmost entry is
# trustworthy — everything to its left came from the caller and can be
# forged. Raise WBOOKS_TRUSTED_PROXY_HOPS when another trusted proxy (a CDN)
# sits in front and also appends. WBOOKS_TRUSTED_IP_HEADER names a single
# header that such a proxy overwrites (e.g. "cf-connecting-ip"); keep it empty
# unless the deployment is actually behind that proxy, or the header becomes
# just another spoofable claim.
WBOOKS_TRUSTED_PROXY_HOPS = max(
    1, int(os.environ.get("WBOOKS_TRUSTED_PROXY_HOPS", "1"))
)
WBOOKS_TRUSTED_IP_HEADER = os.environ.get(
    "WBOOKS_TRUSTED_IP_HEADER", ""
).strip().lower()

# Public base URL used to build admin-generated password-reset links.
WBOOKS_SITE_URL = os.environ.get(
    "WBOOKS_SITE_URL", "https://idrok-reads.vercel.app"
).rstrip("/")

# Epoch-ms clock; tests freeze it via override_settings.
CLOCK = lambda: int(__import__("time").time() * 1000)  # noqa: E731

LANGUAGE_CODE = "uz"

TIME_ZONE = "Asia/Tashkent"

USE_I18N = True

USE_TZ = True

# The app's own auth uses the custom wbooks_session cookie (scoped to /api
# in views) and the staff panel uses wbooks_staff (scoped to /api/control);
# Django's session cookie here is only for /admin, so it must be site-wide or
# admin requests would never send it.
SESSION_COOKIE_PATH = "/"

# Node routes have no trailing-slash redirects.
APPEND_SLASH = False

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
