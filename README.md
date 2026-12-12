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
| Content | `django/core/seed/library.json` | Server-only seed for `import_library`; never bundled — the API is the only source of story text |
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
django/.venv/bin/python django/manage.py import_library   # seed from django/core/seed/library.json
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
| `WBOOKS_TRUSTED_PROXY_HOPS` | How many proxies append `X-Forwarded-For` (default `1`; only the rightmost hop is trusted). Set `2` when Vercel rewrites `/api/*` to Render, so both edges are skipped |
| `WBOOKS_TRUSTED_IP_HEADER` | Optional header a proxy overwrites, e.g. `cf-connecting-ip`; empty means ignore it |
| `WBOOKS_SITE_URL` | Canonical base for account links |

## Tests

```sh
npm run typecheck
npm run lint
npm test                     # Vitest: content/cache, progress, outbox, meta, PWA, headers
npm run build && npm run check:bundle   # fails if any story text reached dist/
django/.venv/bin/python django/manage.py test core
npm run test:e2e             # Playwright; starts its own API on port 3101
```

The Django suite runs on an in-memory database. Keep the real dev database out
of git; `django/db.sqlite3` is ignored.

## What ships today

- Library, story pages, reader with six themes, quiz, rewards, profile.
- The personal bookshelf is the main Home (`/`) experience. It starts as a
  compact five-place cabinet, widens after five books, and adds rows as the
  collection grows. Illustrated spine emblems, earned badges and cumulative
  5/15/30/50-book levels use existing completion records without a migration.
  Rereading preserves the original completion and never adds another copy.
  Old `/rewards` links redirect to Home, preserving selected-book parameters;
  no separate My World navigation item is needed.
- Phone or e-mail + password accounts (scrypt hashes), HttpOnly session cookies,
  parent PIN/password gate, per-child progress, offline event outbox.
- Manual subscription/shop flow: plans and single stories/themes are granted by
  staff after payment via Telegram (`@idrok_admin`); checkout endpoints
  intentionally answer `402 manual_payment`.
- Staff panel at its own secret path (`/anor-panel-7k3q`), on its own
  cookie: overview, users, requests, books (CRUD + import/export), pricing,
  audit journal.
- Content only from the API: no story text ships in the JS bundle. Anonymous
  and unentitled readers receive a preview (cover, blurb, first page,
  questions without answers); a plan, VIP or a purchased story returns the
  whole book. The last answer the server allowed is cached in `localStorage`,
  so an already-opened book still opens offline.
- Server-enforced gates: the parent area (`require_parent`) and the temporary
  `must_change_password` flag both answer `403` from the API, not just from
  the UI. Login/panel rate limits key on the proxy-appended
  `X-Forwarded-For` hop, so a forged prefix cannot reset the bucket.
- Security headers on both halves: `vercel.json` sets CSP, `X-Frame-Options`,
  `Referrer-Policy` and `nosniff` for the SPA; `core/middleware.py` does the
  same for the API and `/admin` (strict `default-src 'none'` for JSON).
- SEO: per-route `<title>`, description, Open Graph, canonical and `noindex` for
  private areas (`src/app/meta.ts`, `src/app/PageMeta.tsx`).
- PWA: `public/manifest.webmanifest` + `public/sw.js` cache the shell and static
  art only. `/api` is never cached, so reader sync and progress are unaffected.
  A waiting worker shows the "Yangi versiya tayyor" banner instead of reloading
  mid-story.

## Personal bookshelf checks

`npm run test:world` starts its own local Vite preview and exercises the child
flow with fixture content and local test profiles. It never calls a production
API, creates an account or modifies the development database. A Playwright
Chromium installation is required; an existing compatible browser can instead
be supplied through `MY_WORLD_BROWSER_EXECUTABLE` and, if needed,
`MY_WORLD_BROWSER_ARGS` (a JSON array of launch arguments).

The check covers 320px, 390px and desktop layouts; visible touch targets; dialog
focus and Escape; accessibility; rereading and quiz navigation; first completion;
reload persistence; one-tap library opening; reduced motion; five-place cabinet
growth; old-link redirects; and resuming an unfinished story from Home. Screenshots are
written to `docs/visual-review/my-world/`, or `MY_WORLD_CAPTURE_DIR` when set.
These use test progress and do not describe real children or production speed.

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
