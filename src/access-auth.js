function accessConfig(env, users) {
  const mode = env.AUTH_MODE || 'legacy';
  if (mode === 'legacy') return null;
  if (mode !== 'access') throw new Error('AUTH_MODE must be legacy or access');

  const issuer = env.CF_ACCESS_ISSUER;
  let url;
  try { url = new URL(issuer); } catch { throw new Error('Invalid CF_ACCESS_ISSUER'); }
  if (url.protocol !== 'https:' || !/^[a-z0-9][a-z0-9-]*\.cloudflareaccess\.com$/.test(url.hostname) ||
      issuer !== url.origin || url.port || url.username || url.password) {
    throw new Error('CF_ACCESS_ISSUER must be the exact HTTPS Cloudflare Access team origin');
  }
  const audience = env.CF_ACCESS_AUDIENCE;
  if (!audience || audience.trim() !== audience || /\s/.test(audience)) throw new Error('Invalid CF_ACCESS_AUDIENCE');
  const appOrigin = env.CF_ACCESS_APP_ORIGIN;
  let appUrl;
  try { appUrl = new URL(appOrigin); } catch { throw new Error('Invalid CF_ACCESS_APP_ORIGIN'); }
  if (appUrl.protocol !== 'https:' || appOrigin !== appUrl.origin || appUrl.username || appUrl.password) {
    throw new Error('CF_ACCESS_APP_ORIGIN must be the exact HTTPS application origin');
  }
  let configured;
  try { configured = JSON.parse(env.CF_ACCESS_EMAIL_MAP); } catch { throw new Error('Invalid CF_ACCESS_EMAIL_MAP'); }
  if (!configured || typeof configured !== 'object' || Array.isArray(configured) || !Object.keys(configured).length) {
    throw new Error('CF_ACCESS_EMAIL_MAP must be a non-empty JSON object');
  }
  const accounts = new Map();
  for (const user of users) {
    const key = user.name.toLowerCase();
    if (accounts.has(key)) throw new Error('AUTH_USERS contains duplicate account names');
    accounts.set(key, user.name);
  }
  const mapping = new Map();
  for (const [email, account] of Object.entries(configured)) {
    const normalized = email.toLowerCase();
    if (email.trim() !== email || !/^[^\s@]+@[^\s@]+$/.test(email) || mapping.has(normalized) ||
        typeof account !== 'string' || account.trim() !== account || !accounts.has(account.toLowerCase())) {
      throw new Error('CF_ACCESS_EMAIL_MAP contains an invalid email or unknown account');
    }
    mapping.set(normalized, accounts.get(account.toLowerCase()));
  }
  return { issuer, audience, appOrigin, mapping };
}

function createAccessVerifier(config) {
  const ready = import('jose').then(({ createRemoteJWKSet, jwtVerify }) => ({
    jwtVerify,
    jwks: createRemoteJWKSet(new URL('/cdn-cgi/access/certs', config.issuer)),
  }));
  return async (token) => {
    if (typeof token !== 'string' || !token) throw new Error('Missing Access assertion');
    const { jwtVerify, jwks } = await ready;
    const { payload } = await jwtVerify(token, jwks, {
      issuer: config.issuer, audience: config.audience, algorithms: ['RS256'], requiredClaims: ['exp'],
    });
    if (typeof payload.email !== 'string') throw new Error('Missing Access email');
    const user = config.mapping.get(payload.email.toLowerCase());
    if (!user) throw new Error('Unmapped Access email');
    return user;
  };
}

module.exports = { accessConfig, createAccessVerifier };
