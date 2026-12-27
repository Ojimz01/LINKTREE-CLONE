const db = require('./db');

class PostgresRateLimitStore {
  constructor() {
    this.localKeys = false;
    this.windowMs = 15 * 60 * 1000;
    this.incrementCount = 0;
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  async increment(key) {
    const result = await db.pool.query(`
      INSERT INTO rate_limits (key, hits, reset_at)
      VALUES ($1, 1, CURRENT_TIMESTAMP + ($2 * INTERVAL '1 millisecond'))
      ON CONFLICT (key) DO UPDATE SET
        hits = CASE
          WHEN rate_limits.reset_at <= CURRENT_TIMESTAMP THEN 1
          ELSE rate_limits.hits + 1
        END,
        reset_at = CASE
          WHEN rate_limits.reset_at <= CURRENT_TIMESTAMP
            THEN CURRENT_TIMESTAMP + ($2 * INTERVAL '1 millisecond')
          ELSE rate_limits.reset_at
        END
      RETURNING hits, reset_at
    `, [key, this.windowMs]);

    this.incrementCount += 1;
    if (this.incrementCount % 100 === 0) {
      db.pool.query('DELETE FROM rate_limits WHERE reset_at <= CURRENT_TIMESTAMP')
        .catch(error => console.error('Could not prune expired rate-limit rows.', error));
    }

    return {
      totalHits: result.rows[0].hits,
      resetTime: result.rows[0].reset_at,
    };
  }

  async decrement(key) {
    await db.pool.query(
      'UPDATE rate_limits SET hits = GREATEST(hits - 1, 0) WHERE key = $1',
      [key]
    );
  }

  async resetKey(key) {
    await db.pool.query('DELETE FROM rate_limits WHERE key = $1', [key]);
  }
}

module.exports = PostgresRateLimitStore;
