// Real authenticated Express pages, isolated synthetic data, and an installed browser via CDP.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const output = process.env.GALLERY_TEST_OUTPUT;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(read, label) {
  for (let i = 0; i < 160; i++) {
    const result = await read();
    if (result) return result;
    await sleep(50);
  }
  throw Error('Timed out: ' + label);
}
async function main() {
  const browserPath = process.env.BROWSER_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  assert.ok(fs.existsSync(browserPath), 'Set BROWSER_PATH to an already installed Chromium browser.');
  if (output) fs.mkdirSync(output, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-startup-'));
  const source = path.resolve(__dirname, '..', 'src', 'server.js');
  let server, browser, ws, db, log = '', sequence = 0, script, mode = {}, held = [], scenario = '';
  const pending = new Map(), checks = [], errors = [];
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  async function evaluate(code) {
    const result = await command('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  function check(name, passed) { checks.push({ scenario, name, pass: !!passed }); assert.ok(passed, scenario + ': ' + name); }
  async function capture(name) {
    const frame = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (output) fs.writeFileSync(path.join(output, name + '.png'), Buffer.from(frame.data, 'base64'));
    return frame.data;
  }
  async function release() {
    const requests = held; held = [];
    for (const request of requests) await intercept(request);
  }
  async function intercept(event) {
    const url = new URL(event.request.url), id = event.requestId;
    if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
      if (mode.fontHold) { held.push(event); return; }
      if (mode.fontCSS && url.hostname === 'fonts.googleapis.com') {
        await command('Fetch.fulfillRequest', { requestId: id, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/css' }], body: Buffer.from(mode.fontCSS).toString('base64') });
      } else await command('Fetch.failRequest', { requestId: id, errorReason: 'BlockedByClient' });
      return;
    }
    if (mode.hold === url.pathname) { held.push(event); return; }
    if (mode.fail === url.pathname) { await command('Fetch.failRequest', { requestId: id, errorReason: 'Failed' }); return; }
    if (mode.apiError && url.pathname === '/api/state') {
      await command('Fetch.fulfillRequest', { requestId: id, responseCode: 503, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from('{"error":"Synthetic connection failure. Try again."}').toString('base64') }); return;
    }
    if (mode.initFailure && url.pathname === '/intro-lab.js') {
      await command('Fetch.fulfillRequest', { requestId: id, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: Buffer.from('window.GalleryIntroLab=function(){throw new Error("Synthetic startup failure");};').toString('base64') }); return;
    }
    await command('Fetch.continueRequest', { requestId: id });
  }
  try {
    db = new Database(path.join(dir, 'gallery.db'));
    db.exec(fs.readFileSync(source, 'utf8').match(/db\.exec\(`([\s\S]*?)`\)/)[1]);
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('childName', 'Synthetic fixture');
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('birthdate', '');
    db.prepare('INSERT INTO user_preferences VALUES (?, ?)').run('fixturealpha', '#ba7890');
    const imageName = '000000000000000000000000.png';
    fs.mkdirSync(path.join(dir, 'uploads'));
    // Generate synthetic artwork without an image package or user media.
    function chunk(name, data) {
      const body = Buffer.concat([Buffer.from(name), data]), length = Buffer.alloc(4), crc = Buffer.alloc(4);
      let sum = 0xffffffff;
      for (const byte of body) { sum ^= byte; for (let bit = 0; bit < 8; bit++) sum = sum >>> 1 ^ (sum & 1 ? 0xedb88320 : 0); }
      length.writeUInt32BE(data.length); crc.writeUInt32BE((sum ^ 0xffffffff) >>> 0);
      return Buffer.concat([length, body, crc]);
    }
    const width = 160, height = 200, stride = width * 4 + 1;
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
    const pixels = Buffer.alloc(height * stride);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const sun = (x - 115) ** 2 + (y - 45) ** 2 < 21 ** 2;
      const hill = y > 135 + 18 * Math.sin(x / 32);
      const color = sun ? [255, 207, 100] : hill ? [114, 166, 132] : [182, 220, 226];
      const offset = y * stride + 1 + x * 4;
      pixels[offset] = color[0]; pixels[offset + 1] = color[1]; pixels[offset + 2] = color[2]; pixels[offset + 3] = 255;
    }
    fs.writeFileSync(path.join(dir, 'uploads', imageName), Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', require('node:zlib').deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]));
    db.prepare('INSERT INTO pieces (id, title, kind, made_on, added_at, image, ar) VALUES (?, ?, ?, ?, ?, ?, ?)').run('abcdef00-0000-4000-8000-000000000000', 'Synthetic paper', 'paper', '2026-01-01', 1, imageName, .8);
    db.close(); db = null;
    const listener = net.createServer();
    await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
    const port = listener.address().port;
    await new Promise(resolve => listener.close(resolve));
    const origin = `http://127.0.0.1:${port}`, password = crypto.randomBytes(16).toString('hex');
    server = spawn(process.execPath, [source], {
      cwd: dir, stdio: ['ignore', 'pipe', 'pipe'], env: {
        ...process.env, PORT: String(port), DATA_DIR: dir, COOKIE_INSECURE: '1',
        SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
        AUTH_USERS: `FixtureAlpha:${bcrypt.hashSync(password, 4)}`, DOTENV_CONFIG_QUIET: 'true',
        GALLERY_NAME: 'the Creative Corner', GALLERY_TAGLINE: 'Small wonders', GALLERY_HOME_URL: 'https://example.test/'
      }
    });
    server.stdout.on('data', value => log += value); server.stderr.on('data', value => log += value);
    await until(async () => {
      if (server.exitCode !== null) throw Error(log);
      try { return (await fetch(origin + '/health')).ok; } catch { return false; }
    }, 'synthetic Express readiness');
    const login = await fetch(origin + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'FixtureAlpha', password }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const profile = path.join(dir, 'browser');
    browser = spawn(browserPath, ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
    const active = path.join(profile, 'DevToolsActivePort');
    await until(() => fs.existsSync(active), 'browser CDP port');
    const cdpPort = fs.readFileSync(active, 'utf8').split('\n')[0];
    const targets = await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then(value => value.json());
    ws = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    ws.onmessage = ({ data }) => {
      const event = JSON.parse(data);
      if (event.method === 'Fetch.requestPaused') intercept(event.params).catch(error => errors.push(error));
      const call = pending.get(event.id);
      if (call) { pending.delete(event.id); event.error ? call.reject(Error(JSON.stringify(event.error))) : call.resolve(event.result); }
    };
    await command('Page.enable'); await command('Network.enable');
    await command('Network.setCacheDisabled', { cacheDisabled: true });
    await command('Network.setCookie', { name: 'gallery.sid', value: cookie.slice(cookie.indexOf('=') + 1), url: origin });
    await command('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    async function navigate(name, options = {}) {
      scenario = name;
      mode = options;
      await command('Page.navigate', { url: 'about:blank' });
      await until(() => evaluate('return location.href==="about:blank"'), 'blank document committed');
      await release();
      if (script) await command('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
      script = (await command('Page.addScriptToEvaluateOnNewDocument', { source: `
        sessionStorage.${options.seen ? 'setItem("gallery.intro.seen.v1","1")' : 'clear()'};
        window.startupFrames=[]; window.startupErrors=[];
        addEventListener("error",event=>{if(event.target===window)startupErrors.push(event.message)},true);
        function sample(){
          const panel=document.querySelector("#loadState"),cover=document.querySelector("#startupSurface"),intro=document.querySelector("#museumIntro");
          if(panel){
            const style=getComputedStyle(panel);
            startupFrames.push({at:performance.now(),opacity:Number(style.opacity),ready:!!window.galleryStartup?.ready,color:getComputedStyle(document.documentElement).getPropertyValue("--fridge-base").trim(),
              loading:!panel.hidden&&style.opacity!=="0"&&style.visibility!=="hidden",
              cover:!!cover&&!cover.hidden,intro:!!intro&&!intro.hidden});
          }
          if(performance.now()<12000)requestAnimationFrame(sample);
        } requestAnimationFrame(sample);
      ` })).identifier;
      await command('Emulation.setDeviceMetricsOverride', { width: options.phone ? 390 : 1280, height: options.phone ? 844 : 720, deviceScaleFactor: 1, mobile: !!options.phone });
      await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: options.dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: options.reduced ? 'reduce' : 'no-preference' }] });
      await command('Emulation.setScriptExecutionDisabled', { value: !!options.noJS });
      await command('Page.navigate', { url: origin + '/?startup=' + name + (options.lab ? '&animationLab=1' : '') + (options.grid ? '#grid' : '') });
      await until(() => evaluate(`return location.search.includes(${JSON.stringify('startup=' + name)})&&!!document.querySelector("#loadState")`), 'new gallery document parsed');
    }
    const ready = () => until(() => evaluate('return document.querySelector("#loadState").hidden'), 'gallery ready');
    const snapshot = () => evaluate(`return {frames:startupFrames,errors:startupErrors,meta:document.querySelector('meta[name="theme-color"]').content,
      loading:!document.querySelector('#loadState').hidden,heading:document.querySelector('#loadHeading').textContent,
      retry:!document.querySelector('#retry').hidden,intro:!!document.querySelector('#museumIntro')&&!document.querySelector('#museumIntro').hidden,
      source:window.galleryIntro?window.galleryIntro.snapshot():null};`);
    async function color(value) {
      const response = await fetch(origin + '/api/preferences', { method: 'PUT', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ fridgeColor: value }) });
      assert.equal(response.status, 200);
    }
    await navigate('cold-custom', { hold: '/enamel.js' });
    await until(() => evaluate('return startupFrames.length>2'), 'real early animation frames');
    const first = await snapshot(), before = await capture('custom-first-paint');
    check('pre-module paint matches account color', first.meta === '#ba7890' && first.frames.every(frame => frame.color === '#ba7890'));
    check('no transient loading panel in first frames', first.frames.every(frame => !frame.loading));
    const tree = await command('Accessibility.getFullAXTree');
    check('loading status is accessible before visual feedback', tree.nodes.some(node => node.role?.value === 'status') && tree.nodes.some(node => node.name?.value === 'Loading the gallery'));
    check('hidden loading action cannot receive keyboard focus', await evaluate('return getComputedStyle(document.querySelector("#loadState")).opacity!=="0"||getComputedStyle(document.querySelector("#reloadGallery")).visibility==="hidden"'));
    mode.hold = null; await release(); await ready();
    await until(() => evaluate('return !!document.querySelector("#museumIntro")&&!document.querySelector("#museumIntro").hidden'), 'automatic introduction');
    const during = await capture('custom-intro-handoff');
    const pixelsEqual = await evaluate(`
      async function pixels(data) {
        const image=await createImageBitmap(await(await fetch("data:image/png;base64,"+data)).blob());
        const canvas=document.createElement("canvas");canvas.width=image.width;canvas.height=image.height;
        const context=canvas.getContext("2d");context.drawImage(image,0,0);
        return Array.from(context.getImageData(900,130,100,100).data);
      }
      const a=await pixels(${JSON.stringify(before)}),b=await pixels(${JSON.stringify(during)});
      return a.every((value,i)=>value===b[i]);`);
    check('first enamel and opening-beat pixels are identical', pixelsEqual);
    check('default total remains 3740ms', await evaluate('return GalleryIntro.duration(GalleryIntro.defaults)===3740'));
    check('real protected image can decode', await evaluate('await document.querySelector(".art img").decode(); return true'));
    await sleep(3900);
    check('automatic intro finishes with no startup cover', await evaluate('return document.querySelector("#museumIntro").hidden&&document.querySelector("#startupSurface").hidden'));
    if (output) {
      await evaluate('const art=document.querySelector(".art");art.style.transition="none";art.style.left="40%";art.style.top="16%";');
      await capture('gallery-desktop');
    }
    check('custom name and tagline appear throughout the gallery', await evaluate('return document.title==="the Creative Corner | Small wonders"&&document.querySelector("#title").textContent==="the Creative Corner"&&document.querySelector("#galleryTagline").textContent==="Small wonders"&&document.querySelector(".museum-wordmark").getAttribute("aria-label")==="the Creative Corner"&&Array.from(document.querySelectorAll(".museum-letter")).map(e=>e.textContent).join("")==="Creative Corner"'));
    check('desktop home link is keyboard reachable', await evaluate('const a=document.querySelector("#homeLink");a.focus();return document.activeElement===a&&a.href==="https://example.test/"&&!a.target&&a.getBoundingClientRect().width>=44'));
    await navigate('fast-api');
    await ready();
    const fast = await snapshot();
    if (output) fs.writeFileSync(path.join(output, 'fast-frames.json'), JSON.stringify({ ...fast, resources: await evaluate('return performance.getEntriesByType("resource").map(resource=>({name:new URL(resource.name).pathname,start:resource.startTime,duration:resource.duration}))') }, null, 2));
    // Shared machines can make an otherwise unthrottled cold start genuinely slow.
    check('unthrottled startup never paints premature loading feedback', !fast.frames.some(frame => frame.loading && frame.at < 800));
    async function pauseLoadingAt(time) {
      await until(() => held.some(request => new URL(request.request.url).pathname === '/api/state'), 'held real state request');
      return evaluate(`
        const panel=document.querySelector("#loadState");
        window.thresholdAnimation=panel.getAnimations().find(animation=>animation.animationName==="loading-feedback");
        panel.getAnimations({subtree:true}).forEach(animation=>{animation.pause();animation.currentTime=${time}});
        return {opacity:Number(getComputedStyle(panel).opacity),timing:thresholdAnimation.effect.getTiming(),
          color:getComputedStyle(document.documentElement).getPropertyValue("--fridge-base").trim()};`);
    }
    for (const time of [750, 800, 850, 1000]) {
      await navigate('ready-at-' + time, { hold: '/api/state', lab: true, phone: time === 1000 });
      const beforeReady = await pauseLoadingAt(time);
      check('exact delayed fade timing at ' + time, beforeReady.timing.delay === 800 && beforeReady.timing.duration === 240 && Math.abs(beforeReady.opacity - Math.max(0, Math.min(1, (time - 800) / 240))) < .001);
      await evaluate(`
        window.thresholdReady=null;
        const panel=document.querySelector("#loadState");
        const observer=new MutationObserver(()=>{
          if(!galleryStartup.ready)return;
          window.thresholdReady={opacity:Number(getComputedStyle(panel).opacity),hidden:panel.hidden,inert:panel.inert,
            aria:panel.getAttribute("aria-hidden"),intro:!document.querySelector("#museumIntro").hidden,
            animations:panel.getAnimations().map(animation=>({type:animation.constructor.name,timing:animation.effect.getTiming()})),
            cancelled:thresholdAnimation.playState==="idle"};
          observer.disconnect();
        });observer.observe(panel,{attributes:true});`);
      if (time >= 850) {
        check('status fits unobscured lab preview at ' + time, await evaluate('const panel=document.querySelector("#loadState").getBoundingClientRect(),lab=document.querySelector("#introLab").getBoundingClientRect();return panel.left>=0&&panel.right<=innerWidth&&(innerWidth<=800?panel.bottom<=lab.top:panel.right<=lab.left)'));
        await capture(time === 1000 ? 'status-during-entrance-phone' : 'status-during-entrance-wide');
      }
      mode.hold = null; await release();
      const atReady = await until(() => evaluate('return window.thresholdReady'), 'immediate readiness handoff');
      check('gallery/intro starts without waiting at ' + time, atReady.intro && atReady.inert && atReady.aria === 'true' && atReady.cancelled);
      if (time <= 800) check('pending appearance cancelled completely at ' + time, atReady.hidden && atReady.animations.length === 0);
      else {
        check('exit starts at current opacity, not full opacity at ' + time, !atReady.hidden && atReady.opacity <= beforeReady.opacity + .001 && atReady.animations.some(animation => animation.timing.duration === 120));
      }
      await ready(); await sleep(180);
      check('no stale reappearance or animations at ' + time, await evaluate('return document.querySelector("#loadState").hidden&&document.querySelector("#loadState").getAnimations({subtree:true}).length===0'));
      check('chosen enamel never changes at ' + time, (await snapshot()).frames.every(frame => frame.color === beforeReady.color));
    }
    await navigate('focused-loading-action', { hold: '/api/state' });
    await pauseLoadingAt(1100);
    for (let i = 0; i < 6; i++) {
      if (await evaluate('return document.activeElement===document.querySelector("#reloadGallery")')) break;
      await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    }
    check('native keyboard reaches visible loading recovery', await evaluate('return document.activeElement===document.querySelector("#reloadGallery")'));
    mode.hold = null; await release(); await ready();
    check('readiness restores keyboard focus without a late intro', await evaluate('return document.activeElement.classList.contains("art")&&document.querySelector("#museumIntro").hidden'));
    await navigate('error-during-fade', { hold: '/api/state', apiError: true });
    await pauseLoadingAt(850);
    mode.hold = null; await release();
    await until(() => evaluate('return !document.querySelector("#retry").hidden'), 'threshold error recovery');
    check('error bypasses pending fade immediately', await evaluate('const panel=document.querySelector("#loadState"); return !panel.hidden&&!panel.inert&&getComputedStyle(panel).opacity==="1"&&!panel.classList.contains("is-loading")&&panel.getAnimations().length===0'));
    await navigate('reduced-loading', { hold: '/api/state', reduced: true });
    await sleep(1000);
    check('reduced motion skips entrance fade', await evaluate('const style=getComputedStyle(document.querySelector("#loadState")); return style.animationDuration==="0s"&&style.opacity==="1"'));
    mode.hold = null; await release(); await ready();
    check('reduced motion skips exit fade and intro with no stale animations', await evaluate('return document.querySelector("#museumIntro").hidden&&document.querySelector("#loadState").getAnimations({subtree:true}).length===0'));
    await navigate('slow-image', { hold: '/files/' + imageName, lab: true });
    await ready();
    check('slow image does not delay data readiness', await evaluate('return !document.querySelector("#upBtn").disabled&&!document.querySelector(".art img").complete'));
    await evaluate('window.galleryIntro.seek(3740)');
    mode.hold = null; await release();
    check('late real image recovers after handoff', await evaluate('await document.querySelector(".art img").decode(); return true'));
    await navigate('slow-api', { hold: '/api/state', phone: true, dark: true });
    await sleep(1100);
    const slow = await snapshot();
    check('real slow load shows feedback promptly', slow.frames.some(frame => frame.loading) && !slow.intro);
    const accessibility = await command('Accessibility.getFullAXTree');
    check('loading status remains accessible', accessibility.nodes.some(node => node.role?.value === 'status') && accessibility.nodes.some(node => node.name?.value === 'Loading the gallery'));
    check('native reload has a mobile-sized touch target', await evaluate('return document.querySelector("#reloadGallery").getBoundingClientRect().height>=44'));
    await capture('phone-slow-loading');
    mode.hold = null; await release(); await ready();
    check('mobile home link fits the toolbar and has a touch target', await evaluate('const a=document.querySelector("#homeLink"),r=a.getBoundingClientRect();return a.href==="https://example.test/"&&r.width>=44&&r.height>=44&&r.right<=innerWidth'));
    check('custom title fits a phone screen', await evaluate('const r=document.querySelector(".museum-wordmark").getBoundingClientRect();return r.left>=0&&r.right<=innerWidth'));
    await capture('phone-intro-handoff');
    await navigate('early-interaction', { hold: '/enamel.js' });
    await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    mode.hold = null; await release(); await ready();
    check('interaction before modules load prevents a late intro', !(await snapshot()).intro);
    await navigate('server-error', { apiError: true });
    await until(() => evaluate('return !document.querySelector("#retry").hidden'), 'visible error');
    check('error is immediate and never covered by intro', (await snapshot()).heading.includes('load the gallery') && !(await snapshot()).intro);
    await capture('load-error');
    mode.apiError = false; await evaluate('document.querySelector("#retry").click()'); await ready();
    check('retry recovers after a real request failure', !(await snapshot()).loading);
    await navigate('module-failure', { fail: '/enamel.js' });
    await until(() => evaluate('return !document.querySelector("#retry").hidden'), 'module failure feedback');
    check('required module failure offers reload, not an invisible app', await evaluate('return !document.querySelector("#reloadGallery").hidden&&!document.querySelector("#museumIntro")?.matches(":not([hidden])")&&getComputedStyle(document.querySelector("#loadState")).opacity==="1"'));
    await navigate('inline-init-failure', { initFailure: true });
    await until(() => evaluate('return document.querySelector("#loadHeading").textContent==="Could not start the gallery"'), 'initialization exception fallback');
    check('uncaught startup exception has immediate native recovery', await evaluate('return getComputedStyle(document.querySelector("#loadState")).opacity==="1"&&document.querySelector("#startupSurface").hidden&&startupErrors.includes("Uncaught Error: Synthetic startup failure")'));
    await navigate('optional-intro-failure', { fail: '/intro.js' }); await ready();
    check('optional intro failure leaves gallery usable', await evaluate('return !document.querySelector("#upBtn").disabled&&document.querySelector("#startupSurface").hidden'));
    await navigate('intro-styles-failure', { fail: '/intro.css' }); await ready();
    check('missing intro styles never cover usable gallery', await evaluate('return document.querySelector("#museumIntro").hidden&&document.querySelector("#startupSurface").hidden'));
    await navigate('cold-fonts', { fontHold: true, lab: true });
    await ready();
    check('font stylesheet does not block first paint or startup', (await snapshot()).frames.length > 0 && (await snapshot()).intro);
    check('cold run pins title and tagline to same fallback', await evaluate('return document.querySelector(".museum-wordmark").style.fontFamily===document.querySelector(".museum-tagline").style.fontFamily'));
    await evaluate('window.galleryIntro.seek(2100)');
    await capture('cold-fonts-intro');
    mode.fontHold = false; mode.fontCSS = '@font-face{font-family:"Hanken Grotesk";src:local("Segoe UI");font-weight:100 900}';
    await release();
    await until(() => evaluate('return document.querySelector("#galleryFonts").media==="all"'), 'late stylesheet load');
    await evaluate('await document.fonts.ready; await new Promise(resolve=>requestAnimationFrame(resolve));');
    check('late font does not swap into active title or tagline', await evaluate('return window.galleryIntro.snapshot().font==="system fallback"&&document.querySelector(".museum-wordmark").style.fontFamily===document.querySelector(".museum-tagline").style.fontFamily&&!document.querySelector(".museum-wordmark").style.fontFamily.includes("Hanken")'));
    check('next replay can use newly ready font', await evaluate('window.galleryIntro.replay({allowMotion:false}); window.galleryIntro.pause(); return window.galleryIntro.snapshot().font==="Hanken Grotesk"'));
    for (const position of [2100, 0, 1100, 3740]) {
      const frame = await evaluate(`const result=window.galleryIntro.seek(${position}); return {ok:result.ok,time:window.galleryIntro.snapshot().time};`);
      check('deterministic bidirectional seek ' + position, frame.ok && frame.time === position);
    }
    await evaluate('window.galleryIntro.replay({allowMotion:false})');
    await command('Input.dispatchMouseEvent', { type: 'mousePressed', x: 700, y: 200, button: 'left', clickCount: 1 });
    await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 700, y: 200, button: 'left', clickCount: 1 });
    check('immediate skip still cancels opening beat', !(await snapshot()).intro);
    for (const [value, name, dark] of [['#a3d4c4', 'mint', false], ['#39454b', 'charcoal', true]]) {
      await color(value);
      await navigate(name, { reduced: true, dark, phone: dark, hold: '/api/state' });
      await until(() => evaluate('return startupFrames.length>2'), 'early color frames');
      check('account color is correct before API data', (await snapshot()).frames.every(frame => frame.color === value));
      mode.hold = null; await release(); await ready();
      check('reduced motion skips cover plus entire intro', !(await snapshot()).intro);
    }
    await navigate('seen-tab', { seen: true }); await ready();
    check('once-per-tab gate remains intact', !(await snapshot()).intro);
    await navigate('grid-link', { grid: true }); await ready();
    check('grid deep link never starts intro', await evaluate('return document.body.dataset.room==="grid"&&document.querySelector("#museumIntro").hidden'));
    await navigate('no-javascript', { noJS: true });
    await sleep(400);
    // CDP Runtime evaluation remains available while page scripts are disabled.
    check('no-script fallback is visible and actionable', await evaluate('return document.querySelector("#loadState noscript").textContent.includes("JavaScript")&&getComputedStyle(document.querySelector("#loadState")).opacity==="1"&&!!document.querySelector("#reloadGallery").href'));
    await command('Emulation.setScriptExecutionDisabled', { value: false });
    await navigate('expired-session', { hold: '/api/state' });
    await until(() => held.length > 0, 'state request held before actual logout');
    const logout = await fetch(origin + '/auth/logout', { method: 'POST', headers: { Cookie: cookie } });
    assert.equal(logout.status, 200);
    mode.hold = null; await release();
    await until(() => evaluate('return !!document.querySelector(\'input[type="password"]\')'), 'actual signed-out login');
    check('expired auth is presented as login, not hidden by intro', await evaluate('return !document.querySelector("#museumIntro")&&!document.querySelector("#accountEnamel")'));
    check('sign-in uses the same custom name and tagline', await evaluate('return document.title==="Sign in · the Creative Corner"&&document.querySelector("#galleryName").textContent==="the Creative Corner"&&document.querySelector("#galleryTagline").textContent==="Small wonders"'));
    assert.deepEqual(errors, []);
  } finally {
    if (output) fs.writeFileSync(path.join(output, 'checks.json'), JSON.stringify(checks, null, 2));
    console.log(JSON.stringify({ checks: checks.length, failed: checks.filter(item => !item.pass) }, null, 2));
    if (ws?.readyState === WebSocket.OPEN) {
      try { await command('Browser.close'); } catch (error) { console.error('Browser close:', error.message); }
      ws.close();
    }
    for (const child of [browser, server]) if (child && child.exitCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve)); child.kill(); await exited;
    }
    if (db?.open) db.close();
    for (let i = 0; i < 20; i++) {
      try { fs.rmSync(dir, { recursive: true, force: true }); break; }
      catch (error) { if (i === 19) throw error; await sleep(100); }
    }
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
