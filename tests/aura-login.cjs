// One login with the Aura CRM, and handing a finished video to it.
require('./register-typescript.cjs');
const assert = require('node:assert/strict');
const Module = require('node:module'), path = require('node:path');
const { whoIsSignedIn, renewLogin } = require('../lib/aura-login.ts');

const token = 'a'.repeat(20) + '.b.c';
const req = (headers, method = 'GET') => new Request('https://fahi.test/api/account', { method, headers });
const answer = (status, body) => async () => Response.json(body, { status });

(async () => {
  let asked = 0;
  assert.equal((await whoIsSignedIn(req({}), async () => { asked++; })).status, 401);
  assert.equal(asked, 0, 'no cookie, no question');
  let sent;
  const ok = await whoIsSignedIn(req({ cookie: `x=1; aura_access=${token}` }), async (url, init) => { sent = init.headers.Authorization; return Response.json({ user: { id: 'u1', email: 'a@b.c', name: 'A', role: 'client', isActive: true } }); });
  assert.equal(sent, 'Bearer ' + token);
  assert.deepEqual(await ok.json(), { user: { id: 'u1', email: 'a@b.c', name: 'A' } });
  assert.equal((await whoIsSignedIn(req({ cookie: `aura_access=${token}` }), answer(200, { user: { id: 'u', email: 'a@b.c', isActive: false } }))).status, 401);
  assert.equal((await whoIsSignedIn(req({ cookie: `aura_access=${token}` }), answer(500, {}))).status, 503, 'a sick login service signs nobody out');

  const cookies = async () => { const h = new Headers(); h.append('Set-Cookie', 'aura_access=n; Path=/'); h.append('Set-Cookie', 'aura_refresh=m; Path=/api/auth/refresh'); h.append('Set-Cookie', 'other=1'); return new Response('{}', { headers: h }); };
  const fresh = await renewLogin(req({ cookie: `aura_refresh=${token}`, origin: 'https://fahi.test', host: 'fahi.test' }, 'POST'), cookies);
  assert.equal(fresh.status, 200); assert.equal(fresh.headers.getSetCookie().length, 2);
  assert.equal((await renewLogin(req({ cookie: `aura_refresh=${token}`, origin: 'https://evil.test', host: 'fahi.test' }, 'POST'), cookies)).status, 403);

  const resolve = Module._resolveFilename;
  Module._resolveFilename = function (id, ...rest) { return id.startsWith('@/') ? resolve.call(this, path.join(__dirname, '..', id.slice(2)), ...rest) : resolve.call(this, id, ...rest); };
  const { nextUser, sendVideoToCrm, followAuraLogin, CRM_ORIGIN } = require('../lib/aura-crm.ts');
  const aura = { id: 'u1', email: 'Shop@X.com', name: '' };
  assert.deepEqual(nextUser(null, aura), { id: 'u1', email: 'shop@x.com', name: 'shop', provider: 'aura' });
  const own = { id: 's', email: 's@x.com', name: 'S', provider: 'supabase' };
  assert.equal(nextUser(own, aura), own, "a person's own Fahi login stays");
  assert.equal(nextUser(own, null), own);
  assert.equal(nextUser(nextUser(null, aura), null), null, 'signed out of Aura, signed out here');

  // A small browser: the CRM page is around us.
  const listeners = new Set(), store = new Map(), posted = [];
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const crm = { postMessage: (data, origin) => posted.push([data, origin]) };
  global.window = { parent: crm, addEventListener: (t, f) => t === 'message' && listeners.add(f), removeEventListener: (t, f) => listeners.delete(f), dispatchEvent() {} };
  global.localStorage = global.sessionStorage = storage;
  global.CustomEvent ??= class {}; global.location = { origin: 'https://fahi.test', ancestorOrigins: [CRM_ORIGIN] };
  global.document = { referrer: '' };
  const say = (data, origin = CRM_ORIGIN, source = crm) => [...listeners].forEach((f) => f({ data, origin, source }));
  const signed = () => JSON.parse(store.get('fahi_auth_session_v1') || 'null');

  const stop = followAuraLogin();
  assert.deepEqual(posted.shift(), [{ type: 'fahi:hello' }, CRM_ORIGIN]);
  say({ type: 'aura:account', user: aura }, 'https://evil.test'); assert.equal(signed(), null, 'only the CRM page may say who it is');
  say({ type: 'aura:account', user: aura }, CRM_ORIGIN, {}); assert.equal(signed(), null);
  say({ type: 'aura:account', user: aura }); assert.equal(signed().email, 'shop@x.com');
  stop(); assert.equal(listeners.size, 0);

  const file = new File(['x'], 'v.mp4', { type: 'video/mp4' }), done = sendVideoToCrm(file);
  assert.equal(posted[0][0].file, file); assert.equal(posted[0][1], CRM_ORIGIN);
  say({ type: 'aura:video-received' }); await done; assert.equal(listeners.size, 0);
  console.log('aura login: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
