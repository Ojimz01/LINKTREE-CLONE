const session = require('express-session');
const db = require('./db');

class PostgresSessionStore extends session.Store {
  get(sid, callback) {
    db.pool.query(
      'SELECT sess FROM sessions WHERE sid = $1 AND expire > $2',
      [sid, Date.now()]
    ).then(({ rows }) => {
      callback(null, rows[0] ? JSON.parse(rows[0].sess) : null);
    }).catch(callback);
  }

  set(sid, sess, callback) {
    const maxAge = typeof sess.cookie?.maxAge === 'number' ? sess.cookie.maxAge : 1000 * 60 * 60 * 24 * 7;
    db.pool.query(`
      INSERT INTO sessions (sid, sess, expire) VALUES ($1, $2, $3)
      ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expire = excluded.expire
    `, [sid, JSON.stringify(sess), Date.now() + maxAge])
      .then(() => callback && callback(null))
      .catch(error => callback && callback(error));
  }

  destroy(sid, callback) {
    db.pool.query('DELETE FROM sessions WHERE sid = $1', [sid])
      .then(() => callback && callback(null))
      .catch(error => callback && callback(error));
  }

  touch(sid, sess, callback) {
    const maxAge = typeof sess.cookie?.maxAge === 'number' ? sess.cookie.maxAge : 1000 * 60 * 60 * 24 * 7;
    db.pool.query('UPDATE sessions SET expire = $1 WHERE sid = $2', [Date.now() + maxAge, sid])
      .then(() => callback && callback(null))
      .catch(error => callback && callback(error));
  }

  clearExpired() {
    db.pool.query('DELETE FROM sessions WHERE expire <= $1', [Date.now()]).catch(error => {
      console.error('Could not clear expired sessions.', error);
    });
  }
}

module.exports = PostgresSessionStore;
