const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const isPostgres = Boolean(process.env.DATABASE_URL);

if (process.env.VERCEL && !isPostgres) {
  throw new Error('DATABASE_URL is required on Vercel. Configure a pooled PostgreSQL connection string.');
}

function postgresSchema() {
  return `
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email));

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      username TEXT NOT NULL,
      display_name TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      theme TEXT NOT NULL DEFAULT 'sage',
      bg_color TEXT NOT NULL DEFAULT '',
      text_color TEXT NOT NULL DEFAULT '',
      button_style TEXT NOT NULL DEFAULT 'solid',
      button_shape TEXT NOT NULL DEFAULT 'rounded',
      published INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text),
      updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text)
    );
    ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bg_color TEXT NOT NULL DEFAULT '';
    ALTER TABLE profiles ADD COLUMN IF NOT EXISTS text_color TEXT NOT NULL DEFAULT '';
    ALTER TABLE profiles ADD COLUMN IF NOT EXISTS button_style TEXT NOT NULL DEFAULT 'solid';
    ALTER TABLE profiles ADD COLUMN IF NOT EXISTS button_shape TEXT NOT NULL DEFAULT 'rounded';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower ON profiles (lower(username));

    CREATE TABLE IF NOT EXISTS links (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text),
      updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text)
    );
    CREATE INDEX IF NOT EXISTS idx_links_profile_position ON links(profile_id, position);

    CREATE TABLE IF NOT EXISTS sessions (
      sid TEXT PRIMARY KEY,
      sess TEXT NOT NULL,
      expire BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_expire ON sessions(expire);

    CREATE TABLE IF NOT EXISTS rate_limits (
      key TEXT PRIMARY KEY,
      hits INTEGER NOT NULL,
      reset_at TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at ON rate_limits(reset_at);

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at BIGINT NOT NULL,
      used_at BIGINT,
      created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text)
    );
    CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens(user_id);
    CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires ON password_reset_tokens(expires_at);
  `;
}

function createPostgresDatabase() {
  const { Pool } = require('pg');
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: process.env.VERCEL ? 5 : 10,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
  });

  if (process.env.VERCEL) {
    const { attachDatabasePool } = require('@vercel/functions');
    attachDatabasePool(pool);
  }

  function prepare(sql, executor = pool) {
    let parameterIndex = 0;
    const text = sql
      .replace(/\?/g, () => `$${++parameterIndex}`)
      .replace(/datetime\('now'\)/gi, 'CURRENT_TIMESTAMP::text');
    return {
      async get(...params) {
        const result = await executor.query(text, params);
        return result.rows[0];
      },
      async all(...params) {
        const result = await executor.query(text, params);
        return result.rows;
      },
      async run(...params) {
        const result = await executor.query(text, params);
        return { changes: result.rowCount };
      },
    };
  }

  const db = {
    isPostgres: true,
    pool,
    ready: pool.query(postgresSchema()),
    prepare(sql) {
      return prepare(sql);
    },
    async exec(sql) {
      await pool.query(sql);
    },
    transaction(callback) {
      return async () => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await callback({ prepare: (sql) => prepare(sql, client) });
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      };
    },
    close() {
      return pool.end();
    },
  };
  return db;
}

function createSqliteDatabase() {
  const DB_PATH = process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.join(__dirname, '..', 'data', 'linktree.db');

  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.isPostgres = false;
  db.ready = Promise.resolve();

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      theme TEXT NOT NULL DEFAULT 'sage',
      bg_color TEXT NOT NULL DEFAULT '',
      text_color TEXT NOT NULL DEFAULT '',
      button_style TEXT NOT NULL DEFAULT 'solid',
      button_shape TEXT NOT NULL DEFAULT 'rounded',
      published INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS links (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_links_profile_position ON links(profile_id, position);
    CREATE INDEX IF NOT EXISTS idx_profiles_username ON profiles(username);

    CREATE TABLE IF NOT EXISTS sessions (
      sid TEXT PRIMARY KEY,
      sess TEXT NOT NULL,
      expire INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_expire ON sessions(expire);

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens(user_id);
    CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires ON password_reset_tokens(expires_at);
  `);

  // Lightweight migrations for existing local DBs.
  for (const sql of [
    "ALTER TABLE profiles ADD COLUMN bg_color TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE profiles ADD COLUMN text_color TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE profiles ADD COLUMN button_style TEXT NOT NULL DEFAULT 'solid'",
    "ALTER TABLE profiles ADD COLUMN button_shape TEXT NOT NULL DEFAULT 'rounded'",
  ]) {
    try { db.exec(sql); } catch (_) { /* column already exists */ }
  }
  return db;
}

module.exports = isPostgres ? createPostgresDatabase() : createSqliteDatabase();
