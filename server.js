require('dotenv').config();
const path = require('path');
const fs = require('fs');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { put, del } = require('@vercel/blob');

const db = require('./src/db');
const { buildAppearance } = require('./src/appearance');
const SqliteSessionStore = require('./src/session-store');
const PostgresSessionStore = require('./src/postgres-session-store');
const PostgresRateLimitStore = require('./src/postgres-rate-limit-store');
const { requireAuth, getCurrentUser, sanitizeUser } = require('./src/auth');
const {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  deleteAccountSchema,
  changeEmailSchema,
  revokeSessionsSchema,
  profileSchema,
  linkSchema,
  linkUpdateSchema,
  reorderSchema,
  normalizeUsername,
  formatZodError,
  formatZodFields,
} = require('./src/validation');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const IS_PROD = process.env.NODE_ENV === 'production';
const IS_VERCEL = Boolean(process.env.VERCEL);

if (IS_PROD && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error('SESSION_SECRET must be set to a random value of at least 32 characters in production.');
}

if (IS_PROD) app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      "img-src": ["'self'", "data:", "https:", "blob:"],
      "script-src": ["'self'"],
      "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      "font-src": ["'self'", "https://fonts.gstatic.com", "data:"],
      "connect-src": ["'self'"],
      "object-src": ["'none'"],
      "base-uri": ["'self'"],
      "frame-ancestors": ["'none'"]
    }
  },
  crossOriginEmbedderPolicy: false,
}));
app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: false }));
// Never cache API responses: they can contain private user data and must stay fresh.
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

app.use((req, res, next) => {
  db.ready.then(() => next()).catch(next);
});

const activeSessionStore = db.isPostgres ? new PostgresSessionStore() : new SqliteSessionStore();
if (!db.isPostgres) setInterval(() => activeSessionStore.clearExpired(), 1000 * 60 * 15).unref();

app.use(session({
  store: activeSessionStore,
  secret: process.env.SESSION_SECRET || 'dev-insecure-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: IS_PROD,
    maxAge: 1000 * 60 * 60 * 24 * 7,
  }
}));

const isTest = process.env.NODE_ENV === 'test';
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 2000 : 30,
  ...(db.isPostgres ? { store: new PostgresRateLimitStore() } : {}),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again later.' }
});

const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 2000 : 10,
  ...(db.isPostgres ? { store: new PostgresRateLimitStore() } : {}),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again later.' }
});

const accountSecurityLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 2000 : 40,
  keyGenerator: (req) => `acctsec:${ipKeyGenerator(req.ip || 'unknown')}`,
  ...(db.isPostgres ? { store: new PostgresRateLimitStore() } : {}),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again later.' }
});

// Favicon: serve SVG asset for browser /favicon.ico requests as well
app.get('/favicon.ico', (req, res) => {
  res.type('image/svg+xml');
  return res.sendFile(path.join(__dirname, 'public', 'favicon.svg'));
});

// Static (dashboard shell always goes through its auth guard; legacy aliases redirect to /dashboard)
app.get(['/dashboard.html', '/public/dashboard.html', '/public/dashboard'], (req, res) => {
  if (!req.session.userId) {
    const next = encodeURIComponent(req.originalUrl || '/dashboard');
    return res.redirect(`/login?next=${next}`);
  }
  return res.redirect('/dashboard');
});
app.use('/public', express.static(path.join(__dirname, 'public'), {
  extensions: ['html'],
  etag: true,
  maxAge: IS_PROD ? '1d' : 0,
}));
app.use('/uploads', express.static(path.join(__dirname, 'public', 'uploads'), {
  etag: true,
  maxAge: IS_PROD ? '7d' : 0,
}));

// Uploads
const avatarStorage = IS_VERCEL || process.env.BLOB_READ_WRITE_TOKEN
  ? multer.memoryStorage()
  : multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(__dirname, 'public', 'uploads', 'avatars')),
  filename: (req, file, cb) => {
    const ext = (path.extname(file.originalname || '').toLowerCase() || '.jpg').replace(/[^a-z0-9.]/g, '');
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
    cb(null, `${Date.now()}-${randomUUID().slice(0, 8)}${safeExt}`);
  }
  });
const uploadAvatar = multer({
  storage: avatarStorage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'].includes(file.mimetype);
    if (!ok) return cb(new Error('Only JPG, PNG, WEBP, or GIF images are allowed.'));
    cb(null, true);
  }
});

function getBlobStoreIdFromReadWriteToken(token) {
  if (!/^vercel_blob_rw_[^_]+_[A-Za-z0-9_-]+$/i.test(token || '')) return null;
  return token.split('_')[3] || null;
}
function normalizeBlobStoreId(storeId) {
  return String(storeId || '').trim().replace(/^store_/i, '');
}
function getAvatarBlobToken() {
  const token = String(process.env.BLOB_READ_WRITE_TOKEN || '').trim();
  if (!token) return { error: 'BLOB_READ_WRITE_TOKEN is missing.' };
  const tokenStoreId = getBlobStoreIdFromReadWriteToken(token);
  if (!tokenStoreId) return { error: 'BLOB_READ_WRITE_TOKEN has an invalid format.' };
  const configuredStoreId = normalizeBlobStoreId(process.env.BLOB_STORE_ID);
  if (configuredStoreId && normalizeBlobStoreId(tokenStoreId) !== configuredStoreId) {
    return {
      error: 'BLOB_READ_WRITE_TOKEN belongs to a different Blob store than BLOB_STORE_ID.',
      tokenStoreId,
      configuredStoreId,
    };
  }
  return { token, tokenStoreId };
}
function validateImageContent(buffer, declaredMime) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  const png = buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  const jpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const gif = buffer.length >= 6 && ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii'));
  const webp = buffer.length >= 12
    && buffer.subarray(0, 4).toString('ascii') === 'RIFF'
    && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  let detected = null;
  if (png) detected = 'image/png';
  else if (jpeg) detected = 'image/jpeg';
  else if (gif) detected = 'image/gif';
  else if (webp) detected = 'image/webp';
  if (!detected || (declaredMime !== 'image/jpg' && declaredMime !== detected)) return null;
  return detected;
}
function avatarExtensionForMime(mime) {
  if (mime === 'image/jpeg' || mime === 'image/jpg') return '.jpg';
  if (mime === 'image/png') return '.png';
  if (mime === 'image/webp') return '.webp';
  if (mime === 'image/gif') return '.gif';
  return null;
}

// Helpers
async function deleteUploadedAvatar(avatarUrl) {
  if (!avatarUrl) return;
  if (/^https:\/\//i.test(avatarUrl)) {
    if (/\.blob\.vercel-storage\.com$/i.test(new URL(avatarUrl).hostname)) {
      const blobAuth = getAvatarBlobToken();
      if (blobAuth.error) throw new Error(blobAuth.error);
      await del(avatarUrl, { token: blobAuth.token });
    }
    return;
  }
  if (!avatarUrl.startsWith('/uploads/avatars/')) return;
  const oldPath = path.join(__dirname, 'public', avatarUrl.replace(/^\/+/, ''));
  const dir = path.join(__dirname, 'public', 'uploads', 'avatars');
  if (!oldPath.startsWith(dir + path.sep)) return;
  try { fs.unlinkSync(oldPath); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
function isBlobUrl(avatarUrl) {
  if (!/^https:\/\//i.test(avatarUrl || '')) return false;
  return /\.blob\.vercel-storage\.com$/i.test(new URL(avatarUrl).hostname);
}

function safeJsonParseError(err, req, res, next) { // eslint-disable-line
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON body.' });
  }
  next(err);
}
app.use(safeJsonParseError);

async function getProfileByUserId(userId) {
  return db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(userId);
}
async function getProfileByUsername(username) {
  return db.prepare('SELECT * FROM profiles WHERE username = ?').get(normalizeUsername(username));
}
async function getLinksByProfileId(profileId, { includeDisabled = false } = {}) {
  const sql = includeDisabled
    ? 'SELECT * FROM links WHERE profile_id = ? ORDER BY position ASC, created_at ASC'
    : 'SELECT * FROM links WHERE profile_id = ? AND enabled = 1 ORDER BY position ASC, created_at ASC';
  return db.prepare(sql).all(profileId);
}
function serializeProfile(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    bio: row.bio || '',
    avatarUrl: row.avatar_url || '',
    theme: row.theme || 'sage',
    bgColor: row.bg_color || '',
    textColor: row.text_color || '',
    buttonStyle: row.button_style || 'solid',
    buttonShape: row.button_shape || 'rounded',
    published: !!row.published,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
function serializeLink(row) {
  return {
    id: row.id,
    profileId: row.profile_id,
    title: row.title,
    url: row.url,
    icon: row.icon || '',
    position: row.position,
    enabled: !!row.enabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function absoluteUrl(req, urlPath) {
  return new URL(urlPath, getBaseUrl(req)).toString();
}

async function ensureUniqueUsername(desired, excludeUserId = null) {
  let base = normalizeUsername(desired).replace(/[^a-z0-9_-]/g, '').slice(0, 24) || 'user';
  if (base.length < 3) base = (base + 'user').slice(0, 6);
  let candidate = base;
  let n = 1;
  while (true) {
    const row = await db.prepare('SELECT user_id FROM profiles WHERE username = ?').get(candidate);
    if (!row || (excludeUserId && row.user_id === excludeUserId)) return candidate;
    n += 1;
    const suffix = String(n);
    candidate = `${base.slice(0, 30 - suffix.length - 1)}-${suffix}`;
  }
}

function isValidUsernameFormat(username) {
  return /^[a-z0-9](?:[a-z0-9_-]{1,28}[a-z0-9])$/.test(username);
}

function normalizeIdentifier(value) {
  return String(value || '').trim();
}

function looksLikeEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

function hashResetToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

function parseHttpOrigin(value) {
  const raw = String(value || '').trim().replace(/\/+$/, '');
  if (!raw || /\s/.test(raw)) return '';
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    if (u.pathname !== '' && u.pathname !== '/') return '';
    return u.origin;
  } catch {
    return '';
  }
}

function getBaseUrl(req) {
  const configured = parseHttpOrigin(process.env.BASE_URL);
  if (configured && !/localhost|127\.0\.0\.1/i.test(configured)) return configured;
  // Fall back to platform-provided origins (preferred over Host headers to prevent host-header poisoning).
  const prodHost = String(process.env.VERCEL_PROJECT_PRODUCTION_URL || '').trim();
  if (prodHost) {
    const fromProd = parseHttpOrigin(`https://${prodHost.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`);
    if (fromProd) return fromProd;
  }
  const vercelHost = String(process.env.VERCEL_URL || '').trim();
  if (vercelHost) {
    const fromVercel = parseHttpOrigin(`https://${vercelHost.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`);
    if (fromVercel) return fromVercel;
  }
  if (configured) return configured; // local BASE_URL such as http://localhost:3000
  return `${req.protocol}://${req.get('host')}`;
}

function canExposePublicResetLinks() {
  // Without an email provider, returning a reset link to an unauthenticated caller in production
  // would allow anyone who knows an email address to take over that account.
  if (process.env.NODE_ENV !== 'production') return true;
  return process.env.ALLOW_PUBLIC_RESET_LINKS === 'true';
}

async function clearExpiredResetTokens() {
  try {
    await db.prepare('DELETE FROM password_reset_tokens WHERE expires_at <= ? OR used_at IS NOT NULL').run(Date.now());
  } catch (err) {
    console.error('Could not clear expired password reset tokens.', err);
  }
}

async function createPasswordResetToken(userId) {
  const token = randomBytes(32).toString('hex');
  const tokenHash = hashResetToken(token);
  const id = randomUUID();
  const expiresAt = Date.now() + (1000 * 60 * 30);
  await db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ? OR expires_at <= ? OR used_at IS NOT NULL').run(userId, Date.now());
  await db.prepare(`
    INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used_at)
    VALUES (?, ?, ?, ?, NULL)
  `).run(id, userId, tokenHash, expiresAt);
  return { token, expiresAt };
}

async function findValidResetToken(token) {
  const tokenHash = hashResetToken(token);
  return db.prepare(`
    SELECT prt.id, prt.user_id as "userId", prt.expires_at as "expiresAt", u.email
    FROM password_reset_tokens prt
    JOIN users u ON u.id = prt.user_id
    WHERE prt.token_hash = ? AND prt.used_at IS NULL
  `).get(tokenHash);
}

function establishAuthenticatedSession(req, userId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((regenerateError) => {
      if (regenerateError) return reject(regenerateError);
      req.session.userId = userId;
      req.session.save((saveError) => saveError ? reject(saveError) : resolve());
    });
  });
}

// --- Auth API ---
app.post('/api/auth/register', authLimiter, async (req, res) => {
  return registerAccount(req, res);
});

async function registerAccount(req, res) {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
  const { email, password, username, displayName } = parsed.data;

  const existingEmail = await db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existingEmail) return res.status(409).json({ error: 'An account with this email already exists.' });
  const existingUsername = await db.prepare('SELECT id FROM profiles WHERE username = ?').get(username);
  if (existingUsername) return res.status(409).json({ error: 'That username is already taken.' });

  const userId = randomUUID();
  const profileId = randomUUID();
  const passwordHash = bcrypt.hashSync(password, 12);

  try {
    if (db.isPostgres) {
      await db.transaction(async (tx) => {
        await tx.prepare('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)').run(userId, email, passwordHash);
        await tx.prepare('INSERT INTO profiles (id, user_id, username, display_name) VALUES (?, ?, ?, ?)').run(profileId, userId, username, displayName);
      })();
    } else {
      db.transaction(() => {
        db.prepare('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)').run(userId, email, passwordHash);
        db.prepare('INSERT INTO profiles (id, user_id, username, display_name) VALUES (?, ?, ?, ?)').run(profileId, userId, username, displayName);
      })();
    }
  } catch (err) {
    if (err.code === '23505' || String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Email or username is already in use.' });
    }
    console.error(err);
    return res.status(500).json({ error: 'Could not create your account. Please try again.' });
  }

  try {
    await establishAuthenticatedSession(req, userId);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Your account was created, but sign-in could not be started. Please log in.' });
  }
  const user = sanitizeUser(await getCurrentUser(userId));
  return res.status(201).json({ user });
}

app.post('/api/auth/login', authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
  const identifier = normalizeIdentifier(parsed.data.identifier || parsed.data.email).toLowerCase();
  const { password } = parsed.data;

  let row;
  if (looksLikeEmail(identifier)) {
    row = await db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(identifier);
  } else {
    row = await db.prepare(`
      SELECT u.id, u.password_hash
      FROM users u
      JOIN profiles p ON p.user_id = u.id
      WHERE p.username = ?
    `).get(normalizeUsername(identifier));
  }

  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email/username or password.' });
  }
  try {
    await establishAuthenticatedSession(req, row.id);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Could not start your session. Please try again.' });
  }
  const user = sanitizeUser(await getCurrentUser(row.id));
  return res.json({ user });
});

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ error: 'Could not end your session. Please try again.' });
    }
    res.clearCookie('connect.sid');
    res.json({ ok: true });
  });
});

app.post('/api/auth/forgot-password', forgotPasswordLimiter, async (req, res) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
  const { email } = parsed.data;

  const exposeLink = canExposePublicResetLinks();
  const genericResponse = {
    ok: true,
    message: exposeLink
      ? 'If an account matches that email address, a password reset link is available below.'
      : 'If an account matches that email address, a single-use reset link can be generated from Settings → Security while signed in on another device.',
    resetUrl: null,
    expiresAt: null,
    delivery: exposeLink ? 'link' : 'self-service',
  };

  // Production with no email delivery: never reveal or mint reset tokens for unauthenticated callers.
  if (!exposeLink) {
    hashResetToken(randomBytes(32).toString('hex')); // keep CPU work comparable for both branches
    return res.json(genericResponse);
  }

  const user = await db.prepare('SELECT id, email FROM users WHERE email = ?').get(email);
  if (!user) {
    hashResetToken(randomBytes(32).toString('hex'));
    // Identical response shape to the known-email non-token response to avoid enumeration.
    return res.json(genericResponse);
  }

  try {
    await clearExpiredResetTokens();
    const { token, expiresAt } = await createPasswordResetToken(user.id);
    const resetUrl = `${getBaseUrl(req)}/reset-password?token=${encodeURIComponent(token)}`;
    // Local/dev fallback: no paid email service is configured in this project.
    // The link is returned so the flow is fully testable without external services.
    return res.json({
      ...genericResponse,
      resetUrl,
      expiresAt: new Date(expiresAt).toISOString(),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Could not start the password reset flow. Please try again.' });
  }
});

// Authenticated self-service reset link generation (safe without email because the caller is signed in).
app.post('/api/auth/reset-link', accountSecurityLimiter, requireAuth, async (req, res) => {
  try {
    const user = await db.prepare('SELECT id, email FROM users WHERE id = ?').get(req.session.userId);
    if (!user) return res.status(404).json({ error: 'Account not found.' });
    await clearExpiredResetTokens();
    const { token, expiresAt } = await createPasswordResetToken(user.id);
    const resetUrl = `${getBaseUrl(req)}/reset-password?token=${encodeURIComponent(token)}`;
    return res.json({
      ok: true,
      resetUrl,
      expiresAt: new Date(expiresAt).toISOString(),
      delivery: 'self-service',
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Could not generate a reset link. Please try again.' });
  }
});

app.post('/api/auth/reset-password', authLimiter, async (req, res) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
  const { token, password } = parsed.data;

  const record = await findValidResetToken(token);
  if (!record) {
    return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
  }
  if (Number(record.expiresAt) <= Date.now()) {
    await db.prepare('DELETE FROM password_reset_tokens WHERE id = ?').run(record.id);
    return res.status(400).json({ error: 'This reset link has expired. Please request a new one.' });
  }

  const passwordHash = bcrypt.hashSync(password, 12);
  try {
    if (db.isPostgres) {
      await db.transaction(async (tx) => {
        await tx.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, record.userId);
        await tx.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(record.userId);
        await tx.prepare('DELETE FROM sessions WHERE sess LIKE ?').run(`%"userId":"${record.userId}"%`);
      })();
    } else {
      db.transaction(() => {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, record.userId);
        db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(record.userId);
        db.prepare('DELETE FROM sessions WHERE sess LIKE ?').run(`%"userId":"${record.userId}"%`);
      })();
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Could not reset your password. Please try again.' });
  }

  return res.json({ ok: true, message: 'Your password has been reset. You can now log in with your new password.' });
});

app.post('/api/auth/change-password', accountSecurityLimiter, requireAuth, async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error), fields: formatZodFields(parsed.error) });
  const { currentPassword, newPassword } = parsed.data;

  const user = await db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(req.session.userId);
  if (!user || !bcrypt.compareSync(currentPassword, user.password_hash)) {
    return res.status(401).json({ error: 'Your current password is incorrect.', fields: { currentPassword: 'Your current password is incorrect.' } });
  }

  const passwordHash = bcrypt.hashSync(newPassword, 12);
  try {
    if (db.isPostgres) {
      await db.transaction(async (tx) => {
        await tx.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, user.id);
        await tx.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(user.id);
        await tx.prepare('DELETE FROM sessions WHERE sess LIKE ?').run(`%"userId":"${user.id}"%`);
      })();
    } else {
      db.transaction(() => {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, user.id);
        db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(user.id);
        db.prepare('DELETE FROM sessions WHERE sess LIKE ?').run(`%"userId":"${user.id}"%`);
      })();
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Could not change your password. Please try again.' });
  }

  try {
    await establishAuthenticatedSession(req, user.id);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Password changed, but your session could not be refreshed. Please log in again.' });
  }
  return res.json({ ok: true, message: 'Your password has been changed. Other devices have been signed out.' });
});

app.post('/api/auth/change-email', accountSecurityLimiter, requireAuth, async (req, res) => {
  const parsed = changeEmailSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error), fields: formatZodFields(parsed.error) });
  const { email, password } = parsed.data;

  const user = await db.prepare('SELECT id, email, password_hash FROM users WHERE id = ?').get(req.session.userId);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Password is incorrect.', fields: { password: 'Password is incorrect.' } });
  }
  if (user.email.toLowerCase() === email) {
    return res.status(400).json({ error: 'That is already your email address.', fields: { email: 'That is already your email address.' } });
  }
  const taken = await db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
  if (taken && taken.id !== user.id) {
    return res.status(409).json({ error: 'An account with this email already exists.', fields: { email: 'An account with this email already exists.' } });
  }

  try {
    await db.prepare('UPDATE users SET email = ? WHERE id = ?').run(email, user.id);
  } catch (err) {
    if (err.code === '23505' || String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    console.error(err);
    return res.status(500).json({ error: 'Could not update your email. Please try again.' });
  }

  const fresh = sanitizeUser(await getCurrentUser(user.id));
  return res.json({ ok: true, user: fresh, message: 'Your email address has been updated.' });
});

app.post('/api/auth/revoke-sessions', accountSecurityLimiter, requireAuth, async (req, res) => {
  const parsed = revokeSessionsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error), fields: formatZodFields(parsed.error) });
  const { password } = parsed.data;

  const user = await db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(req.session.userId);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Password is incorrect.', fields: { password: 'Password is incorrect.' } });
  }

  try {
    const info = await db.prepare('DELETE FROM sessions WHERE sess LIKE ? AND sid <> ?')
      .run(`%"userId":"${user.id}"%`, req.sessionID);
    const revoked = Number(info.changes || 0);
    return res.json({
      ok: true,
      revoked,
      message: revoked > 0
        ? `Signed out ${revoked} other ${revoked === 1 ? 'session' : 'sessions'}. This device stays signed in.`
        : 'No other active sessions were found for your account.',
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Could not sign out other sessions. Please try again.' });
  }
});

app.get('/api/auth/sessions', requireAuth, async (req, res) => {
  try {
    const rows = await db.prepare('SELECT sid FROM sessions WHERE sess LIKE ? AND expire > ?')
      .all(`%"userId":"${req.session.userId}"%`, Date.now());
    return res.json({ ok: true, activeSessions: Array.isArray(rows) ? rows.length : 0 });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Could not load active sessions.' });
  }
});

app.delete('/api/auth/account', accountSecurityLimiter, requireAuth, async (req, res) => {
  const parsed = deleteAccountSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error), fields: formatZodFields(parsed.error) });
  const { password } = parsed.data;

  const user = await db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(req.session.userId);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Password is incorrect.', fields: { password: 'Password is incorrect.' } });
  }

  const profile = await getProfileByUserId(user.id);
  try {
    if (db.isPostgres) {
      await db.transaction(async (tx) => {
        await deleteAccountRows(tx, user.id, profile?.id);
      })();
    } else {
      db.transaction(() => {
        return deleteAccountRowsSync(user.id, profile?.id);
      })();
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Could not delete your account. Please try again.' });
  }

  if (profile?.avatar_url) {
    try { await deleteUploadedAvatar(profile.avatar_url); } catch (err) { console.error('Account deleted but avatar cleanup failed.', err); }
  }

  return new Promise((resolve) => {
    req.session.destroy((err) => {
      if (err) console.error(err);
      res.clearCookie('connect.sid');
      res.json({ ok: true });
      resolve();
    });
  });
});

async function deleteAccountRows(tx, userId, profileId) {
  await tx.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(userId);
  if (profileId) await tx.prepare('DELETE FROM links WHERE profile_id = ?').run(profileId);
  await tx.prepare('DELETE FROM profiles WHERE user_id = ?').run(userId);
  await tx.prepare('DELETE FROM sessions WHERE sess LIKE ?').run(`%"userId":"${userId}"%`);
  await tx.prepare('DELETE FROM users WHERE id = ?').run(userId);
}

function deleteAccountRowsSync(userId, profileId) {
  db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(userId);
  if (profileId) db.prepare('DELETE FROM links WHERE profile_id = ?').run(profileId);
  db.prepare('DELETE FROM profiles WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM sessions WHERE sess LIKE ?').run(`%"userId":"${userId}"%`);
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
}

app.get('/api/auth/me', async (req, res) => {
  if (!req.session.userId) return res.json({ user: null });
  const user = sanitizeUser(await getCurrentUser(req.session.userId));
  if (!user) {
    req.session.destroy(() => {});
    return res.json({ user: null });
  }
  return res.json({ user });
});

// --- Profile API ---
app.get('/api/profile', requireAuth, async (req, res) => {
  const profile = await getProfileByUserId(req.session.userId);
  if (!profile) return res.status(404).json({ error: 'Profile not found.' });
  const links = await getLinksByProfileId(profile.id, { includeDisabled: true });
  res.json({ profile: serializeProfile(profile), links: links.map(serializeLink) });
});

app.put('/api/profile', requireAuth, async (req, res) => {
  const existing = await getProfileByUserId(req.session.userId);
  if (!existing) return res.status(404).json({ error: 'Profile not found.' });

  // Merge omitted fields with stored values so partial updates never clobber
  // profile fields or saved appearance settings.
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const candidate = {
    displayName: body.displayName !== undefined ? body.displayName : existing.display_name,
    username: body.username !== undefined ? body.username : existing.username,
    bio: body.bio !== undefined ? body.bio : (existing.bio || ''),
    theme: body.theme !== undefined ? body.theme : (existing.theme || 'sage'),
    bgColor: body.bgColor !== undefined ? body.bgColor : (existing.bg_color || ''),
    textColor: body.textColor !== undefined ? body.textColor : (existing.text_color || ''),
    buttonStyle: body.buttonStyle !== undefined ? body.buttonStyle : (existing.button_style || 'solid'),
    buttonShape: body.buttonShape !== undefined ? body.buttonShape : (existing.button_shape || 'rounded'),
    published: typeof body.published === 'boolean' ? body.published : undefined,
  };

  const parsed = profileSchema.safeParse(candidate);
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error), fields: formatZodFields(parsed.error) });
  const { displayName, username, bio, theme, bgColor, textColor, buttonStyle, buttonShape } = parsed.data;

  const conflict = await db.prepare('SELECT user_id FROM profiles WHERE username = ?').get(username);
  if (conflict && conflict.user_id !== req.session.userId) {
    return res.status(409).json({ error: 'That username is already taken.', fields: { username: 'That username is already taken.' } });
  }

  const nextPublished = typeof parsed.data.published === 'boolean'
    ? (parsed.data.published ? 1 : 0)
    : (existing.published ? 1 : 0);

  try {
    await db.prepare(`
      UPDATE profiles
      SET display_name = ?, username = ?, bio = ?, theme = ?, bg_color = ?, text_color = ?, button_style = ?, button_shape = ?, published = ?, updated_at = datetime('now')
      WHERE user_id = ?
    `).run(displayName, username, bio || '', theme, bgColor || '', textColor || '', buttonStyle || 'solid', buttonShape || 'rounded', nextPublished, req.session.userId);
  } catch (err) {
    if (err.code === '23505' || String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'That username is already taken.' });
    }
    console.error(err);
    return res.status(500).json({ error: 'Could not save your profile. Please try again.' });
  }

  const profile = await getProfileByUserId(req.session.userId);
  res.json({ profile: serializeProfile(profile) });
});

function receiveAvatar(req, res) {
  return new Promise((resolve, reject) => {
    uploadAvatar.single('avatar')(req, res, (err) => err ? reject(err) : resolve());
  });
}

app.post('/api/profile/avatar', requireAuth, async (req, res) => {
  try {
    await receiveAvatar(req, res);
  } catch (err) {
    const message = err.code === 'LIMIT_FILE_SIZE'
      ? 'Image must be 2 MB or smaller.'
      : (err.message || 'Upload failed.');
    return res.status(400).json({ error: message });
  }
  if (!req.file) return res.status(400).json({ error: 'No image file was provided.' });
  const profile = await getProfileByUserId(req.session.userId);
  if (!profile) return res.status(404).json({ error: 'Profile not found.' });
  const blobAuth = req.file.buffer ? getAvatarBlobToken() : null;
  if (blobAuth?.error) {
    return res.status(503).json({
      error: blobAuth.error === 'BLOB_READ_WRITE_TOKEN is missing.'
        ? 'Avatar storage is not configured. Set BLOB_READ_WRITE_TOKEN in Vercel Production.'
        : `Avatar storage configuration is invalid. ${blobAuth.error}`,
    });
  }

  let avatarUrl;
  try {
    if (req.file.buffer) {
      const detectedMime = validateImageContent(req.file.buffer, req.file.mimetype);
      if (!detectedMime) {
        return res.status(400).json({ error: 'The selected file is not a valid JPG, PNG, WEBP, or GIF image.' });
      }
      const ext = avatarExtensionForMime(detectedMime);
      const uploaded = await put(`avatars/${randomUUID()}${ext}`, req.file.buffer, {
        access: 'public',
        addRandomSuffix: true,
        contentType: detectedMime,
        token: blobAuth.token,
      });
      avatarUrl = uploaded.url;
    } else {
      const fileBuffer = fs.readFileSync(req.file.path);
      const detectedMime = validateImageContent(fileBuffer, req.file.mimetype);
      if (!detectedMime) {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: 'The selected file is not a valid JPG, PNG, WEBP, or GIF image.' });
      }
      avatarUrl = `/uploads/avatars/${req.file.filename}`;
    }
    await db.prepare("UPDATE profiles SET avatar_url = ?, updated_at = datetime('now') WHERE user_id = ?")
      .run(avatarUrl, req.session.userId);
  } catch (err) {
    if (avatarUrl && /^https:\/\//i.test(avatarUrl)) {
      try {
        const blobAuth = getAvatarBlobToken();
        if (!blobAuth.error) await del(avatarUrl, { token: blobAuth.token });
      } catch (cleanupError) { console.error('Could not clean up an incomplete avatar upload.', cleanupError); }
    } else if (req.file.path) {
      try { fs.unlinkSync(req.file.path); } catch (cleanupError) { if (cleanupError.code !== 'ENOENT') console.error(cleanupError); }
    }
    console.error('Avatar storage upload failed:', err && err.message ? err.message : err);
    const detail = String(err && err.message ? err.message : 'Storage upload failed')
      .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
      .replace(/vercel_blob_rw_[A-Za-z0-9]+/g, '[redacted]')
      .replace(/token=[^\s&]+/gi, 'token=[redacted]')
      .slice(0, 180);
    const accessDenied = /access denied|invalid token|authentication/i.test(detail);
    return res.status(502).json({
      error: accessDenied
        ? 'Avatar storage rejected the configured credentials. Rotate BLOB_READ_WRITE_TOKEN in Vercel Production and configure a fresh token for the linktree-avatars store.'
        : `Avatar storage could not save the image (${detail}).`,
    });
  }

  try {
    await deleteUploadedAvatar(profile.avatar_url);
  } catch (err) {
    console.error('Avatar was replaced, but the previous file could not be removed.', err);
  }
  return res.json({ profile: serializeProfile(await getProfileByUserId(req.session.userId)) });
});

app.delete('/api/profile/avatar', requireAuth, async (req, res) => {
  const profile = await getProfileByUserId(req.session.userId);
  if (!profile) return res.status(404).json({ error: 'Profile not found.' });
  if (isBlobUrl(profile.avatar_url) && getAvatarBlobToken().error) {
    return res.status(503).json({ error: 'Avatar storage is not configured with a valid BLOB_READ_WRITE_TOKEN.' });
  }
  await db.prepare("UPDATE profiles SET avatar_url = '', updated_at = datetime('now') WHERE user_id = ?").run(req.session.userId);
  try {
    await deleteUploadedAvatar(profile.avatar_url);
  } catch (err) {
    console.error('Avatar was removed from the profile, but its file could not be deleted.', err);
  }
  res.json({ profile: serializeProfile(await getProfileByUserId(req.session.userId)) });
});

app.get('/api/profile/check-username', async (req, res) => {
  const username = normalizeUsername(req.query.username);
  if (!username || username.length < 3) return res.json({ available: false, reason: 'Too short' });
  if (!/^[a-z0-9](?:[a-z0-9_-]{1,28}[a-z0-9])$/.test(username)) return res.json({ available: false, reason: 'Invalid format' });
  const { RESERVED_USERNAMES } = require('./src/validation');
  if (RESERVED_USERNAMES.has(username)) return res.json({ available: false, reason: 'Reserved' });
  const conflict = await db.prepare('SELECT user_id FROM profiles WHERE username = ?').get(username);
  const available = !conflict || (!!req.session.userId && conflict.user_id === req.session.userId);
  res.json({ available: Boolean(available), ...(available ? {} : { reason: 'Taken' }) });
});

// --- Links API ---
app.get('/api/links', requireAuth, async (req, res) => {
  const profile = await getProfileByUserId(req.session.userId);
  if (!profile) return res.status(404).json({ error: 'Profile not found.' });
  const links = await getLinksByProfileId(profile.id, { includeDisabled: true });
  res.json({ links: links.map(serializeLink) });
});

app.post('/api/links', requireAuth, async (req, res) => {
  const parsed = linkSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
  const profile = await getProfileByUserId(req.session.userId);
  if (!profile) return res.status(404).json({ error: 'Profile not found.' });
  const { title, url, icon, enabled } = parsed.data;
  const maxPosRow = await db.prepare('SELECT MAX(position) AS max_pos FROM links WHERE profile_id = ?').get(profile.id);
  const position = (maxPosRow?.max_pos ?? maxPosRow?.maxPos ?? -1) + 1;
  const id = randomUUID();
  await db.prepare(`
    INSERT INTO links (id, profile_id, title, url, icon, position, enabled)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, profile.id, title, url, icon || '', position, enabled === false ? 0 : 1);
  const link = await db.prepare('SELECT * FROM links WHERE id = ?').get(id);
  res.status(201).json({ link: serializeLink(link) });
});

app.put('/api/links/reorder', requireAuth, async (req, res) => {
  const parsed = reorderSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
  const profile = await getProfileByUserId(req.session.userId);
  if (!profile) return res.status(404).json({ error: 'Profile not found.' });
  const { orderedIds } = parsed.data;
  const existing = await getLinksByProfileId(profile.id, { includeDisabled: true });
  const existingIds = new Set(existing.map(l => l.id));
  if (orderedIds.length !== existing.length || !orderedIds.every(id => existingIds.has(id))) {
    return res.status(400).json({ error: 'Reorder payload must include every link exactly once.' });
  }
  if (db.isPostgres) {
    await db.transaction(async (tx) => {
      const stmt = tx.prepare("UPDATE links SET position = ?, updated_at = datetime('now') WHERE id = ? AND profile_id = ?");
      for (let idx = 0; idx < orderedIds.length; idx += 1) await stmt.run(idx, orderedIds[idx], profile.id);
    })();
  } else {
    db.transaction(() => {
      const stmt = db.prepare("UPDATE links SET position = ?, updated_at = datetime('now') WHERE id = ? AND profile_id = ?");
      orderedIds.forEach((id, idx) => stmt.run(idx, id, profile.id));
    })();
  }
  const links = await getLinksByProfileId(profile.id, { includeDisabled: true });
  res.json({ links: links.map(serializeLink) });
});

app.put('/api/links/:id', requireAuth, async (req, res) => {
  const parsed = linkUpdateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) });
  const profile = await getProfileByUserId(req.session.userId);
  if (!profile) return res.status(404).json({ error: 'Profile not found.' });
  const link = await db.prepare('SELECT * FROM links WHERE id = ? AND profile_id = ?').get(req.params.id, profile.id);
  if (!link) return res.status(404).json({ error: 'Link not found.' });

  const next = {
    title: parsed.data.title ?? link.title,
    url: parsed.data.url ?? link.url,
    icon: parsed.data.icon ?? link.icon,
    enabled: typeof parsed.data.enabled === 'boolean' ? (parsed.data.enabled ? 1 : 0) : link.enabled,
  };
  // Revalidate merged result (important for partial updates)
  const mergedCheck = linkSchema.safeParse({ title: next.title, url: next.url, icon: next.icon, enabled: !!next.enabled });
  if (!mergedCheck.success) return res.status(400).json({ error: formatZodError(mergedCheck.error) });

  await db.prepare(`
    UPDATE links SET title = ?, url = ?, icon = ?, enabled = ?, updated_at = datetime('now')
    WHERE id = ? AND profile_id = ?
  `).run(mergedCheck.data.title, mergedCheck.data.url, mergedCheck.data.icon || '', mergedCheck.data.enabled ? 1 : 0, link.id, profile.id);
  const updated = await db.prepare('SELECT * FROM links WHERE id = ?').get(link.id);
  res.json({ link: serializeLink(updated) });
});

app.delete('/api/links/:id', requireAuth, async (req, res) => {
  const profile = await getProfileByUserId(req.session.userId);
  if (!profile) return res.status(404).json({ error: 'Profile not found.' });
  const info = await db.prepare('DELETE FROM links WHERE id = ? AND profile_id = ?').run(req.params.id, profile.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Link not found.' });
  // compact positions
  const remaining = await getLinksByProfileId(profile.id, { includeDisabled: true });
  if (db.isPostgres) {
    await db.transaction(async (tx) => {
      const stmt = tx.prepare('UPDATE links SET position = ? WHERE id = ?');
      for (let i = 0; i < remaining.length; i += 1) await stmt.run(i, remaining[i].id);
    })();
  } else {
    db.transaction(() => {
      const stmt = db.prepare('UPDATE links SET position = ? WHERE id = ?');
      remaining.forEach((link, index) => stmt.run(index, link.id));
    })();
  }
  res.json({ ok: true });
});

// --- Public profile data (for client-side hydration if needed) ---
app.get('/api/public/:username', async (req, res) => {
  const profile = await getProfileByUsername(req.params.username);
  if (!profile || !profile.published) return res.status(404).json({ error: 'Profile not found.' });
  const links = await getLinksByProfileId(profile.id, { includeDisabled: false });
  res.json({
    profile: {
      username: profile.username,
      displayName: profile.display_name,
      bio: profile.bio || '',
      avatarUrl: profile.avatar_url || '',
      theme: profile.theme || 'sage',
      bgColor: profile.bg_color || '',
      textColor: profile.text_color || '',
      buttonStyle: profile.button_style || 'solid',
      buttonShape: profile.button_shape || 'rounded',
    },
    links: links.map(l => ({ id: l.id, title: l.title, url: l.url, icon: l.icon || '' }))
  });
});

// --- Page routes ---
function sendPublicFile(res, file) {
  const filePath = path.join(__dirname, 'public', file);
  return res.sendFile(filePath);
}

app.get('/', (req, res) => {
  return sendPublicFile(res, 'index.html');
});
app.get('/login', (req, res) => {
  if (req.session.userId) return res.redirect('/dashboard');
  return sendPublicFile(res, 'login.html');
});
app.get('/register', (req, res) => {
  if (req.session.userId) return res.redirect('/dashboard');
  return sendPublicFile(res, 'register.html');
});
app.get('/forgot-password', (req, res) => {
  if (req.session.userId) return res.redirect('/dashboard');
  return sendPublicFile(res, 'forgot-password.html');
});
app.get('/reset-password', (req, res) => {
  if (req.session.userId) return res.redirect('/dashboard');
  return sendPublicFile(res, 'reset-password.html');
});
function sendDashboardShell(req, res) {
  if (!req.session.userId) {
    const next = encodeURIComponent(req.originalUrl || '/dashboard');
    return res.redirect(`/login?next=${next}`);
  }
  res.set('Cache-Control', 'no-store');
  return sendPublicFile(res, 'dashboard.html');
}
app.get('/dashboard', sendDashboardShell);
app.get(/^\/dashboard(?:\/.*)?$/, sendDashboardShell);

app.use(express.static(path.join(__dirname, 'public'), {
  etag: true,
  maxAge: IS_PROD ? '1d' : 0,
}));

// --- Public profile page (server-rendered for SEO/share metadata) ---
function renderPublicProfilePage(req, res, profile, links) {
  const appearance = buildAppearance({
    theme: profile.theme,
    bgColor: profile.bg_color,
    textColor: profile.text_color,
    buttonStyle: profile.button_style,
    buttonShape: profile.button_shape,
  });
  const theme = appearance.theme;
  const buttonStyle = appearance.buttonStyle;
  const buttonShape = appearance.buttonShape;
  const displayName = esc(profile.display_name || profile.username);
  const username = esc(profile.username);
  const bio = esc(profile.bio || '');
  const avatarUrl = profile.avatar_url ? esc(profile.avatar_url) : '';
  const pageTitle = `${profile.display_name || profile.username} (@${profile.username}) | Linkloom`;
  const description = profile.bio ? esc(profile.bio.slice(0, 160)) : `See ${esc(profile.display_name || profile.username)}'s links on Linkloom.`;
  const canonical = absoluteUrl(req, `/@${encodeURIComponent(profile.username)}`);
  const avatarAbsolute = avatarUrl ? absoluteUrl(req, avatarUrl) : absoluteUrl(req, '/assets/images/avatar-placeholder.svg');
  const initials = esc((profile.display_name || profile.username).trim().slice(0, 1).toUpperCase() || 'L');
  const htmlStyleAttr = appearance.cssText ? ` style="${esc(appearance.cssText)}"` : '';

  const linksHtml = links.length
    ? links.map((l, i) => {
        const icon = iconSvg(l.icon);
        return `
          <a class="p-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer nofollow ugc" style="--delay:${Math.min(i * 45, 360)}ms">
            <span class="p-link-icon" aria-hidden="true">${icon}</span>
            <span class="p-link-title">${esc(l.title)}</span>
            <span class="p-link-arrow" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>
            </span>
          </a>`;
      }).join('\n')
    : `<div class="p-empty"><p>No links to show yet.</p></div>`;

  const avatarHtml = avatarUrl
    ? `<img class="p-avatar" src="${avatarUrl}" alt="${displayName}'s profile photo" width="112" height="112" />`
    : `<div class="p-avatar p-avatar-fallback" aria-hidden="true"><span>${initials}</span></div>`;

  const html = `<!doctype html>
<html lang="en" data-theme="${theme}" data-page="public-profile" data-btn-style="${buttonStyle}" data-btn-shape="${buttonShape}"${htmlStyleAttr}>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(pageTitle)}</title>
  <meta name="description" content="${description}" />
  <meta name="robots" content="index,follow" />
  <link rel="canonical" href="${esc(canonical)}" />
  <meta property="og:type" content="profile" />
  <meta property="og:title" content="${esc(pageTitle)}" />
  <meta property="og:description" content="${description}" />
  <meta property="og:url" content="${esc(canonical)}" />
  <meta property="og:image" content="${esc(avatarAbsolute)}" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="${esc(pageTitle)}" />
  <meta name="twitter:description" content="${description}" />
  <meta name="twitter:image" content="${esc(avatarAbsolute)}" />
  <meta name="theme-color" content="${esc(appearance.themeColor)}" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700&family=Instrument+Serif:ital@0;1&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/css/base.css" />
  <link rel="stylesheet" href="/css/profile.css" />
</head>
<body class="profile-body">
  <div class="profile-page">
    <div class="profile-ambient" aria-hidden="true">
      <span class="ambient-orb ambient-orb-a"></span>
      <span class="ambient-orb ambient-orb-b"></span>
    </div>
    <main class="profile-shell">
      <header class="profile-header">
        ${avatarHtml}
        <p class="p-overline">LINKLOOM</p>
        <h1 class="p-name">${displayName}</h1>
        <p class="p-username">@${username}</p>
        ${bio ? `<p class="p-bio">${bio}</p>` : ''}
      </header>
      <nav class="p-links" aria-label="${displayName}'s links">
        ${linksHtml}
      </nav>
      <footer class="p-footer">
        <a class="p-footer-brand" href="/">
          <span class="p-footer-mark" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="7" cy="7" r="2.2" fill="currentColor"/><circle cx="17" cy="7" r="2.2" fill="currentColor" opacity=".7"/><circle cx="12" cy="17" r="2.2" fill="currentColor" opacity=".85"/><path d="M8.8 8.5l2 5M15.2 8.5l-2 5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
          </span>
          <span>Made with <strong>Linkloom</strong></span>
        </a>
        <p class="p-footer-note">Create your own page in minutes.</p>
      </footer>
    </main>
  </div>
  <script src="/js/profile.js" defer></script>
</body>
</html>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  return res.send(html);
}

function iconSvg(name) {
  const icons = {
    website: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18Z"/></svg>',
    instagram: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none"/></svg>',
    x: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>',
    youtube: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M23.5 6.2a3 3 0 0 0-2.11-2.13C19.55 3.57 12 3.57 12 3.57s-7.55 0-9.39.5A3 3 0 0 0 .5 6.2 31.2 31.2 0 0 0 0 12a31.2 31.2 0 0 0 .61 5.8 3 3 0 0 0 2.11 2.13c1.84.5 9.39.5 9.39.5s7.55 0 9.39-.5a3 3 0 0 0 2.11-2.13A31.2 31.2 0 0 0 24 12a31.2 31.2 0 0 0-.5-5.8ZM9.55 15.57V8.43L15.82 12l-6.27 3.57Z"/></svg>',
    github: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .5a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58v-2.03c-3.34.73-4.04-1.61-4.04-1.61-.55-1.38-1.33-1.75-1.33-1.75-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5 1 .11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.31-.54-1.54.12-3.21 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6.02 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.67.25 2.9.12 3.21.77.84 1.23 1.91 1.23 3.22 0 4.61-2.8 5.62-5.48 5.92.43.37.82 1.1.82 2.22v3.29c0 .32.21.69.83.58A12 12 0 0 0 12 .5Z"/></svg>',
    linkedin: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M20.45 20.45h-3.55v-5.57c0-1.33-.02-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05c.47-.9 1.64-1.85 3.37-1.85 3.61 0 4.27 2.37 4.27 5.45v6.29ZM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12ZM3.56 20.45h3.56V9H3.56v11.45Z"/></svg>',
    tiktok: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M19 7.5a4.5 4.5 0 0 1-2.7-2.2 4.4 4.4 0 0 1-.5-1.8h-2.8v11.2a2.5 2.5 0 1 1-2.5-2.5c.3 0 .5 0 .8.1V9.5a5.4 5.4 0 0 0-.8-.1 5.3 5.3 0 1 0 5.3 5.3V9.1a7.2 7.2 0 0 0 4.2 1.4V7.7c-.3 0-.7-.1-1-.2Z"/></svg>',
    email: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16v12H4z"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
    spotify: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm5.5 17.3a.75.75 0 0 1-1.03.25c-2.82-1.72-6.37-2.11-10.55-1.16a.75.75 0 1 1-.33-1.46c4.57-1.04 8.5-.59 11.66 1.34.35.22.47.68.25 1.03Zm1.47-3.27a.94.94 0 0 1-1.3.31c-3.23-1.98-8.15-2.56-11.97-1.4a.94.94 0 0 1-.55-1.8c4.36-1.32 9.78-.68 13.5 1.6.44.27.58.84.32 1.29Zm.13-3.4C15.23 8.33 8.84 8.12 5.1 9.25a1.13 1.13 0 1 1-.66-2.16c4.29-1.3 11.43-1.05 15.94 1.63a1.12 1.12 0 0 1-1.16 1.92Z"/></svg>',
    whatsapp: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2a9.9 9.9 0 0 0-8.5 15.03L2.3 21.7l4.78-1.22A9.9 9.9 0 1 0 12.04 2Zm0 18.1c-1.5 0-2.97-.4-4.25-1.17l-.3-.18-2.84.73.76-2.77-.2-.32a8.2 8.2 0 1 1 6.83 3.71Zm4.5-6.15c-.25-.12-1.46-.72-1.69-.8-.23-.09-.4-.13-.56.12-.17.25-.65.8-.8.97-.14.16-.29.18-.54.06-.25-.13-1.04-.38-1.98-1.22-.73-.66-1.23-1.47-1.37-1.72-.15-.25-.02-.38.1-.5.12-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.16.04-.31-.02-.43-.06-.12-.56-1.35-.77-1.85-.2-.48-.41-.41-.56-.42h-.48c-.16 0-.43.06-.66.31-.22.25-.86.84-.86 2.05s.88 2.37 1 2.53c.13.17 1.73 2.64 4.2 3.7.59.26 1.04.41 1.4.52.59.19 1.12.16 1.54.1.47-.07 1.46-.6 1.66-1.17.2-.58.2-1.07.14-1.17-.06-.1-.22-.16-.47-.28Z"/></svg>',
  };
  const generic = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
  return icons[name] || generic;
}

function renderNotFoundPage(req, res) {
  res.status(404);
  res.setHeader('Cache-Control', 'no-cache');
  return res.send(`<!doctype html>
<html lang="en" data-theme="sage" data-page="public-profile" data-btn-style="solid" data-btn-shape="rounded">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Page not found | Linkloom</title>
  <meta name="robots" content="noindex" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/css/base.css" />
  <link rel="stylesheet" href="/css/profile.css" />
</head>
<body class="profile-body">
  <div class="profile-page">
    <main class="profile-shell not-found-shell">
      <p class="p-overline">404</p>
      <h1 class="p-name">This page doesn't exist.</h1>
      <p class="p-bio" style="margin:12px auto 0;">The link may be mistyped, or the page may have been unpublished.</p>
      <div style="margin-top:28px;">
        <a class="btn btn-primary" href="/">Go to Linkloom</a>
      </div>
    </main>
  </div>
</body>
</html>`);
}

// Public profile catch-all (must be after other routes)
async function handlePublicProfileRequest(req, res, next, rawUsername) {
  // avoid catching files with extensions
  if (req.path.includes('.')) return next();
  const username = normalizeUsername(rawUsername);
  if (!/^[a-z0-9](?:[a-z0-9_-]{1,28}[a-z0-9])$/.test(username)) return renderNotFoundPage(req, res);
  const profile = await getProfileByUsername(username);
  if (!profile || !profile.published) return renderNotFoundPage(req, res);
  const links = await getLinksByProfileId(profile.id, { includeDisabled: false });
  return renderPublicProfilePage(req, res, profile, links);
}

// Public profile routes (must be after other routes)
app.get('/@:username', async (req, res, next) => {
  return handlePublicProfileRequest(req, res, next, req.params.username);
});

app.get('/u/:username', async (req, res, next) => {
  return handlePublicProfileRequest(req, res, next, req.params.username);
});

app.get('/:username', async (req, res, next) => {
  return handlePublicProfileRequest(req, res, next, req.params.username);
});

// 404 for everything else
app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found.' });
  return renderNotFoundPage(req, res);
});

// Error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  if (req.path.startsWith('/api/')) {
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
  return res.status(500).send('Something went wrong.');
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Linkloom running at ${BASE_URL}`);
  });
}

module.exports = app;
