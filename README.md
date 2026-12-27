# Linkloom

A full-stack link-in-bio platform — claim a unique `@username`, curate links, style your page, and publish a fast, shareable profile.

Built with Node.js, Express, SQLite (`better-sqlite3`), server-side sessions, and vanilla HTML/CSS/JS. No external services or API keys are required to run locally.

## Features

### Public site & auth
- Responsive marketing landing page with live profile preview and theme switching
- Account registration, login, logout, and persistent server-side sessions
- Protected `/dashboard` routes; password hashing with `bcryptjs` (cost 12) and session ID rotation at registration/login
- Rate-limited authentication endpoints and input validation with Zod

### Dashboard
- **Overview:** stats, publish toggle, quick copy link, and live phone preview
- **Links:** add, edit, delete, show/hide, choose an icon, and drag-and-drop reorder with persisted positions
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
| `DB_PATH` | `./data/linktree.db` | Path to the SQLite database file |

Never commit `.env` (it is listed in `.gitignore`).

## Data model

SQLite (WAL mode, foreign keys enforced) with migrations in `src/db.js`:

- `users` — `id`, `email` (unique, case-insensitive), `password_hash`, `created_at`
- `profiles` — `id`, `user_id` (unique FK), `username` (unique, case-insensitive), `display_name`, `bio`, `avatar_url`, `theme`, `published`, timestamps
- `links` — `id`, `profile_id` (FK), `title`, `url`, `icon`, `position`, `enabled`, timestamps
- `sessions` — `sid`, `sess`, `expire` (custom Express session store in `src/session-store.js`)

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
- Session cookies are `httpOnly`, `SameSite=Lax`, and `Secure` when `NODE_ENV=production`; login and registration rotate the session ID. Sessions live in SQLite and expired rows are pruned periodically.
- Authentication endpoints are rate-limited; API bodies are limited to 200 KB; avatar uploads to 2 MB with MIME filtering.
- Zod validates all input; usernames follow strict character/length/reserved-word rules; link URLs must parse as `http:` or `https:` (blocks `javascript:`, `data:`, `file:`, etc.).
- Server-rendered profile pages HTML-escape all user-controlled strings and add `rel="noopener noreferrer nofollow ugc"` to outbound links.
- Every profile/link mutation checks ownership via `WHERE id = ? AND profile_id = ?`.

## Production readiness checklist

1. Set `NODE_ENV=production`, a strong random `SESSION_SECRET`, and `BASE_URL` to your public HTTPS origin.
2. Terminate TLS at your reverse proxy (required for `Secure` session cookies); forward `X-Forwarded-Proto` and `X-Forwarded-For` (`trust proxy` is enabled in production).
3. Provide persistent storage for `DB_PATH` and `public/uploads/avatars` (SQLite files + uploaded images).
4. Run `npm test` before deploying, then start with `npm start` behind a process manager (e.g. systemd, PM2, or a container). There is no separate compile/bundle step; this app runs directly on Node.js.
5. Back up the SQLite database (WAL mode: back up `-db`, `-wal`, and `-shm` together or use SQLite's backup API).

This project is not deployed to any hosting provider by default.

## Project structure

```text
server.js                 Express app, API routes, SSR public profiles, security middleware
src/db.js                 SQLite connection, schema, migrations
src/validation.js         Zod schemas, username rules, safe URL validation
src/auth.js               Session/user helpers
src/session-store.js      SQLite-backed Express session store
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
