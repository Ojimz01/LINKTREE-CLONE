const { z } = require('zod');

const USERNAME_RE = /^[a-z0-9](?:[a-z0-9_-]{1,28}[a-z0-9])$/;
const RESERVED_USERNAMES = new Set([
  'admin', 'api', 'app', 'auth', 'dashboard', 'login', 'logout', 'register',
  'settings', 'profile', 'profiles', 'links', 'public', 'uploads', 'assets',
  'help', 'support', 'about', 'terms', 'privacy', 'static', 'favicon', 'root',
  'forgot-password', 'reset-password', 'u'
]);

function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase();
}

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128, 'Password is too long.'),
  confirmPassword: z.string().min(1, 'Please confirm your password.'),
  username: z.string().trim().min(3, 'Username must be at least 3 characters.').max(30, 'Username must be 30 characters or fewer.')
    .transform(normalizeUsername)
    .refine(v => USERNAME_RE.test(v), 'Username can use lowercase letters, numbers, hyphens, and underscores, and must start and end with a letter or number.')
    .refine(v => !RESERVED_USERNAMES.has(v), 'That username is reserved. Please choose another.'),
  displayName: z.string().trim().min(1, 'Display name is required.').max(60, 'Display name is too long.'),
}).superRefine((value, ctx) => {
  if (value.password !== value.confirmPassword) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['confirmPassword'], message: 'Passwords do not match.' });
  }
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Email or username is required.').max(254, 'Identifier is too long.').optional(),
  email: z.string().trim().min(1, 'Email or username is required.').max(254, 'Identifier is too long.').optional(),
  password: z.string().min(1, 'Password is required.'),
}).superRefine((value, ctx) => {
  if (!String(value.identifier || value.email || '').trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['identifier'], message: 'Email or username is required.' });
  }
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(20, 'Reset link is invalid or has expired.').max(512, 'Reset link is invalid or has expired.'),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128, 'Password is too long.'),
  confirmPassword: z.string().min(1, 'Please confirm your password.'),
}).superRefine((value, ctx) => {
  if (value.password !== value.confirmPassword) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['confirmPassword'], message: 'Passwords do not match.' });
  }
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128, 'Password is too long.'),
  confirmNewPassword: z.string().min(1, 'Please confirm your new password.'),
}).superRefine((value, ctx) => {
  if (value.newPassword !== value.confirmNewPassword) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['confirmNewPassword'], message: 'Passwords do not match.' });
  }
  if (value.currentPassword === value.newPassword) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['newPassword'], message: 'New password must be different from your current password.' });
  }
});

const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Password is required.'),
  confirmation: z.string().trim().min(1, 'Please type DELETE to confirm.'),
}).superRefine((value, ctx) => {
  if (value.confirmation !== 'DELETE') {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['confirmation'], message: 'Type DELETE exactly to confirm account deletion.' });
  }
});

const changeEmailSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const revokeSessionsSchema = z.object({
  password: z.string().min(1, 'Password is required.'),
});

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const hexColor = z.string().trim().refine(v => v === '' || HEX_COLOR_RE.test(v), 'Use a valid hex color (for example #5f7a6a).');

const profileSchema = z.object({
  displayName: z.string().trim().min(1, 'Display name is required.').max(60, 'Display name is too long.'),
  username: z.string().trim().min(3, 'Username must be at least 3 characters.').max(30, 'Username must be 30 characters or fewer.')
    .transform(normalizeUsername)
    .refine(v => USERNAME_RE.test(v), 'Username can use lowercase letters, numbers, hyphens, and underscores, and must start and end with a letter or number.')
    .refine(v => !RESERVED_USERNAMES.has(v), 'That username is reserved. Please choose another.'),
  bio: z.string().trim().max(160, 'Bio must be 160 characters or fewer.').optional().default(''),
  theme: z.enum(['sage', 'slate', 'dusk', 'sand', 'ocean', 'forest', 'midnight']).optional().default('sage'),
  bgColor: hexColor.optional().default(''),
  textColor: hexColor.optional().default(''),
  buttonStyle: z.enum(['solid', 'outline', 'soft']).optional().default('solid'),
  buttonShape: z.enum(['rounded', 'pill', 'square']).optional().default('rounded'),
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

function formatZodFields(err) {
  const fields = {};
  for (const issue of err.issues || []) {
    const key = issue.path?.[0];
    if (key && !fields[key]) fields[key] = issue.message;
  }
  return fields;
}

module.exports = {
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
  isSafeHttpUrl,
  formatZodError,
  formatZodFields,
  RESERVED_USERNAMES,
};
