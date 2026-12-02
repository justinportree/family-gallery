const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const vm = require('node:vm');
const { spawn } = require('node:child_process');

async function run(settings, invalid) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-brand-'));
  const listener = net.createServer();
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const env = { ...process.env, GALLERY_NAME: '', GALLERY_TAGLINE: '', GALLERY_HOME_URL: '',
    ...settings, PORT: String(port), DATA_DIR: dir, DOTENV_CONFIG_QUIET: 'true' };
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')],
    { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', data => { log += data; });
  child.stderr.on('data', data => { log += data; });
  try {
    if (invalid) {
      await new Promise(resolve => child.once('exit', resolve));
      assert.notEqual(child.exitCode, 0);
      assert.match(log, invalid);
      return;
    }
    let response;
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error(log);
      try { response = await fetch(`http://127.0.0.1:${port}/branding.js`); break; }
      catch { await new Promise(resolve => setTimeout(resolve, 50)); }
    }
    assert.ok(response, 'Server did not start: ' + log);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const script = await response.text();
    assert.ok(!script.includes('</script>'));
    const context = { window: {} };
    vm.runInNewContext(script, context);
    assert.equal(context.window.GalleryBrand.name, settings.GALLERY_NAME || 'the gallery');
    assert.equal(context.window.GalleryBrand.tagline, settings.GALLERY_TAGLINE || 'a museum of growing up');
    assert.equal(context.window.GalleryBrand.homeUrl, settings.GALLERY_HOME_URL || '');
  } finally {
    if (child.exitCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await exited;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

(async () => {
  await run({});
  await run({ GALLERY_NAME: 'Art </script> & "joy"', GALLERY_TAGLINE: 'Our little museum', GALLERY_HOME_URL: 'https://example.test/home' });
  await run({ GALLERY_HOME_URL: 'javascript:alert(1)' }, /GALLERY_HOME_URL/);
  await run({ GALLERY_HOME_URL: 'https://user:pass@example.test' }, /GALLERY_HOME_URL/);
  await run({ GALLERY_NAME: 'x'.repeat(41) }, /GALLERY_NAME/);
  console.log('PASS: branding defaults, custom values, safe serialization and configuration validation.');
})().catch(error => { console.error(error); process.exitCode = 1; });
