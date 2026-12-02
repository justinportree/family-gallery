require('dotenv').config();

const express = require('express');
const session = require('express-session');
const GallerySessionStore = require('./session-store');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const enamel = require('./public/enamel');
const { accessConfig, createAccessVerifier } = require('./access-auth');

// Users: AUTH_USERS=name:bcrypthash,name2:bcrypthash
function getUsers() {
  return (process.env.AUTH_USERS || '').split(',').map((entry) => {
    const i = entry.indexOf(':');
    if (i === -1) return null;
    return { name: entry.slice(0, i).trim(), hash: entry.slice(i + 1).trim() };
  }).filter((u) => u && u.name && u.hash);
}
const access = accessConfig(process.env, getUsers());
const verifyAccess = access && createAccessVerifier(access);

function setting(name, fallback, max) {
  const value = (process.env[name] || fallback).trim();
  if (!value || Array.from(value).length > max || /[\r\n]/.test(value)) {
    throw new Error(`${name} must be a non-empty single line of at most ${max} characters`);
  }
  return value;
}
const brand = {
  name: setting('GALLERY_NAME', 'the gallery', 40),
  tagline: setting('GALLERY_TAGLINE', 'a museum of growing up', 100),
  homeUrl: process.env.GALLERY_HOME_URL || '',
};
if (brand.homeUrl) {
  let url;
  try { url = new URL(brand.homeUrl); } catch { throw new Error('GALLERY_HOME_URL must be an absolute HTTP or HTTPS URL'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('GALLERY_HOME_URL must be an absolute HTTP or HTTPS URL without credentials');
  }
}

const PORT = process.env.PORT || 3200;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const UPLOADS = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

// ---------- database ----------
const db = new Database(path.join(DATA_DIR, 'gallery.db'));
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS pieces (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('paper', 'object')),
  made_on TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  image TEXT NOT NULL,
  ar REAL NOT NULL,
  mag_x REAL,
  mag_y REAL,
  audio TEXT,
  audio_dur REAL,
  audio_peaks TEXT,
  deleted_at INTEGER
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS user_preferences (
  username TEXT PRIMARY KEY,
  fridge_color TEXT NOT NULL CHECK (length(fridge_color) = 7 AND substr(fridge_color, 1, 1) = '#' AND substr(fridge_color, 2) NOT GLOB '*[^0-9a-f]*')
);
`);

// ---------- app ----------
const app = express();
app.set('trust proxy', 1); // behind nginx + Cloudflare
app.use((req, res, next) => {
  if (access) res.set('Cache-Control', 'private, no-store');
  next();
});
app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });

app.use(session({
  store: new GallerySessionStore(db),
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  name: 'gallery.sid',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, secure: !process.env.COOKIE_INSECURE, maxAge: 30 * 24 * 60 * 60 * 1000, sameSite: 'lax' },
}));

// Simple login throttle: 10 attempts per 15 minutes per IP.
const attempts = new Map();
function throttle(req, res, next) {
  const now = Date.now();
  const rec = attempts.get(req.ip) || { n: 0, reset: now + 15 * 60 * 1000 };
  if (now > rec.reset) { rec.n = 0; rec.reset = now + 15 * 60 * 1000; }
  rec.n++; attempts.set(req.ip, rec);
  if (rec.n > 10) return res.status(429).json({ error: 'Too many attempts. Try again later.' });
  next();
}

app.get('/health', (req, res) => {
  try { db.prepare('SELECT 1').get(); res.json({ status: 'ok' }); }
  catch (err) { res.status(503).json({ status: 'error' }); }
});

app.get('/branding.js', (req, res) => {
  const json = JSON.stringify(brand).replace(/[<>\u2028\u2029]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  res.set('Cache-Control', 'no-store').type('js').send(`window.GalleryBrand = ${json};`);
});

app.use(async (req, res, next) => {
  if (!access) return next();
  try {
    req.authUser = await verifyAccess(req.get('Cf-Access-Jwt-Assertion'));
  } catch (err) {
    console.error('[AUTH] Access assertion rejected:', err.code || err.message);
    return res.status(401).json({ error: 'Access authentication required' });
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.get('Origin');
    let requestOrigin = origin;
    if (origin === undefined) {
      try { requestOrigin = new URL(req.get('Referer')).origin; } catch { requestOrigin = null; }
    }
    if (requestOrigin !== access.appOrigin) {
      return res.status(403).json({ error: 'Same-origin request required' });
    }
  }
  return next();
});

app.post('/auth/login', throttle, async (req, res) => {
  if (access) return res.status(405).json({ error: 'Use Cloudflare Access to sign in' });
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
  const users = getUsers();
  if (!users.length) return res.status(500).json({ error: 'Login is not configured' });
  const user = users.find((u) => u.name.toLowerCase() === String(username).toLowerCase());
  try {
    if (!user || !(await bcrypt.compare(String(password), user.hash))) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }
  } catch (err) {
    console.error('[AUTH] bcrypt error:', err.message);
    return res.status(500).json({ error: 'Authentication error' });
  }
  req.session.user = user.name;
  res.json({ success: true });
});

app.post('/auth/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error('[AUTH] Session logout failed:', err.message);
      return res.status(500).json({ error: 'Sign out failed' });
    }
    res.clearCookie('gallery.sid');
    res.set('Cache-Control', access ? 'private, no-store' : 'no-store').json(access
      ? { success: true, logoutUrl: '/cdn-cgi/access/logout' }
      : { success: true });
  });
});

// Everything below needs a signed-in user.
function requireAuth(req, res, next) {
  if (access) return next();
  if (req.session.user) { req.authUser = req.session.user; return next(); }
  if (req.path.startsWith('/api/') || req.path.startsWith('/files/') || req.path.startsWith('/magnets/')) return res.status(401).set('Cache-Control', 'no-store').json({ error: 'Authentication required' });
  res.set('Cache-Control', 'no-store');
  return res.sendFile('login.html', { root: path.join(__dirname, 'public') });
}
app.use(requireAuth);

// ---------- files ----------
const FILE_RE = /^[a-f0-9]{24}\.(png|jpg|webp|m4a|3gp|mp3|wav|ogg|webm|aac|caf|amr)$/;
const IMAGE_RE = /^[a-f0-9]{24}\.(png|jpg|webp)$/;
const AUDIO_RE = /^[a-f0-9]{24}\.(m4a|3gp|mp3|wav|ogg|webm|aac|caf|amr)$/;
const MAGNET_FILES = new Set(require('./public/magnets').items.map(item => item.file));
app.get('/magnets/:name', (req, res) => {
  if (!MAGNET_FILES.has(req.params.name)) return res.status(404).end();
  res.sendFile(req.params.name, { root: path.join(__dirname, 'public', 'magnets'), headers: { 'Cache-Control': access ? 'private, no-store' : 'private, no-cache' } }, (err) => {
    if (err && !res.headersSent) res.status(err.statusCode || 500).end();
  });
});

// Work out what a file really is from its first bytes, not from what the browser claims.
function sniff(buf) {
  const ascii = (a, b) => buf.toString('latin1', a, b);
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && ascii(1, 4) === 'PNG') return { kind: 'image', ext: 'png' };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { kind: 'image', ext: 'jpg' };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { kind: 'image', ext: 'webp' };
  if (ascii(4, 8) === 'ftyp') return { kind: 'audio', ext: /^3g/.test(ascii(8, 11)) ? '3gp' : 'm4a' };
  if (ascii(0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0 && (buf[1] & 0x06) !== 0)) {
    return { kind: 'audio', ext: (buf[0] === 0xff && (buf[1] & 0xf6) === 0xf0) ? 'aac' : 'mp3' };
  }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return { kind: 'audio', ext: 'wav' };
  if (ascii(0, 4) === 'OggS') return { kind: 'audio', ext: 'ogg' };
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return { kind: 'audio', ext: 'webm' };
  if (ascii(0, 4) === 'caff') return { kind: 'audio', ext: 'caf' };
  if (ascii(0, 5) === '#!AMR') return { kind: 'audio', ext: 'amr' };
  return null;
}

// Raw upload: the request body is the file itself. Returns the stored file name.
app.post('/api/upload', express.raw({ type: () => true, limit: '40mb' }), (req, res) => {
  const want = req.query.kind === 'audio' ? 'audio' : 'image';
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'No file received' });
  const found = sniff(buf);
  if (!found || found.kind !== want) return res.status(415).json({ error: want === 'audio' ? 'That doesn’t look like an audio file' : 'That doesn’t look like an image' });
  if (want === 'image' && buf.length > 15 * 1024 * 1024) return res.status(413).json({ error: 'Image is too large' });
  const file = crypto.randomBytes(12).toString('hex') + '.' + found.ext;
  fs.writeFileSync(path.join(UPLOADS, file), buf);
  res.json({ file });
});

app.get('/files/:name', (req, res) => {
  if (!FILE_RE.test(req.params.name)) return res.status(404).end();
  // "private" keeps Cloudflare and other shared caches from storing these.
  res.sendFile(req.params.name, { root: UPLOADS, headers: { 'Cache-Control': access ? 'private, no-store' : 'private, max-age=31536000, immutable' } }, (err) => {
    if (err && !res.headersSent) res.status(err.statusCode || 404).end();
  });
});

function removeFile(name) {
  if (name && FILE_RE.test(name)) fs.rm(path.join(UPLOADS, name), { force: true }, () => {});
}

// ---------- pieces ----------
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const shape = (r) => ({
  id: r.id,
  title: r.title,
  kind: r.kind,
  madeOn: r.made_on,
  addedAt: r.added_at,
  image: '/files/' + r.image,
  ar: r.ar,
  mag: r.mag_x == null ? null : { x: r.mag_x, y: r.mag_y },
  audio: r.audio ? { url: '/files/' + r.audio, dur: r.audio_dur, peaks: r.audio_peaks ? JSON.parse(r.audio_peaks) : null } : null,
  removedAt: r.deleted_at,
});

function cleanAudio(a) {
  if (a == null) return null;
  if (typeof a !== 'object' || !AUDIO_RE.test(String(a.file)) || !fs.existsSync(path.join(UPLOADS, a.file))) throw new Error('Bad voice note');
  const dur = Number(a.dur);
  const peaks = Array.isArray(a.peaks) ? a.peaks.slice(0, 80).map((n) => Math.max(0, Math.min(1, Number(n) || 0))) : null;
  return { file: a.file, dur: Number.isFinite(dur) && dur > 0 ? dur : null, peaks: peaks && peaks.length ? peaks : null };
}
const cleanTitle = (t) => String(t == null ? '' : t).trim().slice(0, 60);
const cleanMag = (m) => (m && Number.isFinite(+m.x) && Number.isFinite(+m.y) ? { x: Math.max(0, Math.min(100, +m.x)), y: Math.max(0, Math.min(100, +m.y)) } : null);

function preferences(req) {
  const row = db.prepare('SELECT fridge_color FROM user_preferences WHERE username = ?').get(req.authUser.toLowerCase());
  return { fridgeColor: row ? enamel.normalize(row.fridge_color) : enamel.DEFAULT };
}
app.get('/api/preferences', (req, res) => {
  res.set('Cache-Control', access ? 'private, no-store' : 'no-store');
  res.json(preferences(req));
});
app.put('/api/preferences', (req, res) => {
  const b = req.body;
  if (!b || Array.isArray(b) || Object.keys(b).length !== 1 || !enamel.valid(b.fridgeColor)) {
    return res.status(400).json({ error: 'Send only fridgeColor as a six-digit hex color, such as #a3d4c4.' });
  }
  db.prepare('INSERT INTO user_preferences (username, fridge_color) VALUES (?, ?) ON CONFLICT(username) DO UPDATE SET fridge_color = excluded.fridge_color')
    .run(req.authUser.toLowerCase(), enamel.normalize(b.fridgeColor));
  res.set('Cache-Control', access ? 'private, no-store' : 'no-store');
  res.json(preferences(req));
});
app.get('/api/state', (req, res) => {
  const settings = Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, r.value]));
  const live = db.prepare('SELECT * FROM pieces WHERE deleted_at IS NULL ORDER BY made_on DESC, added_at DESC').all().map(shape);
  const removed = db.prepare('SELECT * FROM pieces WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC').all().map(shape);
  res.set('Cache-Control', access ? 'private, no-store' : 'no-store');
  res.json({ settings: { childName: settings.childName || '', birthdate: settings.birthdate || '' }, pieces: live, removed, preferences: preferences(req) });
});

app.post('/api/pieces', (req, res) => {
  try {
    const b = req.body || {};
    const kind = b.kind === 'object' ? 'object' : 'paper';
    if (!IMAGE_RE.test(String(b.image)) || !fs.existsSync(path.join(UPLOADS, b.image))) return res.status(400).json({ error: 'Image missing' });
    if (!DATE_RE.test(String(b.madeOn))) return res.status(400).json({ error: 'Date should look like 2026-11-09' });
    const ar = Number(b.ar);
    if (!(ar > 0.05 && ar < 20)) return res.status(400).json({ error: 'Bad image shape' });
    const audio = cleanAudio(b.audio), mag = cleanMag(b.mag), id = crypto.randomUUID();
    db.prepare(`INSERT INTO pieces (id, title, kind, made_on, added_at, image, ar, mag_x, mag_y, audio, audio_dur, audio_peaks)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, cleanTitle(b.title) || (kind === 'object' ? 'Plate' : 'New drawing'), kind, b.madeOn, Date.now(), b.image, ar,
        mag ? mag.x : null, mag ? mag.y : null, audio ? audio.file : null, audio ? audio.dur : null, audio && audio.peaks ? JSON.stringify(audio.peaks) : null);
    res.json({ id });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.patch('/api/pieces/:id', (req, res) => {
  try {
    const row = db.prepare('SELECT * FROM pieces WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Not found' });
    const b = req.body || {};
    if ('title' in b) { const t = cleanTitle(b.title); if (t) db.prepare('UPDATE pieces SET title = ? WHERE id = ?').run(t, row.id); }
    if ('madeOn' in b) {
      if (!DATE_RE.test(String(b.madeOn))) return res.status(400).json({ error: 'Date should look like 2026-11-09' });
      db.prepare('UPDATE pieces SET made_on = ? WHERE id = ?').run(b.madeOn, row.id);
    }
    if ('mag' in b) { const m = cleanMag(b.mag); db.prepare('UPDATE pieces SET mag_x = ?, mag_y = ? WHERE id = ?').run(m ? m.x : null, m ? m.y : null, row.id); }
    if ('audio' in b) {
      const a = cleanAudio(b.audio);
      db.prepare('UPDATE pieces SET audio = ?, audio_dur = ?, audio_peaks = ? WHERE id = ?').run(a ? a.file : null, a ? a.dur : null, a && a.peaks ? JSON.stringify(a.peaks) : null, row.id);
      if (row.audio && (!a || a.file !== row.audio)) removeFile(row.audio);
    }
    res.json(shape(db.prepare('SELECT * FROM pieces WHERE id = ?').get(row.id)));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// "Remove" only hides a piece. It can be restored, or deleted for good from the removed list.
app.delete('/api/pieces/:id', (req, res) => {
  const r = db.prepare('UPDATE pieces SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(Date.now(), req.params.id);
  res.json({ success: r.changes > 0 });
});
app.post('/api/pieces/:id/restore', (req, res) => {
  const r = db.prepare('UPDATE pieces SET deleted_at = NULL WHERE id = ?').run(req.params.id);
  res.json({ success: r.changes > 0 });
});
app.delete('/api/pieces/:id/forever', (req, res) => {
  const row = db.prepare('SELECT * FROM pieces WHERE id = ? AND deleted_at IS NOT NULL').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Remove it first' });
  db.prepare('DELETE FROM pieces WHERE id = ?').run(row.id);
  removeFile(row.image); removeFile(row.audio);
  res.json({ success: true });
});

app.put('/api/settings', (req, res) => {
  const b = req.body || {}, name = String(b.childName == null ? '' : b.childName).trim().slice(0, 40), bd = String(b.birthdate || '');
  if (bd && !DATE_RE.test(bd)) return res.status(400).json({ error: 'Birthday should look like 2024-10-01' });
  const up = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  up.run('childName', name); up.run('birthdate', bd);
  res.json({ success: true });
});

// ---------- the page ----------
const galleryPage = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
if (!galleryPage.includes('<!-- account-enamel -->')) throw new Error('Gallery page is missing its initial enamel marker.');
app.get(['/enamel.js', '/enamel.css', '/preferences.js', '/magnets.js', '/wallpaper.js', '/wallpaper.css', '/intro.js', '/intro.css', '/intro-lab.js'], (req, res) => {
  res.sendFile(req.path.slice(1), { root: path.join(__dirname, 'public'), headers: { 'Cache-Control': access ? 'private, no-store' : 'private, no-cache' } });
});
app.get('/', (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const color = enamel.normalize(preferences(req).fridgeColor);
  const tokens = Object.entries(enamel.variables(color)).map(([name, value]) => `${name}:${value}`).join(';');
  const page = galleryPage.replace('<!-- account-enamel -->', `<style id="accountEnamel">:root{${tokens}}</style>`)
    .replace('<meta name="theme-color" content="#a3d4c4">', `<meta name="theme-color" content="${color}">`);
  res.type('html').send(page);
});
app.use((req, res) => res.status(404).send('Not found'));

app.use((err, req, res, next) => {
  console.error('Unhandled error:', err.stack || err.message);
  const status = err.type === 'entity.parse.failed' ? 400 : err.status === 413 ? 413 : 500;
  res.status(status).json({ error: status === 400 ? 'Send a valid JSON object.' : status === 413 ? 'File is too large' : 'Something went wrong' });
});

const server = app.listen(PORT, '127.0.0.1', () => console.log(`Gallery running at http://localhost:${PORT}`));
function shutdown() { server.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(1), 10000).unref(); }
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
