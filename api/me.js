'use strict';
const lib = require('./_lib.js');
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  const me = lib.authUser(req);
  if (!me) return lib.sendJson(res, 401, { error: 'مش مسجل دخول' });
  const data = await lib.loadData();
  const user = data.users.find((u) => u.id === me.id);
  if (!user) return lib.sendJson(res, 401, { error: 'الحساب مش موجود' });
  lib.sendJson(res, 200, { ok: true, user: lib.publicUser(user) });
};
