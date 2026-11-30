'use strict';
const lib = require('./_lib.js');
// Recipient inbox: senderInfo is ALWAYS stripped. Recipient sees "مجهول" only.
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  const me = lib.authUser(req);
  if (!me) return lib.sendJson(res, 401, { error: 'مش مسجل دخول' });
  const data = await lib.loadData();
  const msgs = data.messages
    .filter((m) => m.recipientUsername === me.username)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map((m) => ({ id: m.id, text: m.text, type: m.type, createdAt: m.createdAt, read: m.read, sender: 'مجهول' }));
  lib.sendJson(res, 200, { ok: true, messages: msgs, unread: msgs.filter((m) => !m.read).length });
};
