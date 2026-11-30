'use strict';
const lib = require('./_lib.js');
// POST {action:'read'|'delete', id} — only the message owner (or admin) may do it.
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  if (req.method !== 'POST') return lib.sendJson(res, 405, { error: 'Method not allowed' });
  const me = lib.authUser(req);
  if (!me) return lib.sendJson(res, 401, { error: 'مش مسجل دخول' });
  const body = await lib.readBody(req);
  const data = await lib.loadData();
  const msg = data.messages.find((m) => m.id === body.id);
  if (!msg) return lib.sendJson(res, 404, { error: 'الرسالة مش موجودة' });
  if (msg.recipientUsername !== me.username && me.role !== 'admin') return lib.sendJson(res, 403, { error: 'مش مسموح' });
  if (body.action === 'read') msg.read = true;
  else if (body.action === 'delete') data.messages = data.messages.filter((m) => m.id !== body.id);
  else return lib.sendJson(res, 400, { error: 'أكشن غير معروف' });
  await lib.saveData(data);
  lib.sendJson(res, 200, { ok: true });
};
