'use strict';
const lib = require('./_lib.js');
// Admin only: stats + all users + all messages WITH senderInfo.
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  const me = lib.authUser(req);
  if (!me || me.role !== 'admin') return lib.sendJson(res, 403, { error: 'هذه الصفحة خاصة بإدارة الموقع' });
  const data = await lib.loadData();
  const stats = {
    users: data.users.length,
    messages: data.messages.length,
    unread: data.messages.filter((m) => !m.read).length,
    today: data.messages.filter((m) => m.createdAt.slice(0, 10) === new Date().toISOString().slice(0, 10)).length,
    visits: (data.visits || []).length,
  };
  const users = data.users.map((u) => ({ ...lib.publicUser(u), messages: data.messages.filter((m) => m.recipientUsername === u.username).length, visits: (data.visits || []).filter((v) => v.recipientUsername === u.username).length }));
  const messages = [...data.messages].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const visits = [...(data.visits || [])].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  lib.sendJson(res, 200, { ok: true, stats, users, messages, visits });
};
