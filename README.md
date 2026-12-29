# Linkloom

A full-stack link-in-bio platform — claim a unique `@username`, curate links, style your page, and publish a fast, shareable profile.

Built with Node.js, Express, SQLite (`better-sqlite3`) for local development, PostgreSQL for durable serverless deployments, server-side sessions, and vanilla HTML/CSS/JS. Local development requires no external services or API keys.

## Features

### Public site & auth
- Responsive marketing landing page with live profile preview and theme switching
- Account registration, login, logout, and persistent server-side sessions (SQLite locally; PostgreSQL when `DATABASE_URL` is set)
- Password reset flow (`/forgot-password` and `/reset-password?token=...`) using hashed, single-use, 30-minute tokens (`password_reset_tokens`). Generating a new token invalidates previous ones, and completing a reset revokes all active sessions for that account.
  - **Local development (no email service required):** `/api/auth/forgot-password` returns the single-use `resetUrl` directly so the flow is fully testable offline.
  - **Production without an email provider:** unauthenticated `/api/auth/forgot-password` never returns a `resetUrl` (preventing account takeover by anyone who knows an email address) and returns an identical generic response for known and unknown emails. Signed-in users can generate their own reset link from **Settings → Security** (`POST /api/auth/reset-link`). `ALLOW_PUBLIC_RESET_LINKS=true` can explicitly re-enable link return if you wire up email delivery yourself (not recommended without email verification).
- Protected `/dashboard` and `/dashboard/*` routes (server-side guard plus client auth gate); password hashing with `bcryptjs` (cost 12) and session ID rotation at registration/login/password change
- Rate-limited authentication and account-security endpoints and input validation with Zod

### Dashboard (`/dashboard` and `/dashboard/*`)
All five views share a single authenticated shell (`public/dashboard.html`) using the History API (`pushState`/`popstate`) with active link highlighting (`aria-current="page"`), canonical URLs, loading/error/empty states, mobile drawer navigation, toast notifications, inline validation, and custom keyboard-accessible confirmation modals (no native `window.confirm`).

| Route | View | What it does |
| --- | --- | --- |
| `/dashboard` | Overview | Personalized welcome, link/published counts, publish toggle, share card with full `https://<host>/@username` (Copy with clipboard fallback + "Copied!" feedback, View, native `navigator.share` with copy fallback), quick actions, live phone preview |
| `/dashboard/links` | Links | Add, edit, delete, enable/disable, choose an icon, open links, and reorder via drag-and-drop or move buttons with persisted positions |
| `/dashboard/profile` | Profile | Avatar upload/remove (JPG/PNG/WEBP/GIF, max 2 MB), display name, username availability check before save (blocks reserved/taken names), bio (160 chars), live preview. Username changes update every URL and handle label across the dashboard. |
| `/dashboard/appearance` | Appearance | Public profile theme (`sage`, `slate`, `dusk`, `sand`, `ocean`, `forest`, `midnight`), custom background/text hex colours, button style (`solid`, `outline`, `soft`), and button shape (`rounded`, `pill`, `square`). Edits preview immediately as a draft (`Unsaved changes`) and persist only on explicit **Save**, rendering on `/@username`. The dashboard's own app theme/accent preferences (`light`/`dark`/`system`, accent palettes) stay separate in `localStorage`. |
| `/dashboard/settings` | Settings | Account info, real email change (password required), password change (revokes other sessions and rotates the current session), active session count, sign out other sessions, generate self-service reset link, and account deletion (requires password + typing `DELETE` + modal confirmation, then redirects to `/login?deleted=1`). The sidebar account card opens a menu with avatar/initials, name, `@username`, email, View public page, Account settings, and Log out. |

Route and session behavior:
- Unauthenticated requests to `/dashboard` and `/dashboard/*` redirect (`302`) to `/login?next=<encoded original URL>` from the server without serving any private markup. Logged-in users get the shell with `Cache-Control: no-store`, and the client verifies `/api/auth/me` before fetching private data. Legacy aliases (`/dashboard.html`, `/public/dashboard.html`, `/public/dashboard`) 302 on Express; on Vercel, `/dashboard.html` is also a physical file in `public/` that the CDN can serve directly — that static shell contains no private data, all private APIs return `401` without a session, and `dashboard.js` gates on `/api/auth/me` before fetching anything (redirecting logged-out visitors to `/login?next=...` and rewriting `/dashboard.html` to `/dashboard` via `replaceState`).
- Legacy `/dashboard.html` and hash/unknown sub-paths are normalized to canonical `/dashboard/...` paths via `history.replaceState`. Signed-in users visiting `/login`, `/register`, `/forgot-password`, or `/reset-password` are redirected to `/dashboard`.
- Logging out destroys the session on the server, clears the session cookie and client state, and redirects to `/login`. Browser Back after logout shows no private content.

### Public profile (`/@username`)
- Canonical public URL is `https://<host>/@username` (used in the dashboard share card and `<link rel="canonical">`). `/u/:username` and `/:username` also render the same profile for convenience; `/api/public/:username` returns public JSON.
- Requires **no authentication** and works on direct load/refresh on Vercel (Express catch-all routes render it dynamically).
- Server-rendered HTML with `data-page="public-profile"`, saved `data-theme`, `data-btn-style`, `data-btn-shape`, and `--p-*` CSS custom properties, plus SEO/social metadata (`title`, `description`, canonical URL, Open Graph, Twitter Card).
- Only **published** profiles are reachable; only **enabled** links are shown. Unknown, invalid, or unpublished usernames return a designed `404` page (`.not-found-shell`), never a stack trace.
- No private fields (such as email address or user IDs) are exposed in HTML or public JSON.
- 7 curated themes: Sage, Slate, Dusk, Sand, Ocean, Forest, Midnight; custom hex background/text colors and button style/shape are combined safely on the server.
- Responsive layout, reduced-motion support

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
| `BASE_URL` | `http://localhost:<PORT>` | Public origin used for canonical/OG URLs and absolute reset links. Must be a valid `http://` or `https://` origin; if unset, localhost, or an invalid placeholder value, the app falls back to Vercel's `VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_URL` and then the request origin. |
| `DB_PATH` | `./data/linktree.db` | Local SQLite path; ignored when `DATABASE_URL` is set |
| `DATABASE_URL` | unset | PostgreSQL connection URL. Required on Vercel; use Neon’s pooled URL for app requests. |
| `BLOB_READ_WRITE_TOKEN` | unset | Vercel Blob token for durable avatar uploads. Required on Vercel when uploading avatars (uploads return `503` with a clear message if unset on Vercel). |
| `BLOB_STORE_ID` | unset | Optional Blob store ID check. When set, it must match the store embedded in `BLOB_READ_WRITE_TOKEN`; the app rejects mismatched credentials instead of uploading to the wrong store. |
| `ALLOW_PUBLIC_RESET_LINKS` | unset (`false` in production, link return enabled outside production) | Leave unset in production unless you have added email verification/delivery. When `NODE_ENV=production` and this is not `'true'`, `/api/auth/forgot-password` never returns `resetUrl`. |

Never commit `.env` (it is listed in `.gitignore`).

## Data model

SQLite (WAL mode, foreign keys enforced) locally, or PostgreSQL when `DATABASE_URL` is set. The schema is initialized by `src/db.js`:

- `users` — `id`, `email` (unique, case-insensitive), `password_hash`, `created_at`
- `profiles` — `id`, `user_id` (unique FK, `ON DELETE CASCADE`), `username` (unique, case-insensitive), `display_name`, `bio`, `avatar_url`, `theme`, `bg_color` (hex or `''`), `text_color` (hex or `''`), `button_style` (`solid`/`outline`/`soft`), `button_shape` (`rounded`/`pill`/`square`), `published`, timestamps. New columns are added idempotently via `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` on startup.
- `links` — `id`, `profile_id` (FK, `ON DELETE CASCADE`), `title`, `url`, `icon`, `position`, `enabled`, timestamps
- `password_reset_tokens` — `id`, `user_id` (FK, `ON DELETE CASCADE`), `token_hash` (SHA-256 of the random token, never the raw token), `expires_at` (epoch ms), `used_at`, `created_at`
- `sessions` — `sid`, `sess` (JSON session payload including `userId`), `expire` (SQLite or PostgreSQL Express session store)
- `rate_limits` — shared PostgreSQL auth rate-limit counters in production

## HTTP API

All `/api/*` responses set `Cache-Control: no-store`. Authenticated endpoints require a valid session cookie and scope every query to the current user.

### Auth & account security

| Method | Path | Auth | Body / notes |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public (rate-limited) | `{ email, password, confirmPassword, username, displayName }` → creates account + profile, starts session |
| `POST` | `/api/auth/login` | Public (rate-limited) | `{ identifier, password }` (`identifier` = email or username; `email` also accepted) |
| `POST` | `/api/auth/logout` | Public | Destroys server session and clears cookie |
| `GET` | `/api/auth/me` | Public | `{ user }` (sanitized user or `null`); never includes password hash |
| `POST` | `/api/auth/forgot-password` | Public (rate-limited) | `{ email }` → generic message; `resetUrl` included only when public link delivery is allowed (non-production by default) |
| `POST` | `/api/auth/reset-link` | Required (security rate-limited) | `{}` → generates a self-service 30-minute `resetUrl` for the signed-in user (works in production without email) |
| `POST` | `/api/auth/reset-password` | Public (rate-limited) | `{ token, password, confirmPassword }` → marks token used, updates password, revokes sessions and remaining tokens |
| `POST` | `/api/auth/change-password` | Required (security rate-limited) | `{ currentPassword, newPassword, confirmNewPassword }` → revokes all other sessions and reset tokens, rotates current session ID/cookie |
| `POST` | `/api/auth/change-email` | Required (security rate-limited) | `{ email, password }` → requires current password, rejects duplicates |
| `GET` | `/api/auth/sessions` | Required | `{ activeSessions }` — count of non-expired sessions for this user |
| `POST` | `/api/auth/revoke-sessions` | Required (security rate-limited) | `{ password }` → deletes other sessions (`sid <> req.sessionID`), keeps current device signed in |
| `DELETE` | `/api/auth/account` | Required (security rate-limited) | `{ password, confirmation: "DELETE" }` → deletes user/profile/links/tokens, cleans up avatar storage, destroys session |

### Profile, links & public data

| Method | Path | Auth | Body / notes |
| --- | --- | --- | --- |
| `GET` | `/api/profile` | Required | Own `profile` + all `links` (including disabled) |
| `PUT` | `/api/profile` | Required | Partial-safe update of `displayName`, `username`, `bio`, `theme`, `bgColor`, `textColor`, `buttonStyle`, `buttonShape`, `published` — omitted fields keep stored values. Hex colours normalize to 6-digit lowercase (`#abc` → `#aabbcc`); empty string clears override. |
| `POST` | `/api/profile/avatar` | Required | Upload avatar (`multipart/form-data`, field `avatar`; JPG/PNG/WEBP/GIF, max 2 MB) to Vercel Blob or local `public/uploads/avatars/` |
| `DELETE` | `/api/profile/avatar` | Required | Remove uploaded avatar and clear `avatarUrl` |
| `GET` | `/api/profile/check-username?username=` | Public (self-aware) | `{ available, reason? }` — format, length, reserved-word, and uniqueness check (own current username counts as available when signed in) |
| `GET` | `/api/links` | Required | All own links ordered by `position` |
| `POST` | `/api/links` | Required | `{ title, url, icon?, enabled? }` → create link |
| `PUT` | `/api/links/:id` | Required (owner only) | Update `title`, `url`, `icon`, `enabled` (partial updates supported) |
| `DELETE` | `/api/links/:id` | Required (owner only) | Delete link and compact positions |
| `PUT` | `/api/links/reorder` | Required | Persist order via `{ orderedIds: [...] }` (must list every own link exactly once) |
| `GET` | `/api/public/:username` | Public | Published profile + enabled links only (`404` for unknown or unpublished) |

## Security notes

- Passwords are hashed with `bcryptjs` (cost 12); plaintext passwords are never stored or returned.
- `helmet` sets security headers including a restrictive Content Security Policy and `frame-ancestors: 'none'`.
- Session cookies are `httpOnly`, `SameSite=Lax`, and `Secure` when `NODE_ENV=production`; login, registration, and password changes rotate the session ID. Sessions are stored in the selected database.
- Password reset tokens are 32 random bytes stored only as SHA-256 hashes, expire after 30 minutes, are single-use, and supersede previous tokens for the same user. In production without an email provider, unauthenticated `forgot-password` never returns reset links, and `getBaseUrl` prefers configured `BASE_URL` / platform-provided `VERCEL_*` origins over request `Host` headers to prevent host-header poisoning.
- Authentication and account-security endpoints are rate-limited; API bodies are limited to 200 KB; avatar uploads to 2 MB with MIME filtering.
- Zod validates all input; usernames follow strict character/length/reserved-word rules (`RESERVED_USERNAMES` blocks `admin`, `dashboard`, `login`, `forgot-password`, `u`, etc.); link URLs must parse as `http:` or `https:` (blocks `javascript:`, `data:`, `file:`, etc.).
- Custom appearance hex colours are validated against a strict hex regex before being embedded in inline CSS variables; SSR attribute values are HTML-escaped.
- Server-rendered profile pages HTML-escape all user-controlled strings and add `rel="noopener noreferrer nofollow ugc"` to outbound links.
- Every profile/link mutation checks ownership via `WHERE id = ? AND profile_id = ?`.

## Vercel deployment

The project exports the existing Express app from `server.js`; Vercel detects it as a Node.js Function and serves files from `public/` at the URL root. No `vercel.json` is needed. The `build` script checks server and migration JavaScript syntax; there is no frontend bundling step.

Configure these variables for the Vercel project (Production and any Preview environments that should work):

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon pooled PostgreSQL connection URL for serverless app traffic. |
| `SESSION_SECRET` | Yes | Random secret of at least 32 characters. Generate with the command above. |
| `BASE_URL` | Recommended | Canonical public HTTPS origin, e.g. `https://ojimz-linktree.vercel.app`; do not include a path. Used for canonical URLs and self-service reset links. |
| `BLOB_READ_WRITE_TOKEN` | For avatar uploads | Vercel Blob read/write token. Existing local avatar files must be migrated to Blob before deploying their references. Without it, avatar upload returns `503` on Vercel (all other features work). |
| `BLOB_STORE_ID` | Optional store-ID guard | When set, this must identify the same Blob store as `BLOB_READ_WRITE_TOKEN`. A `store_` prefix is accepted. |
| `NODE_ENV` | Platform | Vercel runs production Functions with production semantics. |
| `ALLOW_PUBLIC_RESET_LINKS` | No (leave unset) | Leave unset in production so strangers cannot request password reset tokens for arbitrary emails. Signed-in users generate their own links in Settings. |

Do not set `DB_PATH` on Vercel: the filesystem is ephemeral and the app selects PostgreSQL whenever `DATABASE_URL` is present. Database schema initialization (including new `profiles` appearance columns and `password_reset_tokens`), sessions, and authentication rate-limit counters use PostgreSQL. Avatar images are stored in Vercel Blob; the local disk upload path is for development only.

On Vercel, server routes for `/dashboard`, `/dashboard/*`, `/@username`, `/u/:username`, and `/:username` are handled by the Express Function, so direct loads and refreshes work without a SPA rewrite config. Static dashboard asset requests that bypass the Function never expose private data because all private data comes from authenticated `/api/*` endpoints that return `401` without a valid session.

Before deploying an existing local database:

1. Back up `data/linktree.db` and create/configure the Neon database and a Vercel Blob store.
2. Set `DATABASE_URL` to the target database URL and `BLOB_READ_WRITE_TOKEN` in the local environment. For a one-time migration, a direct Neon connection is preferred over the pooled runtime URL.
3. Run `npm run migrate:postgres`. Set `DB_PATH` first if the local database is not at `./data/linktree.db`. The script copies users (including password hashes), profiles, link ordering/visibility, and local avatar files; it is safe to rerun for the same source and target. Session records are intentionally excluded, so users sign in again.
4. Add the production variables to Vercel, connect the existing GitHub repository, and deploy from Vercel. This repository does not create or configure a Vercel project and does not deploy automatically from this guide.
5. Run `npm run build` and `npm test` before deployment. `npm start` remains available for a traditional Node host; on Vercel the platform invokes the exported Express app.

Never commit `.env` files, database URLs, session secrets, or Blob tokens. The repository ignores `.env*` except the checked-in `.env.example`, as well as `.vercel/` and local database files.

## Project structure

```text
server.js                 Express app, API routes, dashboard guards, SSR public profiles, security middleware
src/db.js                 SQLite/PostgreSQL adapters and schema migrations
src/appearance.js         Public profile theme tokens and custom appearance CSS variable builder
src/validation.js         Zod schemas, username/reserved-name rules, hex color and safe URL validation
src/auth.js               Session/user helpers (requireAuth, sanitizeUser)
src/session-store.js      SQLite-backed Express session store
src/postgres-session-store.js PostgreSQL-backed Express session store
src/postgres-rate-limit-store.js Shared PostgreSQL auth rate-limit store
scripts/migrate-sqlite-to-postgres.js One-time local data/avatar migration
index.html                Root shim for Vercel/Express static resolution (real landing page is public/index.html)
public/index.html         Landing page
public/login.html         Sign-in page
public/register.html      Sign-up page
public/forgot-password.html Request a password reset link
public/reset-password.html  Choose a new password with a reset token
public/dashboard.html     Authenticated dashboard shell for /dashboard and /dashboard/*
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
