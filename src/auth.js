const db = require('./db');

function requireAuth(req, res, next) {
  if (req.session && req.session.userId) return next();
  return res.status(401).json({ error: 'Authentication required.' });
}

async function getCurrentUser(userId) {
  return db.prepare(`
    SELECT u.id, u.email, u.created_at as "createdAt",
           p.id as "profileId", p.username, p.display_name as "displayName", p.bio,
           p.avatar_url as "avatarUrl", p.theme, p.bg_color as "bgColor", p.text_color as "textColor",
           p.button_style as "buttonStyle", p.button_shape as "buttonShape", p.published
    FROM users u
    LEFT JOIN profiles p ON p.user_id = u.id
    WHERE u.id = ?
  `).get(userId);
}

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    createdAt: row.createdAt,
    profile: row.profileId ? {
      id: row.profileId,
      username: row.username,
      displayName: row.displayName,
      bio: row.bio || '',
      avatarUrl: row.avatarUrl || '',
      theme: row.theme || 'sage',
      bgColor: row.bgColor || '',
      textColor: row.textColor || '',
      buttonStyle: row.buttonStyle || 'solid',
      buttonShape: row.buttonShape || 'rounded',
      published: !!row.published,
    } : null,
  };
}

module.exports = { requireAuth, getCurrentUser, sanitizeUser };
