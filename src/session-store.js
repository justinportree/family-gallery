const { Store } = require('express-session');

class GallerySessionStore extends Store {
  constructor(db) {
    super();
    db.exec(`
      CREATE TABLE IF NOT EXISTS gallery_sessions (
        sid TEXT PRIMARY KEY,
        session TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS gallery_sessions_expiry ON gallery_sessions (expires_at);
    `);
    this.find = db.prepare('SELECT session FROM gallery_sessions WHERE sid = ? AND expires_at > ?');
    this.save = db.prepare(`
      INSERT INTO gallery_sessions (sid, session, expires_at) VALUES (?, ?, ?)
      ON CONFLICT(sid) DO UPDATE SET session = excluded.session, expires_at = excluded.expires_at
    `);
    this.remove = db.prepare('DELETE FROM gallery_sessions WHERE sid = ?');
    this.extend = db.prepare('UPDATE gallery_sessions SET expires_at = ? WHERE sid = ? AND expires_at > ?');
    this.prune = db.prepare('DELETE FROM gallery_sessions WHERE expires_at <= ?');
  }

  execute(callback, operation) {
    let value;
    try {
      value = operation();
    } catch (error) {
      return process.nextTick(callback, error);
    }
    return process.nextTick(callback, null, value);
  }

  expiry(session) {
    const expires = session.cookie && session.cookie.expires;
    const value = expires == null ? NaN : new Date(expires).getTime();
    if (!Number.isFinite(value)) throw new Error('Session cookie requires a valid expiration');
    return value;
  }

  get(sid, callback) {
    this.execute(callback, () => {
      const row = this.find.get(sid, Date.now());
      return row ? JSON.parse(row.session) : null;
    });
  }

  set(sid, session, callback) {
    this.execute(callback, () => {
      const expires = this.expiry(session);
      const serialized = JSON.stringify(session);
      this.prune.run(Date.now());
      this.save.run(sid, serialized, expires);
    });
  }

  touch(sid, session, callback) {
    this.execute(callback, () => this.extend.run(this.expiry(session), sid, Date.now()));
  }

  destroy(sid, callback) {
    this.execute(callback, () => this.remove.run(sid));
  }
}

module.exports = GallerySessionStore;
