const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const GallerySessionStore = require('../src/session-store');

function call(store, method, ...args) {
  return new Promise((resolve, reject) => {
    store[method](...args, (error, value) => error ? reject(error) : resolve(value));
  });
}

async function main() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE sessions (sid TEXT PRIMARY KEY, sess TEXT, expire TEXT);
    INSERT INTO sessions VALUES ('old-sign-in', '{"user":"Fixture"}', '2099-01-01');
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO settings VALUES ('gallery', 'unchanged');
  `);
  const store = new GallerySessionStore(db);
  const future = new Date(Date.now() + 60_000).toISOString();
  const later = new Date(Date.now() + 120_000).toISOString();
  const past = new Date(Date.now() - 60_000).toISOString();
  const session = { cookie: { expires: future }, user: 'Fixture' };

  assert.equal(await call(store, 'get', 'old-sign-in'), null);
  assert.equal(db.prepare('SELECT sess FROM sessions WHERE sid = ?').get('old-sign-in').sess, '{"user":"Fixture"}');
  assert.equal(db.prepare('SELECT value FROM settings WHERE key = ?').get('gallery').value, 'unchanged');
  await call(store, 'set', 'active', session);
  assert.deepEqual(await call(new GallerySessionStore(db), 'get', 'active'), session);

  await call(store, 'touch', 'active', { cookie: { expires: later }, user: 'stale' });
  assert.deepEqual(await call(store, 'get', 'active'), session);
  assert.equal(db.prepare('SELECT expires_at FROM gallery_sessions WHERE sid = ?').get('active').expires_at, Date.parse(later));

  await call(store, 'set', 'expired', { cookie: { expires: past }, user: 'expired' });
  assert.equal(await call(store, 'get', 'expired'), null);
  await call(store, 'touch', 'expired', { cookie: { expires: later } });
  assert.equal(await call(store, 'get', 'expired'), null);
  await call(store, 'set', 'another', session);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM gallery_sessions WHERE sid = ?').get('expired').count, 0);

  await assert.rejects(call(store, 'set', 'invalid', { cookie: {} }), /valid expiration/);
  await call(store, 'destroy', 'active');
  assert.equal(await call(store, 'get', 'active'), null);
  db.close();
  await assert.rejects(call(store, 'get', 'another'));
  console.log('PASS: session persistence, expiration, touch, cleanup, logout, and errors.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
