'use strict';
const lib = require('./_lib.js');
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  if (req.method !== 'POST') return lib.sendJson(res, 405, { error: 'Method not allowed' });
  const body = await lib.readBody(req);
  const username = String(body.username || '').trim().toLowerCase();
  const displayName = String(body.displayName || username).trim();
  const password = String(body.password || '');
  if (!/^[a-z0-9_]{3,30}$/.test(username)) return lib.sendJson(res, 400, { error: 'اسم المستخدم لازم يكون 3-30 حرف انجليزي أو أرقام أو _' });
  if (password.length < 4) return lib.sendJson(res, 400, { error: 'كلمة السر قصيرة جداً' });
  const data = await lib.loadData();
  if (data.users.some((u) => u.username === username)) return lib.sendJson(res, 400, { error: 'اسم المستخدم محجوز' });
  const user = { id: lib.uid(), username, displayName, passwordHash: lib.hashPassword(password), role: data.users.length === 0 ? 'admin' : 'user', createdAt: new Date().toISOString() };
  data.users.push(user);
  try { await lib.saveData(data); } catch (e) { return lib.sendJson(res, 500, { error: e.message || 'فشل حفظ الحساب، حاول تاني' }); }
  lib.sendJson(res, 200, { ok: true, token: lib.signToken(user), user: lib.publicUser(user) });
};
