'use strict';
const lib = require('./_lib.js');
// POST {to, text, type, clientInfo:{source, deviceType, browser, os, language, timezone, screen}}
// Sender info is stored ONLY for the admin. The recipient inbox never receives it.
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  if (req.method !== 'POST') return lib.sendJson(res, 405, { error: 'Method not allowed' });
  const body = await lib.readBody(req);
  const to = String(body.to || '').trim().toLowerCase();
  const text = String(body.text || '').trim();
  const type = String(body.type || 'صراحة');
  if (!to) return lib.sendJson(res, 400, { error: 'حدد المستلم' });
  if (!text) return lib.sendJson(res, 400, { error: 'اكتب الرسالة' });
  if (text.length > 500) return lib.sendJson(res, 400, { error: 'الرسالة أطول من 500 حرف' });
  const data = await lib.loadData();
  if (!data.users.some((u) => u.username === to)) return lib.sendJson(res, 404, { error: 'المستخدم مش موجود' });
  const ci = (body.clientInfo && typeof body.clientInfo === 'object') ? body.clientInfo : {};
  const senderInfo = await lib.buildSenderInfo(req, ci);
  const msg = { id: lib.uid(), recipientUsername: to, text, type, createdAt: new Date().toISOString(), read: false, senderInfo };
  data.messages.push(msg);
  try {
    await lib.saveData(data);
  } catch (e) {
    return lib.sendJson(res, 500, { error: String(e && e.message ? e.message : 'فشل حفظ الرسالة') });
  }
  lib.sendJson(res, 200, { ok: true, id: msg.id });
};
