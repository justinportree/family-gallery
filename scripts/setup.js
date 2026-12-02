const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const readline = require('node:readline');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');

const configPath = path.join(process.cwd(), '.env');

function envLine(key, value) {
  for (const candidate of [value, `'${value}'`, `"${value}"`, `\`${value}\``]) {
    const line = `${key}=${candidate}`;
    if (dotenv.parse(line)[key] === value) return line;
  }
  throw new Error('This value contains a combination of characters that cannot be saved safely. Try a simpler value.');
}

async function main() {
  if (fs.existsSync(configPath)) {
    throw new Error('.env already exists. Setup will not overwrite it; see the README for how to update your settings.');
  }

  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('SIGINT', () => rl.close());
  const lines = rl[Symbol.asyncIterator]();
  async function ask(prompt, fallback, check) {
    while (true) {
      process.stdout.write(`${prompt} [${fallback}]: `);
      const next = await lines.next();
      if (next.done) throw new Error('Setup cancelled; no configuration was saved.');
      const value = next.value.trim() || fallback;
      const error = check(value);
      if (!error) return value;
      console.error(error);
    }
  }

  try {
    console.log('Welcome to Gallery! Press Enter to accept each suggested value.');
    const textCheck = (key, max) => value => {
      if (Array.from(value).length > max || /[\x00-\x1f\x7f]/.test(value)) return `Use a single line of at most ${max} characters.`;
      try { envLine(key, value); } catch (error) { return error.message; }
      return '';
    };
    const name = await ask('Gallery name', 'the gallery', textCheck('GALLERY_NAME', 40));
    const tagline = await ask('Tagline', 'a museum of growing up', textCheck('GALLERY_TAGLINE', 100));
    const username = await ask('Sign-in username', 'admin', value =>
      /^[A-Za-z0-9_-]{1,32}$/.test(value) ? '' : 'Use 1–32 letters, numbers, underscores, or hyphens.');
    const password = crypto.randomBytes(18).toString('base64url');
    const hash = await bcrypt.hash(password, 12);
    const secret = crypto.randomBytes(32).toString('hex');
    const content = [
      '# Local gallery configuration. Keep this file private.',
      envLine('GALLERY_NAME', name),
      envLine('GALLERY_TAGLINE', tagline),
      'GALLERY_HOME_URL=',
      envLine('AUTH_USERS', `${username}:${hash}`),
      `SESSION_SECRET=${secret}`,
      'PORT=3200',
      '# Local HTTP only. Remove before using HTTPS.',
      'COOKIE_INSECURE=1',
      ''
    ].join('\n');
    try {
      fs.writeFileSync(configPath, content, { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (error.code === 'EEXIST') throw new Error('.env already exists. Setup will not overwrite it.');
      throw new Error(`Could not save .env: ${error.message}`);
    }
    console.log('\nSetup complete. Save these sign-in details in a password manager:');
    console.log(`Username: ${username}`);
    console.log(`Password: ${password}`);
    console.log('The password is shown only once. Keep it and your .env file private.');
    console.log('Run npm start, then open http://127.0.0.1:3200.');
  } finally {
    rl.close();
  }
}

main().catch(error => {
  console.error(`Setup: ${error.message}`);
  process.exitCode = 1;
});
