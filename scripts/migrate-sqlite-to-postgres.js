require('dotenv').config();
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { put } = require('@vercel/blob');

const sourcePath = path.resolve(
  process.env.DB_PATH || path.join(__dirname, '..', 'data', 'linktree.db')
);
const publicDir = path.resolve(__dirname, '..', 'public');
const avatarDir = path.join(publicDir, 'uploads', 'avatars');
const contentTypes = {
  '.gif': 'image/gif',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function getLocalAvatarPath(avatarUrl) {
  if (!avatarUrl || !avatarUrl.startsWith('/uploads/avatars/')) return null;
  const filePath = path.resolve(publicDir, `.${decodeURIComponent(avatarUrl)}`);
  if (!filePath.startsWith(avatarDir + path.sep)) {
    throw new Error(`Avatar path is outside the uploads directory: ${avatarUrl}`);
  }
  return filePath;
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to the target PostgreSQL database.');
  if (!fs.existsSync(sourcePath)) throw new Error(`SQLite database not found: ${sourcePath}`);

  const source = new Database(sourcePath, { readonly: true });
  const db = require('../src/db');
  const uploadedUrls = [];

  try {
    await db.ready;
    const users = source.prepare('SELECT * FROM users ORDER BY id').all();
    const profiles = source.prepare('SELECT * FROM profiles ORDER BY id').all();
    const links = source.prepare('SELECT * FROM links ORDER BY profile_id, position, id').all();

    for (const profile of profiles) {
      const localAvatarPath = getLocalAvatarPath(profile.avatar_url);
      if (!localAvatarPath) continue;
      if (!fs.existsSync(localAvatarPath)) {
        throw new Error(`Avatar file is missing for profile ${profile.id}.`);
      }
      if (!process.env.BLOB_READ_WRITE_TOKEN) {
        throw new Error('Set BLOB_READ_WRITE_TOKEN to migrate local avatar files to Vercel Blob.');
      }
      const ext = path.extname(localAvatarPath).toLowerCase();
      const contentType = contentTypes[ext];
      if (!contentType) throw new Error(`Unsupported avatar file type for profile ${profile.id}.`);

      const blob = await put(`avatars/migrated/${profile.id}${ext}`, fs.readFileSync(localAvatarPath), {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType,
      });
      profile.avatar_url = blob.url;
      uploadedUrls.push(blob.url);
    }

    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      for (const user of users) {
        await client.query(`
          INSERT INTO users (id, email, password_hash, created_at)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (id) DO UPDATE SET
            email = EXCLUDED.email,
            password_hash = EXCLUDED.password_hash,
            created_at = EXCLUDED.created_at
        `, [user.id, user.email, user.password_hash, user.created_at]);
      }
      for (const profile of profiles) {
        await client.query(`
          INSERT INTO profiles (
            id, user_id, username, display_name, bio, avatar_url, theme,
            bg_color, text_color, button_style, button_shape,
            published, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
          ON CONFLICT (id) DO UPDATE SET
            user_id = EXCLUDED.user_id,
            username = EXCLUDED.username,
            display_name = EXCLUDED.display_name,
            bio = EXCLUDED.bio,
            avatar_url = EXCLUDED.avatar_url,
            theme = EXCLUDED.theme,
            bg_color = EXCLUDED.bg_color,
            text_color = EXCLUDED.text_color,
            button_style = EXCLUDED.button_style,
            button_shape = EXCLUDED.button_shape,
            published = EXCLUDED.published,
            created_at = EXCLUDED.created_at,
            updated_at = EXCLUDED.updated_at
        `, [
          profile.id, profile.user_id, profile.username, profile.display_name,
          profile.bio, profile.avatar_url, profile.theme,
          profile.bg_color || '', profile.text_color || '',
          profile.button_style || 'solid', profile.button_shape || 'rounded',
          profile.published, profile.created_at, profile.updated_at,
        ]);
      }
      for (const link of links) {
        await client.query(`
          INSERT INTO links (
            id, profile_id, title, url, icon, position, enabled, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          ON CONFLICT (id) DO UPDATE SET
            profile_id = EXCLUDED.profile_id,
            title = EXCLUDED.title,
            url = EXCLUDED.url,
            icon = EXCLUDED.icon,
            position = EXCLUDED.position,
            enabled = EXCLUDED.enabled,
            created_at = EXCLUDED.created_at,
            updated_at = EXCLUDED.updated_at
        `, [
          link.id, link.profile_id, link.title, link.url, link.icon,
          link.position, link.enabled, link.created_at, link.updated_at,
        ]);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    console.log(`Migrated ${users.length} users, ${profiles.length} profiles, and ${links.length} links.`);
    console.log('Session records were not migrated; users will sign in again.');
  } finally {
    source.close();
    await db.close();
    if (uploadedUrls.length) {
      console.log(`Migrated ${uploadedUrls.length} avatar file(s) to Vercel Blob.`);
    }
  }
}

main().catch(error => {
  console.error(`SQLite-to-PostgreSQL migration failed: ${error.message}`);
  process.exitCode = 1;
});
