// Smoke test: exercises the api handlers in-process (Blob falls back to /tmp JSON).
// Run: node test-local.js
'use strict';
const assert = require('assert');
function mockReq(method, body, headers = {}) {
  const listeners = {};
  return { method, headers, query: {}, body, on(ev, fn) { listeners[ev] = fn; }, _emit() { if (listeners.data) listeners.data(JSON.stringify(body || {})); if (listeners.end) listeners.end(); } };
}
// The handlers use req.body when present, so mock res simply.
function mockRes() {
  const r = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, body: '' };
  r.end = (b) => { r.body = b; };
  return r;
}
async function call(handler, method, body, headers = {}) {
  const req = mockReq(method, body, headers); const res = mockRes();
  await handler(req, res);
  return JSON.parse(res.body || '{}');
}
(async () => {
  const fs = require('fs'); try { fs.unlinkSync('/tmp/sarahah-data.json'); } catch (e) {}
  const register = require('./api/register.js');
  const login = require('./api/login.js');
  const settings = require('./api/settings.js');
  const send = require('./api/send.js');
  const inbox = require('./api/inbox.js');
  const admin = require('./api/admin.js');
  const r1 = await call(register, 'POST', { username: 'ggfty', displayName: 'Ggfty', password: 'secret123' });
  assert(r1.ok && r1.user.role === 'admin', 'first user must be admin: ' + JSON.stringify(r1));
  const token = r1.token;
  const r2 = await call(register, 'POST', { username: 'sara', displayName: 'سارة', password: 'secret123' });
  assert(r2.ok && r2.user.role === 'user', 'second user must be user');
  const bad = await call(register, 'POST', { username: 'ggfty', password: 'x' });
  assert(bad.error, 'duplicate username must fail');
  const l = await call(login, 'POST', { username: 'sara', password: 'secret123' });
  assert(l.ok, 'login must work');
  const s = await call(send, 'POST', { to: 'ggfty', text: 'رسالة تجريبية', type: 'صراحة', clientInfo: { source: 'whatsapp', deviceType: 'موبايل', browser: 'Chrome', os: 'Android', language: 'ar', timezone: 'Africa/Cairo', screen: '360x800' } }, { 'user-agent': 'Mozilla/5.0 (Linux; Android 13) Chrome/120.0', 'x-forwarded-for': '8.8.8.8' });
  assert(s.ok, 'send must work: ' + JSON.stringify(s));
  const visit = require('./api/visit.js');
  const adminAction = require('./api/admin-action.js');
  const v1 = await call(visit, 'POST', { to: 'ggfty', clientInfo: { source: 'facebook', deviceType: 'كمبيوتر', browser: 'Firefox', os: 'Windows', language: 'en', timezone: 'Europe/London', screen: '1920x1080' } }, { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Firefox/130.0', 'x-forwarded-for': '1.1.1.1' });
  assert(v1.ok, 'visit must work: ' + JSON.stringify(v1));
  const vBad = await call(visit, 'POST', { to: 'nobody', clientInfo: {} }, {});
  assert(vBad.error, 'visit to unknown user must fail');
  const admV = await call(admin, 'GET', {}, { authorization: 'Bearer ' + token });
  assert(admV.ok && admV.visits.length === 1, 'admin must see 1 visit');
  assert(admV.visits[0].senderInfo && admV.visits[0].senderInfo.source === 'facebook', 'admin visit source must be facebook');
  assert(admV.stats.visits === 1, 'admin stats must count visits');
  const delV = await call(adminAction, 'POST', { action: 'delete-visit', id: v1.id }, { authorization: 'Bearer ' + token });
  assert(delV.ok, 'delete-visit must work');
  const admV2 = await call(admin, 'GET', {}, { authorization: 'Bearer ' + token });
  assert(admV2.visits.length === 0, 'visit must be deleted');
  const inboxRes = await call(inbox, 'GET', {}, { authorization: 'Bearer ' + token });
  assert(inboxRes.ok && inboxRes.messages.length === 1, 'inbox must have 1 message');
  assert(inboxRes.messages[0].sender === 'مجهول', 'recipient must see anonymous only');
  assert(!('senderInfo' in inboxRes.messages[0]), 'senderInfo must never leak to recipient');
  const adm = await call(admin, 'GET', {}, { authorization: 'Bearer ' + token });
  assert(adm.ok && adm.messages.length === 1, 'admin must see message');
  assert(adm.messages[0].senderInfo && adm.messages[0].senderInfo.source === 'whatsapp', 'admin senderInfo source must be whatsapp');
  assert(adm.messages[0].senderInfo.deviceType === 'موبايل', 'admin senderInfo device must be present');
  const set = await call(settings, 'POST', { theme: 'purple', demoMode: true, siteName: 'تجربة' }, { authorization: 'Bearer ' + token });
  assert(set.ok && set.settings.theme === 'purple' && set.settings.demoMode === true, 'settings save must work');
  const get = await call(settings, 'GET', {}, {});
  assert(get.settings.demoMode === true, 'settings must persist');
  console.log('ALL TESTS PASSED');
})().catch((e) => { console.error('TEST FAILED:', e); process.exit(1); });
