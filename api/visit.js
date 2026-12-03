'use strict';
const lib = require('./_lib.js');
// POST {to, clientInfo} — log a link visit (page opened, no message sent).
// Same admin-only senderInfo as /api/send. The recipient never sees visits.
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  if (req.method !== 'POST') return lib.sendJson(res, 405, { error: 'Method not allowed' });
  const body = await lib.readBody(req);
  const to = String(body.to || '').trim().toLowerCase();
  if (!to) return lib.sendJson(res, 400, { error: 'حدد المستلم' });
  const data = await lib.loadData();
  if (!data.users.some((u) => u.username === to)) return lib.sendJson(res, 404, { error: 'المستخدم مش موجود' });
  const senderInfo = await lib.buildSenderInfo(req, body.clientInfo);
  const visit = { id: lib.uid(), recipientUsername: to, createdAt: new Date().toISOString(), senderInfo };
  data.visits = data.visits || [];
  data.visits.push(visit);
  try {
    await lib.saveData(data);
  } catch (e) {
    return lib.sendJson(res, 500, { error: String(e && e.message ? e.message : 'فشل حفظ الزيارة') });
  }
  lib.sendJson(res, 200, { ok: true, id: visit.id });
};
