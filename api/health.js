'use strict';
const lib = require('./_lib.js');
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  const token = process.env.BLOB_READ_WRITE_TOKEN || '';
  let blobCheck = 'no-token';
  if (token) {
    try {
      const { list } = require('@vercel/blob');
      const { blobs } = await list({ prefix: 'data.json', limit: 1 });
      blobCheck = 'list-ok:' + (blobs ? blobs.length : 0);
    } catch (e) { blobCheck = 'list-error:' + (e && e.message ? e.message : 'unknown'); }
  }
  const data = await lib.loadData();
  lib.sendJson(res, 200, { ok: true, hasBlobToken: !!token, tokenLength: token.length, blobCheck, usersCount: data.users.length, node: process.version });
};
