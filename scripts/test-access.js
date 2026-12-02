// Uses only synthetic accounts, keys, and an isolated JWKS and database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const bcrypt = require('bcryptjs');
const { accessConfig } = require('../src/access-auth');

const issuer = 'https://fixture.cloudflareaccess.com';
const appOrigin = 'https://art.example.test';
if (process.argv[2] === '--server') {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (url, options) => {
    if (String(url) === issuer + '/cdn-cgi/access/certs') return originalFetch(process.env.TEST_JWKS_URL, options);
    throw new Error('Unexpected JWKS request');
  };
  require('../src/server');
} else {
  main().catch(error => { console.error(error); process.exitCode = 1; });
}

async function main() {
  const { generateKeyPair, exportJWK, SignJWT } = await import('jose');
  const key = await generateKeyPair('RS256', { extractable: true });
  const other = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(key.publicKey), kid: 'fixture', alg: 'RS256', use: 'sig' };
  let jwksAvailable = true;
  const jwks = http.createServer((req, res) => {
    if (!jwksAvailable) { res.writeHead(503); return res.end(); }
    res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise(resolve => jwks.listen(0, '127.0.0.1', resolve));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-access-'));
  const listener = net.createServer();
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const password = crypto.randomBytes(16).toString('hex');
  const hash = bcrypt.hashSync(password, 4);
  const env = {
    ...process.env, PORT: String(port), DATA_DIR: dir, COOKIE_INSECURE: '1',
    SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
    AUTH_USERS: `FixtureAlpha:${hash},FixtureBeta:${hash}`, DOTENV_CONFIG_QUIET: 'true',
    AUTH_MODE: 'legacy', CF_ACCESS_ISSUER: issuer, CF_ACCESS_AUDIENCE: 'fixture-audience', CF_ACCESS_APP_ORIGIN: appOrigin,
    CF_ACCESS_EMAIL_MAP: JSON.stringify({ 'first@example.test': 'FixtureAlpha', 'second@example.test': 'FixtureBeta' }),
    TEST_JWKS_URL: `http://127.0.0.1:${jwks.address().port}/keys`,
  };
  for (const invalid of ['', 'http://art.example.test', appOrigin + '/', appOrigin + '/path', 'https://user@art.example.test']) {
    assert.throws(() => accessConfig({ ...env, AUTH_MODE: 'access', CF_ACCESS_APP_ORIGIN: invalid },
      [{ name: 'FixtureAlpha' }, { name: 'FixtureBeta' }]), /CF_ACCESS_APP_ORIGIN/);
  }
  let child, log = '';
  async function request(url, { token, cookie, method = 'GET', body, raw, headers = {} } = {}) {
    const response = await fetch(`http://127.0.0.1:${port}` + url, {
      method, headers: { Connection: 'close', ...(token ? { 'Cf-Access-Jwt-Assertion': token } : {}),
        ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: raw === undefined ? (body ? JSON.stringify(body) : undefined) : raw, signal: AbortSignal.timeout(6000),
    });
    const text = await response.text();
    return { status: response.status, headers: response.headers, text,
      data: response.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : null };
  }
  async function start() {
    log = '';
    child = spawn(process.execPath, [__filename, '--server'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', data => log += data);
    child.stderr.on('data', data => log += data);
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw Error('Server exited: ' + log);
      try { if ((await request('/health')).status === 200) return; } catch {}
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('Server did not start: ' + log);
  }
  async function stop() {
    if (!child || child.exitCode !== null) return;
    const exited = new Promise(resolve => child.once('exit', resolve)); child.kill(); await exited;
  }
  async function token({ email = 'first@example.test', iss = issuer, aud = 'fixture-audience',
    exp = Math.floor(Date.now() / 1000) + 600, signingKey = key.privateKey, kid = 'fixture', includeExp = true } = {}) {
    const jwt = new SignJWT({ email }).setProtectedHeader({ alg: 'RS256', kid }).setIssuer(iss).setAudience(aud);
    if (includeExp) jwt.setExpirationTime(exp);
    return jwt.sign(signingKey);
  }
  try {
    await start();
    assert.equal((await request('/api/state')).status, 401);
    const login = await request('/auth/login', { method: 'POST', body: { username: 'FixtureAlpha', password } });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    assert.equal((await request('/api/preferences', { cookie, method: 'PUT', body: { fridgeColor: '#123456' } })).status, 200);
    await stop();
    env.AUTH_MODE = 'access';
    jwksAvailable = false;
    await start();
    const alpha = await token();
    assert.equal((await request('/api/state', { token: alpha })).status, 401, 'JWKS failure must reject');
    await stop();
    jwksAvailable = true;
    await start();
    for (const bad of [null, 'not-a-token', await token({ signingKey: other.privateKey }),
      await token({ iss: 'https://other.cloudflareaccess.com' }), await token({ aud: 'wrong' }),
      await token({ exp: Math.floor(Date.now() / 1000) - 60 }), await token({ includeExp: false }),
      await token({ email: 'unknown@example.test' }), await token({ kid: 'unknown' })]) {
      for (const route of ['/api/state', '/', '/enamel.js', '/files/000000000000000000000000.png']) {
        assert.equal((await request(route, { token: bad, cookie, headers: { 'Cf-Access-Authenticated-User-Email': 'first@example.test' } })).status, 401, route);
      }
    }
    const beta = await token({ email: 'second@example.test' });
    assert.equal((await request('/health')).status, 200);
    assert.equal((await request('/', { token: alpha })).status, 200);
    assert.equal((await request('/enamel.js', { token: alpha })).status, 200);
    assert.equal((await request('/magnets/sun.svg', { token: alpha })).status, 200);
    assert.equal((await request('/api/preferences', { token: alpha })).data.fridgeColor, '#123456');
    assert.notEqual((await request('/api/preferences', { token: beta, cookie })).data.fridgeColor, '#123456');
    const sameOrigin = { Origin: appOrigin };
    const payload = { fridgeColor: '#abcdef' };
    for (const headers of [{ Origin: 'https://evil.example.test' }, { Origin: 'https://example.test' },
      { Origin: 'null' }, { Origin: 'https://art.example.test.evil.test' }, {},
      { Referer: 'https://evil.example.test/' }, { Origin: 'https://evil.example.test', Referer: appOrigin + '/' },
      { Origin: 'https://evil.example.test', 'X-Forwarded-Host': 'evil.example.test', 'X-Forwarded-Proto': 'https' }]) {
      assert.equal((await request('/api/preferences', { token: beta, method: 'PUT', body: payload, headers })).status, 403);
    }
    assert.notEqual((await request('/api/preferences', { token: beta })).data.fridgeColor, '#abcdef');
    assert.equal((await request('/api/preferences', { token: beta, method: 'PUT', body: payload, headers: sameOrigin })).status, 200);
    assert.equal((await request('/api/preferences', { token: beta, method: 'PUT', body: payload,
      headers: { Referer: appOrigin + '/?from=test' } })).status, 200);
    for (const [method, route, body] of [['POST', '/api/settings', { childName: 'Injected' }],
      ['POST', '/api/upload?kind=image', undefined], ['DELETE', '/api/pieces/example', undefined],
      ['PATCH', '/api/pieces/example', { title: 'Injected' }], ['POST', '/auth/logout', undefined]]) {
      assert.equal((await request(route, { token: alpha, cookie, method, body, headers: { Origin: 'https://evil.example.test' } })).status, 403, route);
    }
    const image = Buffer.from('89504e470d0a1a0a00000000', 'hex');
    const uploaded = await request('/api/upload?kind=image', { token: alpha, method: 'POST', raw: image,
      headers: { ...sameOrigin, 'Content-Type': 'application/octet-stream' } });
    assert.equal(uploaded.status, 200);
    assert.match(uploaded.data.file, /^[a-f0-9]{24}\.png$/);
    for (const route of ['/', '/api/state', '/api/preferences', '/enamel.js', '/magnets/sun.svg',
      '/files/' + uploaded.data.file, '/unknown']) {
      for (const signedIn of [alpha, beta]) {
        const response = await request(route, { token: signedIn });
        assert.match(response.headers.get('cache-control'), /\bprivate\b/);
        assert.match(response.headers.get('cache-control'), /\bno-store\b/);
      }
    }
    assert.match((await request('/api/state')).headers.get('cache-control'), /\bno-store\b/);
    assert.equal((await request('/api/state', { token: alpha })).data.preferences.fridgeColor, '#123456');
    assert.equal((await request('/api/state', { token: beta })).data.preferences.fridgeColor, '#abcdef');
    assert.equal((await request('/auth/login', { token: alpha, method: 'POST', body: { username: 'FixtureAlpha', password }, headers: sameOrigin })).status, 405);
    assert.equal((await request('/auth/login', { method: 'POST', body: { username: 'FixtureAlpha', password } })).status, 401);
    const logout = await request('/auth/logout', { token: alpha, cookie, method: 'POST', headers: sameOrigin });
    assert.equal(logout.data.logoutUrl, '/cdn-cgi/access/logout');
    assert.equal((await request('/api/state', { cookie })).status, 401);
    await stop();
    env.CF_ACCESS_EMAIL_MAP = '{"first@example.test":"Unknown"}';
    child = spawn(process.execPath, [__filename, '--server'], { cwd: dir, env, stdio: 'ignore' });
    const [exit] = await new Promise(resolve => child.once('exit', (...args) => resolve(args)));
    assert.notEqual(exit, 0, 'invalid configuration must fail at startup');
    console.log('PASS: Access verification, same-origin writes, private caching, account isolation and legacy mode.');
  } finally {
    await stop();
    await new Promise(resolve => jwks.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
