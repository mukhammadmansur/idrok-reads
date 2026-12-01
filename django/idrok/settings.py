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

# Development only; replace in production.
SECRET_KEY = "django-insecure-idrokreads-dev-only-key"

DEBUG = True

ALLOWED_HOSTS = ["*"]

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

# /admin static assets served by runserver in development.
STATIC_URL = "static/"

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

# Render terminates TLS at its edge, so cookies there are always Secure.
WBOOKS_COOKIE_SECURE = (
    os.environ.get("WBOOKS_COOKIE_SECURE", "0") == "1"
    or os.environ.get("RENDER", "").lower() in ("1", "true")
)

# Same knobs the Node store accepted; override in tests via override_settings.
WBOOKS_REGISTER_LIMIT = int(os.environ.get("WBOOKS_REGISTER_LIMIT", "10"))
WBOOKS_LOGIN_LIMIT = int(os.environ.get("WBOOKS_LOGIN_LIMIT", "20"))
WBOOKS_RESET_LIMIT = int(os.environ.get("WBOOKS_RESET_LIMIT", "5"))

# Base URL used in password-reset emails so links point at the Vercel site.
WBOOKS_SITE_URL = os.environ.get(
    "WBOOKS_SITE_URL", "https://idrok-reads.vercel.app"
).rstrip("/")

# Password-reset emails: any free SMTP (e.g. Brevo smtp-relay.brevo.com:587)
# via env vars; without EMAIL_HOST Django logs messages to the console.
if os.environ.get("EMAIL_HOST"):
    EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    EMAIL_HOST = os.environ["EMAIL_HOST"]
    EMAIL_PORT = int(os.environ.get("EMAIL_PORT", "587"))
    EMAIL_HOST_USER = os.environ.get("EMAIL_HOST_USER", "")
    EMAIL_HOST_PASSWORD = os.environ.get("EMAIL_HOST_PASSWORD", "")
    EMAIL_USE_TLS = os.environ.get("EMAIL_USE_TLS", "1") == "1"
    DEFAULT_FROM_EMAIL = os.environ.get(
        "EMAIL_FROM",
        os.environ.get("EMAIL_HOST_USER", "") or "IdrokReads <noreply@idrokreads.uz>",
    )
else:
    EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"

# Epoch-ms clock; tests freeze it via override_settings.
CLOCK = lambda: int(__import__("time").time() * 1000)  # noqa: E731

LANGUAGE_CODE = "uz"

TIME_ZONE = "Asia/Tashkent"

USE_I18N = True

USE_TZ = True

# The Node backend scopes its auth cookie to /api.
SESSION_COOKIE_PATH = "/api"

# Node routes have no trailing-slash redirects.
APPEND_SLASH = False

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
