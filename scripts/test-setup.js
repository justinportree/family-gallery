const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');

const root = path.resolve(__dirname, '..');
const baseEnv = { ...process.env, DOTENV_CONFIG_QUIET: 'true' };
for (const key of ['AUTH_USERS', 'AUTH_MODE', 'SESSION_SECRET', 'DATA_DIR', 'PORT', 'COOKIE_INSECURE', 'GALLERY_NAME', 'GALLERY_TAGLINE', 'GALLERY_HOME_URL']) delete baseEnv[key];

function setup(dir, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'scripts', 'setup.js')], {
      cwd: dir, env: baseEnv, stdio: ['pipe', 'pipe', 'pipe']
    });
    let stdout = '', stderr = '';
    child.stdout.on('data', data => { stdout += data; });
    child.stderr.on('data', data => { stderr += data; });
    child.on('error', reject);
    child.on('close', code => resolve({ code, stdout, stderr }));
    child.stdin.end(input);
  });
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-setup-'));
  let server;
  try {
    const defaultsDir = path.join(dir, 'defaults');
    fs.mkdirSync(defaultsDir);
    const defaults = await setup(defaultsDir, '\n\n\n');
    assert.equal(defaults.code, 0, defaults.stderr);
    const defaultConfig = dotenv.parse(fs.readFileSync(path.join(defaultsDir, '.env')));
    assert.equal(defaultConfig.GALLERY_NAME, 'the gallery');
    assert.equal(defaultConfig.GALLERY_TAGLINE, 'a museum of growing up');
    assert.match(defaultConfig.AUTH_USERS, /^admin:\$2[aby]\$/);

    const cancelled = await setup(dir, 'Name only\n');
    assert.notEqual(cancelled.code, 0);
    assert.match(cancelled.stderr, /cancelled/);
    assert.equal(fs.existsSync(path.join(dir, '.env')), false);

    const result = await setup(dir, 'x'.repeat(41) + '\nThe "Kid\'s" Gallery #1\nSmall wonders\nbad:user\nfamily\n');
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stderr, /at most 40/);
    assert.match(result.stderr, /underscores, or hyphens/);
    const password = result.stdout.match(/Password: ([A-Za-z0-9_-]+)/)?.[1];
    assert.ok(password && password.length >= 24);
    assert.match(result.stdout, /Username: family/);
    const file = path.join(dir, '.env'), content = fs.readFileSync(file, 'utf8');
    const config = dotenv.parse(content);
    assert.equal(config.GALLERY_NAME, 'The "Kid\'s" Gallery #1');
    assert.equal(config.GALLERY_TAGLINE, 'Small wonders');
    assert.ok(!content.includes(password));
    assert.equal(await bcrypt.compare(password, config.AUTH_USERS.slice('family:'.length)), true);
    assert.match(config.SESSION_SECRET, /^[a-f0-9]{64}$/);
    assert.equal(config.COOKIE_INSECURE, '1');
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o077, 0);

    const repeated = await setup(dir, '\n\n\n');
    assert.notEqual(repeated.code, 0);
    assert.match(repeated.stderr, /will not overwrite/);
    assert.equal(fs.readFileSync(file, 'utf8'), content);
    assert.doesNotMatch(repeated.stdout, /Password:/);

    const listener = net.createServer();
    await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
    const port = listener.address().port;
    await new Promise(resolve => listener.close(resolve));
    server = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
      cwd: dir, env: { ...baseEnv, PORT: String(port), DATA_DIR: path.join(dir, 'data') }, stdio: ['ignore', 'pipe', 'pipe']
    });
    let log = '', ready = false, lastError;
    server.stdout.on('data', data => { log += data; });
    server.stderr.on('data', data => { log += data; });
    const origin = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 200; i++) {
      if (server.exitCode !== null) throw new Error(log);
      try { ready = (await fetch(origin + '/health')).ok; if (ready) break; } catch (error) { lastError = error; }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.ok(ready, `Server did not start: ${log} ${lastError?.message || ''}`);
    const login = await fetch(origin + '/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'family', password })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    assert.equal((await fetch(origin + '/api/state', { headers: { cookie } })).status, 200);
    const brand = await (await fetch(origin + '/branding.js')).text();
    assert.ok(brand.includes('Kid'));
    const exited = new Promise(resolve => server.once('exit', resolve));
    server.kill();
    await exited;
    server = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
      cwd: dir, env: { ...baseEnv, PORT: String(port), DATA_DIR: path.join(dir, 'data') }, stdio: ['ignore', 'pipe', 'pipe']
    });
    server.stdout.on('data', data => { log += data; });
    server.stderr.on('data', data => { log += data; });
    ready = false;
    for (let i = 0; i < 200; i++) {
      if (server.exitCode !== null) throw new Error(log);
      try { ready = (await fetch(origin + '/health')).ok; if (ready) break; } catch (error) { lastError = error; }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.ok(ready, `Server did not restart: ${log} ${lastError?.message || ''}`);
    assert.equal((await fetch(origin + '/api/state', { headers: { cookie, Connection: 'close' } })).status, 200);
    assert.equal((await fetch(origin + '/auth/logout', { method: 'POST', headers: { cookie, Connection: 'close' } })).status, 200);
    assert.equal((await fetch(origin + '/api/state', { headers: { cookie, Connection: 'close' } })).status, 401);
    console.log('PASS: guided setup, safe configuration, persistent sign-in, and logout.');
  } finally {
    if (server && server.exitCode === null) {
      const exited = new Promise(resolve => server.once('exit', resolve));
      server.kill();
      await exited;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
