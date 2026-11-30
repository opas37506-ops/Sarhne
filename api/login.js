'use strict';
const lib = require('./_lib.js');
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  if (req.method !== 'POST') return lib.sendJson(res, 405, { error: 'Method not allowed' });
  const body = await lib.readBody(req);
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');
  const data = await lib.loadData();
  const user = data.users.find((u) => u.username === username);
  if (!user || !lib.verifyPassword(password, user.passwordHash)) return lib.sendJson(res, 401, { error: 'اسم المستخدم أو كلمة السر غلط' });
  lib.sendJson(res, 200, { ok: true, token: lib.signToken(user), user: lib.publicUser(user) });
};
