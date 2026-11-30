'use strict';
const lib = require('./_lib.js');
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  const data = await lib.loadData();
  const q = String((req.query && req.query.q) || '').trim().toLowerCase();
  let users = data.users.map(lib.publicUser);
  if (q) users = users.filter((u) => u.username.includes(q) || (u.displayName || '').toLowerCase().includes(q));
  lib.sendJson(res, 200, { ok: true, users });
};
