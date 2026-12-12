# IdrokReads — interactive stories for small readers

An Uzbek-language reading app for ages 6–10: original illustrated stories, six
world themes, one reader engine, quizzes, parent accounts and a staff control
panel. The frontend is a Vite + React + TypeScript SPA; the API is Django.

Live: <https://idrok-reads.vercel.app> (frontend) → `/api/*` → Django on Render.

## Stack

| Part | Where | Notes |
| --- | --- | --- |
| Frontend | `src/` | React 19, Vite 7, TypeScript, CSS Modules, `lucide-react` |
| API | `django/` | Django 6, SQLite locally / Postgres when `DATABASE_URL` is set |
| Content | `src/content/library.json` | Seed for `import_library`; the API is the source of truth at runtime |
| Static art | `public/art`, `public/worlds` | WebP/JPEG + `-sm` 480px siblings for `srcset` |

## Requirements

- Node.js **22+** (works on 22.23; Node 24 is what CI/devs usually run)
- Python **3.12**
- A Chromium/Chrome binary only for Playwright (`CHROMIUM_PATH` if not `/usr/bin/chromium`)

## Run locally

```sh
npm ci
python3 -m venv django/.venv
django/.venv/bin/pip install -r django/requirements.txt
django/.venv/bin/python django/manage.py migrate
django/.venv/bin/python django/manage.py import_library   # seed from src/content/library.json
npm run dev                                                # Vite :5173 + Django :3001
```

Open <http://127.0.0.1:5173>. `npm run dev` runs migrations first, starts
Django on `API_PORT` (default 3001) and Vite, which proxies `/api` to it.
Override the database with `WBOOKS_DB_PATH` (default `django/db.sqlite3`).

`npm run build` writes the production SPA to `dist/`. `npm start` only runs the
Django API — it does not serve `dist/`, so use a static host (or `npm run dev`)
for the frontend.

### Environment

| Variable | Purpose |
| --- | --- |
| `DJANGO_SECRET_KEY` | Required in production; falls back to a dev key locally |
| `DATABASE_URL` | `postgres://…` on Render; unset means SQLite |
| `DJANGO_ALLOWED_HOSTS`, `WBOOKS_ALLOWED_HOSTS` | Host/origin allow-list for writes |
| `GOOGLE_CLIENT_ID` | Enables Google sign-in; unset hides the button |
| `WBOOKS_COOKIE_SECURE=1` | Secure session cookie (auto on Render) |
| `WBOOKS_REGISTER_LIMIT`, `WBOOKS_LOGIN_LIMIT`, `WBOOKS_RESET_LIMIT` | Rate limits |
| `WBOOKS_SITE_URL` | Canonical base for account links |

## Tests

```sh
npm run typecheck
npm run lint
npm test                     # Vitest: content, progress, outbox, meta, PWA helpers
django/.venv/bin/python django/manage.py test core
npm run test:e2e             # Playwright; starts its own API on port 3101
```

The Django suite runs on an in-memory database. Keep the real dev database out
of git; `django/db.sqlite3` is ignored.

## What ships today

- Library, story pages, reader with six themes, quiz, rewards, profile.
- Phone or e-mail + password accounts (scrypt hashes), HttpOnly session cookies,
  parent PIN/password gate, per-child progress, offline event outbox.
- Manual subscription/shop flow: plans and single stories/themes are granted by
  staff after payment via Telegram (`@idrok_admin`); checkout endpoints
  intentionally answer `402 manual_payment`.
- Staff panel at `/control`: overview, users, requests, books (CRUD +
  import/export), pricing, audit journal.
- Paywall enforced by the API: anonymous and unentitled readers receive a
  preview (cover, blurb, first page, questions without answers). Only a plan,
  VIP or a purchased story returns the whole book.
- SEO: per-route `<title>`, description, Open Graph, canonical and `noindex` for
  private areas (`src/app/meta.ts`, `src/app/PageMeta.tsx`).
- PWA: `public/manifest.webmanifest` + `public/sw.js` cache the shell and static
  art only. `/api` is never cached, so reader sync and progress are unaffected.
  A waiting worker shows the "Yangi versiya tayyor" banner instead of reloading
  mid-story.

## Deploy

| Target | Source repo | Notes |
| --- | --- | --- |
| Vercel (frontend) | `mukhammadmaqsud/idrok-reads` | `npm run build` → `dist/`; `vercel.json` proxies `/api/*` to Render and lists the SPA routes explicitly so unknown paths return 404 |
| Render (API) | `mukhammadmansur/idrok-reads` | Root directory `django/`, `main`; `DATABASE_URL` + `DJANGO_SECRET_KEY` required |

Push to both repositories, or point both providers at the same repo, otherwise
the two halves drift. Vercel also serves `robots.txt`, `sitemap.xml`,
`manifest.webmanifest` and `sw.js` from `public/`.

## Assets

Every illustration is re-encoded to ≤1100px and paired with a 480px `-sm`
sibling; `srcSet` picks the small file for cards and the large one for the
reader. Re-run the compressor (Pillow) if new art is added.

See `docs/` for the account contract, Google setup and the audit. Some older
documents predate the Django port; `README.md` is the current source of truth.
