# Linkloom

A full-stack link-in-bio platform — claim a unique `@username`, curate links, style your page, and publish a fast, shareable profile.

Built with Node.js, Express, SQLite (`better-sqlite3`) for local development, PostgreSQL for durable serverless deployments, server-side sessions, and vanilla HTML/CSS/JS. Local development requires no external services or API keys.

## Features

### Public site & auth
- Responsive marketing landing page with live profile preview and theme switching
- Account registration, login, logout, and persistent server-side sessions (SQLite locally; PostgreSQL when `DATABASE_URL` is set)
- Protected `/dashboard` routes; password hashing with `bcryptjs` (cost 12) and session ID rotation at registration/login
- Rate-limited authentication endpoints and input validation with Zod

### Dashboard
- **Overview:** stats, publish toggle, quick copy link, and live phone preview
- **Links:** add, edit, delete, show/hide, choose an icon, and reorder by drag-and-drop or move buttons with persisted positions
- **Profile:** display name, unique username with live availability check, bio (160 chars), and JPG/PNG/WEBP/GIF avatar upload (max 2 MB) with removal
- **Appearance:** app color mode (`light` / `dark` / `system`) and 8 accent palettes persisted in `localStorage`; 7 public profile themes persisted per account
- **Settings:** account details, public URL, copy/view page, log out
- Toast notifications, confirmation dialogs, inline validation, loading states, keyboard-accessible modals

### Public profile (`/:username`)
- Server-rendered HTML for fast loads and SEO/social sharing (`title`, `description`, canonical URL, Open Graph, Twitter Card)
- Only **published** profiles are reachable; only **enabled** links are shown
- 7 curated themes: Sage, Slate, Dusk, Sand, Ocean, Forest, Midnight
- Responsive layout, reduced-motion support, custom 404 page

## Requirements

- Node.js 18+ (tested on Node 26)
- npm

## Getting started

```bash
npm install
# PowerShell: Copy-Item .env.example .env
# macOS/Linux: cp .env.example .env
# Set SESSION_SECRET in .env to a random value before production deployment.
npm start
```

Open `http://localhost:3000`. The SQLite database (`data/linktree.db`) is created and migrated automatically on first start.

For development with auto-reload:

```bash
npm run dev
```

Run the automated test suite:

```bash
npm test
```

Tests use an isolated temporary SQLite database; they never touch `data/linktree.db`.

## Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port to listen on |
| `NODE_ENV` | `development` | Set to `production` for secure cookies, `trust proxy`, and static asset caching |
| `SESSION_SECRET` | development-only fallback | Secret used to sign session cookies. Production startup requires at least 32 characters; generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `BASE_URL` | `http://localhost:<PORT>` | Public origin used for canonical/OG URLs |
| `DB_PATH` | `./data/linktree.db` | Local SQLite path; ignored when `DATABASE_URL` is set |
| `DATABASE_URL` | unset | PostgreSQL connection URL. Required on Vercel; use Neon’s pooled URL for app requests. |
| `BLOB_READ_WRITE_TOKEN` | unset | Vercel Blob token for durable avatar uploads. Required on Vercel when uploading avatars. |

Never commit `.env` (it is listed in `.gitignore`).

## Data model

SQLite (WAL mode, foreign keys enforced) locally, or PostgreSQL when `DATABASE_URL` is set. The schema is initialized by `src/db.js`:

- `users` — `id`, `email` (unique, case-insensitive), `password_hash`, `created_at`
- `profiles` — `id`, `user_id` (unique FK), `username` (unique, case-insensitive), `display_name`, `bio`, `avatar_url`, `theme`, `published`, timestamps
- `links` — `id`, `profile_id` (FK), `title`, `url`, `icon`, `position`, `enabled`, timestamps
- `sessions` — `sid`, `sess`, `expire` (SQLite or PostgreSQL Express session store)
- `rate_limits` — shared PostgreSQL auth rate-limit counters in production

## HTTP API

All `/api/*` responses set `Cache-Control: no-store`. Authenticated endpoints require a valid session cookie and scope every query to the current user.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create account + profile, start session |
| `POST` | `/api/auth/login` | Authenticate, start session |
| `POST` | `/api/auth/logout` | Destroy session |
| `GET` | `/api/auth/me` | Current user (or `null`) |
| `GET` | `/api/profile` | Own profile + all links |
| `PUT` | `/api/profile` | Update display name, username, bio, theme, publish flag |
| `POST` | `/api/profile/avatar` | Upload avatar (`multipart/form-data`, field `avatar`) |
| `DELETE` | `/api/profile/avatar` | Remove uploaded avatar |
| `GET` | `/api/profile/check-username?username=` | Availability / reserved-name check |
| `GET` | `/api/links` | All own links |
| `POST` | `/api/links` | Create link |
| `PUT` | `/api/links/:id` | Update link (partial updates supported) |
| `DELETE` | `/api/links/:id` | Delete link and compact positions |
| `PUT` | `/api/links/reorder` | Persist order via `{ orderedIds: [...] }` |
| `GET` | `/api/public/:username` | Published profile + enabled links only |

## Security notes

- Passwords are hashed with `bcryptjs` (cost 12); plaintext passwords are never stored or returned.
- `helmet` sets security headers including a restrictive Content Security Policy and `frame-ancestors: 'none'`.
- Session cookies are `httpOnly`, `SameSite=Lax`, and `Secure` when `NODE_ENV=production`; login and registration rotate the session ID. Sessions are stored in the selected database.
- Authentication endpoints are rate-limited; API bodies are limited to 200 KB; avatar uploads to 2 MB with MIME filtering.
- Zod validates all input; usernames follow strict character/length/reserved-word rules; link URLs must parse as `http:` or `https:` (blocks `javascript:`, `data:`, `file:`, etc.).
- Server-rendered profile pages HTML-escape all user-controlled strings and add `rel="noopener noreferrer nofollow ugc"` to outbound links.
- Every profile/link mutation checks ownership via `WHERE id = ? AND profile_id = ?`.

## Vercel deployment

The project exports the existing Express app from `server.js`; Vercel detects it as a Node.js Function and serves files from `public/` at the URL root. No `vercel.json` is needed. The `build` script checks server and migration JavaScript syntax; there is no frontend bundling step.

Configure these variables for the Vercel project (Production and any Preview environments that should work):

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon pooled PostgreSQL connection URL for serverless app traffic. |
| `SESSION_SECRET` | Yes | Random secret of at least 32 characters. Generate with the command above. |
| `BASE_URL` | Recommended | Canonical public HTTPS origin, e.g. `https://your-domain.example`; do not include a path. |
| `BLOB_READ_WRITE_TOKEN` | For avatar uploads | Vercel Blob read/write token. Existing local avatar files must be migrated to Blob before deploying their references. |
| `NODE_ENV` | Platform | Vercel runs production Functions with production semantics. |

Do not set `DB_PATH` on Vercel: the filesystem is ephemeral and the app selects PostgreSQL whenever `DATABASE_URL` is present. Database schema initialization, sessions, and authentication rate-limit counters use PostgreSQL. Avatar images are stored in Vercel Blob; the local disk upload path is for development only.

Before deploying an existing local database:

1. Back up `data/linktree.db` and create/configure the Neon database and a Vercel Blob store.
2. Set `DATABASE_URL` to the target database URL and `BLOB_READ_WRITE_TOKEN` in the local environment. For a one-time migration, a direct Neon connection is preferred over the pooled runtime URL.
3. Run `npm run migrate:postgres`. Set `DB_PATH` first if the local database is not at `./data/linktree.db`. The script copies users (including password hashes), profiles, link ordering/visibility, and local avatar files; it is safe to rerun for the same source and target. Session records are intentionally excluded, so users sign in again.
4. Add the production variables to Vercel, connect the existing GitHub repository, and deploy from Vercel. This repository does not create or configure a Vercel project and does not deploy automatically from this guide.
5. Run `npm run build` and `npm test` before deployment. `npm start` remains available for a traditional Node host; on Vercel the platform invokes the exported Express app.

Never commit `.env` files, database URLs, session secrets, or Blob tokens. The repository ignores `.env*` except the checked-in `.env.example`, as well as `.vercel/` and local database files.

## Project structure

```text
server.js                 Express app, API routes, SSR public profiles, security middleware
src/db.js                 SQLite/PostgreSQL adapters and schema
src/validation.js         Zod schemas, username rules, safe URL validation
src/auth.js               Session/user helpers
src/session-store.js      SQLite-backed Express session store
src/postgres-session-store.js PostgreSQL-backed Express session store
src/postgres-rate-limit-store.js Shared PostgreSQL auth rate-limit store
scripts/migrate-sqlite-to-postgres.js One-time local data/avatar migration
public/index.html         Landing page
public/login.html         Sign-in page
public/register.html      Sign-up page
public/dashboard.html     Authenticated dashboard
public/css/               base, landing, auth, dashboard, profile styles
public/js/                landing, auth, dashboard, profile, theme scripts
public/favicon.svg        Site icon
public/assets/images/     OG avatar fallback
public/uploads/avatars/   User-uploaded avatars (gitignored)
data/                     SQLite database (gitignored)
test/app.test.js          End-to-end HTTP/security test suite
```

See [DEVELOPMENT_PROGRESS.md](./DEVELOPMENT_PROGRESS.md) for takeover findings, verified checks, and remaining deployment work.

## License
ISC
