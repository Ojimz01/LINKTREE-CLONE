const { z } = require('zod');

const USERNAME_RE = /^[a-z0-9](?:[a-z0-9_-]{1,28}[a-z0-9])$/;
const RESERVED_USERNAMES = new Set([
  'admin', 'api', 'app', 'auth', 'dashboard', 'login', 'logout', 'register',
  'settings', 'profile', 'profiles', 'links', 'public', 'uploads', 'assets',
  'help', 'support', 'about', 'terms', 'privacy', 'static', 'favicon', 'root'
]);

function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase();
}

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128, 'Password is too long.'),
  username: z.string().trim().min(3, 'Username must be at least 3 characters.').max(30, 'Username must be 30 characters or fewer.')
    .transform(normalizeUsername)
    .refine(v => USERNAME_RE.test(v), 'Username can use lowercase letters, numbers, hyphens, and underscores, and must start and end with a letter or number.')
    .refine(v => !RESERVED_USERNAMES.has(v), 'That username is reserved. Please choose another.'),
  displayName: z.string().trim().min(1, 'Display name is required.').max(60, 'Display name is too long.'),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const profileSchema = z.object({
  displayName: z.string().trim().min(1, 'Display name is required.').max(60, 'Display name is too long.'),
  username: z.string().trim().min(3, 'Username must be at least 3 characters.').max(30, 'Username must be 30 characters or fewer.')
    .transform(normalizeUsername)
    .refine(v => USERNAME_RE.test(v), 'Username can use lowercase letters, numbers, hyphens, and underscores, and must start and end with a letter or number.')
    .refine(v => !RESERVED_USERNAMES.has(v), 'That username is reserved. Please choose another.'),
  bio: z.string().trim().max(160, 'Bio must be 160 characters or fewer.').optional().default(''),
  theme: z.enum(['sage', 'slate', 'dusk', 'sand', 'ocean', 'forest', 'midnight']).optional().default('sage'),
  published: z.boolean().optional(),
});

function isSafeHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

const linkSchema = z.object({
  title: z.string().trim().min(1, 'Link title is required.').max(80, 'Title is too long.'),
  url: z.string().trim().url('Enter a valid URL.').refine(isSafeHttpUrl, 'Only http and https links are allowed.'),
  icon: z.string().trim().max(40, 'Icon name is too long.').optional().default(''),
  enabled: z.boolean().optional().default(true),
});

const linkUpdateSchema = linkSchema.partial().refine(obj => Object.keys(obj).length > 0, {
  message: 'Provide at least one field to update.',
});

const reorderSchema = z.object({
  orderedIds: z.array(z.string().min(1)).min(1),
});

function formatZodError(err) {
  const first = err.issues?.[0];
  return first?.message || 'Invalid input.';
}

module.exports = {
  registerSchema,
  loginSchema,
  profileSchema,
  linkSchema,
  linkUpdateSchema,
  reorderSchema,
  normalizeUsername,
  isSafeHttpUrl,
  formatZodError,
  RESERVED_USERNAMES,
};
