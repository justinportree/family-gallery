// Uses only synthetic accounts/data in an isolated temporary directory.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const enamel = require('../src/public/enamel');

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-preferences-'));
  const source = path.resolve(__dirname, '..', 'src', 'server.js');
  const sql = fs.readFileSync(source, 'utf8').match(/db\.exec\(`([\s\S]*?)`\)/)[1];
  const legacy = sql.replace(/CREATE TABLE IF NOT EXISTS user_preferences[\s\S]*?;\n/, '');
  const file = path.join(dir, 'gallery.db');
  let db = new Database(file), child, log = '';
  db.exec(legacy);
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('childName', 'Synthetic fixture');
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('birthdate', '');
  db.prepare('INSERT INTO pieces (id, title, kind, made_on, added_at, image, ar) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run('synthetic-piece', 'Synthetic drawing', 'paper', '2026-01-01', 1, '000000000000000000000000.png', .8);
  const original = JSON.stringify({ settings: db.prepare('SELECT * FROM settings').all(), pieces: db.prepare('SELECT * FROM pieces').all() });
  db.close();
  const listener = net.createServer();
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const password = crypto.randomBytes(16).toString('hex'), hash = bcrypt.hashSync(password, 4);
  const env = {
    ...process.env, PORT: String(port), DATA_DIR: dir, COOKIE_INSECURE: '1',
    SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
    AUTH_USERS: `FixtureAlpha:${hash},FixtureBeta:${hash}`, DOTENV_CONFIG_QUIET: 'true'
  };
  const origin = `http://127.0.0.1:${port}`;
  async function request(url, cookie, method = 'GET', body) {
    // Restart assertions must not reuse a socket from the previous server process.
    const response = await fetch(origin + url, {
      method, headers: { Connection: 'close', ...(cookie ? { Cookie: cookie } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(5000)
    });
    const bytes = Buffer.from(await response.arrayBuffer()), text = bytes.toString('utf8');
    return { status: response.status, headers: response.headers, bytes, text, data: response.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : null };
  }
  async function start() {
    log = '';
    child = spawn(process.execPath, [source], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', data => log += data);
    child.stderr.on('data', data => log += data);
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw Error('Synthetic server exited: ' + log);
      try { if ((await request('/health')).status === 200) return; }
      catch (error) { if (i === 99) throw error; }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('Synthetic server did not start');
  }
  async function stop() {
    if (!child || child.exitCode !== null) return;
    const exited = new Promise(resolve => child.once('exit', resolve)); child.kill(); await exited;
  }
  async function login(username) {
    const response = await request('/auth/login', null, 'POST', { username, password });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie?.startsWith('gallery.sid=')); return cookie;
  }
  try {
    assert.equal(enamel.material(enamel.DEFAULT).top, '#cbeade');
    assert.equal(enamel.material(enamel.DEFAULT).base, '#a3d4c4');
    for (const value of ['#FFFFFF', '#000000', ...enamel.palette.map(item => item.color)]) assert.ok(enamel.valid(value));
    for (const value of [null, 123, '#fff', '#1234567', 'red', '#zzzzzz', {}, '#ffffff\n']) assert.equal(enamel.valid(value), false);
    await start();
    assert.equal((await request('/api/preferences')).status, 401);
    assert.equal((await request('/api/preferences', null, 'PUT', { fridgeColor: '#ffffff' })).status, 401);
    const alpha = await login('fixturealpha'), beta = await login('FIXTUREBETA');
    assert.equal((await request('/api/preferences', alpha)).data.fridgeColor, enamel.DEFAULT);
    assert.equal((await request('/api/preferences', beta)).data.fridgeColor, enamel.DEFAULT);
    assert.equal((await request('/api/preferences', alpha, 'PUT', { fridgeColor: '#E8DFCB' })).data.fridgeColor, '#e8dfcb');
    assert.equal((await request('/api/state', alpha)).data.preferences.fridgeColor, '#e8dfcb');
    assert.equal((await request('/api/state', beta)).data.preferences.fridgeColor, enamel.DEFAULT);
    assert.equal((await request('/api/preferences', beta, 'PUT', { fridgeColor: '#39454b' })).status, 200);
    for (const body of [null, [], {}, { fridgeColor: '#fff' }, { fridgeColor: 12 }, { fridgeColor: '#ffffff', username: 'FixtureBeta' }, { username: 'FixtureBeta' }, { fridgeColor: '#ffffff\n' }]) {
      assert.equal((await request('/api/preferences', alpha, 'PUT', body)).status, 400, 'Invalid preference payload: ' + JSON.stringify(body));
    }
    assert.equal((await request('/api/preferences?username=FixtureBeta', alpha)).data.fridgeColor, '#e8dfcb');
    assert.equal((await request('/api/preferences', beta)).data.fridgeColor, '#39454b');
    const secondDevice = await login('FIXTUREALPHA');
    assert.equal((await request('/api/preferences', secondDevice)).data.fridgeColor, '#e8dfcb');
    const template = fs.readFileSync(path.join(path.dirname(source), 'public', 'index.html'), 'utf8');
    for (const [cookie, color] of [[alpha, '#e8dfcb'], [beta, '#39454b'], [secondDevice, '#e8dfcb'], [alpha, '#e8dfcb']]) {
      const page = await request('/', cookie);
      assert.equal(page.status, 200);
      assert.equal(page.headers.get('cache-control'), 'private, no-store');
      assert.ok(page.headers.get('content-type').includes('text/html'));
      assert.ok(page.text.includes(`<meta name="theme-color" content="${color}">`));
      const tokens = Object.entries(enamel.variables(color)).map(([name, value]) => `${name}:${value}`).join(';');
      assert.equal(page.text, template.replace('<!-- account-enamel -->', `<style id="accountEnamel">:root{${tokens}}</style>`)
        .replace('<meta name="theme-color" content="#a3d4c4">', `<meta name="theme-color" content="${color}">`));
      for (const privateValue of ['FixtureAlpha', 'FixtureBeta', 'fixturealpha', 'fixturebeta', 'Synthetic fixture', password, hash]) assert.ok(!page.text.includes(privateValue));
    }
    const anonymousPage = await request('/');
    assert.equal(anonymousPage.headers.get('cache-control'), 'no-store');
    assert.equal(anonymousPage.status, 200, log);
    assert.equal(anonymousPage.text, fs.readFileSync(path.join(path.dirname(source), 'public', 'login.html'), 'utf8'));
    assert.equal((await request('/api/preferences', alpha, 'PUT', { fridgeColor: '#ffffff</style><script>alert(1)</script>' })).status, 400);
    assert.throws(() => enamel.variables('#ffffff</style>'));
    assert.throws(() => enamel.variables('#ffffff\n'));
    for (const asset of ['/enamel.js', '/enamel.css', '/preferences.js', '/magnets.js', '/wallpaper.js', '/wallpaper.css', '/intro.js', '/intro.css', '/intro-lab.js']) {
      const signedIn = await request(asset, alpha), signedOut = await request(asset);
      assert.equal(signedIn.status, 200); assert.equal(signedIn.headers.get('cache-control'), 'private, no-cache');
      assert.ok(signedIn.headers.get('content-type').includes(asset.endsWith('.js') ? 'javascript' : 'css'));
      assert.equal(signedIn.text, fs.readFileSync(path.join(path.dirname(source), 'public', asset.slice(1)), 'utf8'));
      assert.ok(signedOut.headers.get('content-type').includes('text/html'));
      assert.equal(signedOut.headers.get('cache-control'), 'no-store');
      assert.equal(signedOut.text, fs.readFileSync(path.join(path.dirname(source), 'public', 'login.html'), 'utf8'));
    }
    for (const magnet of require('../src/public/magnets').items) {
      const signedIn = await request(magnet.image, alpha), signedOut = await request(magnet.image);
      assert.equal(signedIn.status, 200);
      assert.equal(signedIn.headers.get('content-type'), 'image/svg+xml');
      assert.equal(signedIn.headers.get('cache-control'), 'private, no-cache');
      assert.deepEqual(signedIn.bytes, fs.readFileSync(path.join(path.dirname(source), 'public', 'magnets', magnet.file)));
      assert.equal(signedOut.status, 401);
      assert.equal(signedOut.headers.get('cache-control'), 'no-store');
      assert.equal(signedOut.data.error, 'Authentication required');
    }
    for (const url of ['/magnets/unknown.png', '/magnets/server.js', '/magnets/%2e%2e%2fserver.js', '/public/magnets/A.png']) {
      assert.equal((await request(url, alpha)).status, 404);
    }
    assert.equal((await request('/auth/logout', alpha, 'POST')).status, 200);
    assert.equal((await request('/api/preferences', alpha)).status, 401);
    assert.equal((await request('/', alpha)).text, anonymousPage.text);
    const again = await login('FixtureAlpha');
    assert.equal((await request('/api/preferences', again)).data.fridgeColor, '#e8dfcb');
    await stop(); await start();
    assert.equal((await request('/api/preferences', again)).data.fridgeColor, '#e8dfcb');
    assert.equal((await request('/api/preferences', beta)).data.fridgeColor, '#39454b');
    await stop();
    db = new Database(file);
    assert.equal(JSON.stringify({ settings: db.prepare('SELECT * FROM settings').all(), pieces: db.prepare('SELECT * FROM pieces').all() }), original);
    assert.deepEqual(db.prepare('SELECT * FROM user_preferences ORDER BY username').all(), [
      { username: 'fixturealpha', fridge_color: '#e8dfcb' }, { username: 'fixturebeta', fridge_color: '#39454b' }
    ]);
    assert.throws(() => db.prepare('UPDATE user_preferences SET fridge_color = ?').run('#INVALID'));
    db.close(); db = null;
    console.log('PASS: private first-paint HTML/color isolation, authenticated assets, validation, fresh devices, logout/restart persistence, and unchanged legacy records.');
  } finally {
    await stop(); if (db?.open) db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
