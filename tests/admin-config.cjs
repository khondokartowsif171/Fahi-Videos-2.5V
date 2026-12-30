// The admin settings and the n8n route: nobody without the admin login may read or change them, and no AI key leaves the server.
require('./register-typescript.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const Module = require('node:module');
const root = path.join(__dirname, '..');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (id, ...rest) { return resolve.call(this, id.startsWith('@/') ? path.join(root, id.slice(2)) : id, ...rest); };
process.env.AURA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fahi-admin-'));
process.env.GEMINI_API_KEY = 'fixture-server-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-service-key';

const calls = [];
const users = {
  'admin-jwt': { email: 'ceo@auraajenticai.cloud' },
  'user-jwt': { email: 'someone@example.com', user_metadata: { role: 'admin' } },
};
global.fetch = async (url, init = {}) => {
  url = String(url); calls.push({ url, init });
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
  if (url.includes('/auth/v1/user')) {
    const user = users[String(init.headers.Authorization).replace('Bearer ', '')];
    return user ? json(user) : json({}, 401);
  }
  if (url.includes('/rest/v1/')) return json([]);
  if (url.startsWith('https://n8n.example/')) return json({ text: 'from n8n' });
  throw new Error('unexpected call to ' + url);
};

const { NextRequest } = require('next/server');
const config = require('../app/api/admin/config/route.ts');
const generate = require('../app/api/gemini/generate/route.ts');
const req = (body, headers = {}, url = 'https://x.test/api') => new NextRequest(url, body ? { method: 'POST', body: JSON.stringify(body), headers } : { headers });
const save = { action: 'save_config', n8nWebhookUrl: 'https://n8n.example/hook', useN8n: true };

(async () => {
  for (const token of ['', 'Bearer user-jwt', 'Bearer wrong']) {
    for (const body of [save, { action: 'toggle_aura_approval', email: 'a@b.co' }])
      assert.equal((await config.POST(req(body, token ? { authorization: token } : {}))).status, 401);
    const seen = await (await config.GET(req(null, token ? { authorization: token } : {}))).json();
    assert.equal(seen.approvedEmails, undefined); assert.equal(seen.n8nWebhookUrl, undefined);
  }
  assert.equal((await (await config.POST(req({ action: 'request_aura_access', email: 'new@example.com' }))).json()).status, 'requested');

  assert.equal((await config.POST(req(save, { authorization: 'Bearer admin-jwt' }))).status, 200);
  const seen = await (await config.GET(req(null, { authorization: 'Bearer admin-jwt' }))).json();
  assert.equal(seen.n8nWebhookUrl, save.n8nWebhookUrl); assert.ok(seen.requestedEmails.includes('new@example.com'));

  // The access list is read and written with the server's own key only, never the public one.
  const list = calls.filter((c) => c.url.includes('/fahi_settings'));
  assert.ok(list.length > 0);
  for (const c of list) assert.equal(c.init.headers.apikey, 'fixture-service-key');

  calls.length = 0;
  const answer = await (await generate.POST(req({ task: 'script' }, { 'x-n8n-webhook-url': 'https://evil.example/', 'x-gemini-api-key': 'visitor-key' }))).json();
  assert.equal(answer.text, 'from n8n'); assert.equal(answer.via, 'n8n');
  assert.deepEqual(calls.map((c) => c.url), [save.n8nWebhookUrl]);
  assert.ok(!/fixture-server-key|visitor-key/.test(JSON.stringify(calls)));
  console.log('admin config and n8n route: ok');
})().catch((e) => { console.error(e); process.exit(1); });
