'use strict';
const lib = require('./_lib.js');
// POST {action:'delete-user', username} | {action:'delete-message', id} — admin only.
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  if (req.method !== 'POST') return lib.sendJson(res, 405, { error: 'Method not allowed' });
  const me = lib.authUser(req);
  if (!me || me.role !== 'admin') return lib.sendJson(res, 403, { error: 'هذه الصفحة خاصة بإدارة الموقع' });
  const body = await lib.readBody(req);
  const data = await lib.loadData();
  if (body.action === 'delete-user') {
    const u = data.users.find((x) => x.username === String(body.username || '').toLowerCase());
    if (!u) return lib.sendJson(res, 404, { error: 'المستخدم مش موجود' });
    if (u.id === me.id) return lib.sendJson(res, 400, { error: 'مينفعش تحذف حساب الأدمن الحالي' });
    data.users = data.users.filter((x) => x.id !== u.id);
    data.messages = data.messages.filter((m) => m.recipientUsername !== u.username);
    data.visits = (data.visits || []).filter((v) => v.recipientUsername !== u.username);
  } else if (body.action === 'delete-message') {
    data.messages = data.messages.filter((m) => m.id !== body.id);
  } else if (body.action === 'delete-visit') {
    data.visits = (data.visits || []).filter((v) => v.id !== body.id);
  } else return lib.sendJson(res, 400, { error: 'أكشن غير معروف' });
  await lib.saveData(data);
  lib.sendJson(res, 200, { ok: true });
};
