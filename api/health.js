'use strict';
const lib = require('./_lib.js');
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  const token = process.env.BLOB_READ_WRITE_TOKEN || '';
  const storeId = process.env.BLOB_STORE_ID || '';
  const oidc = process.env.VERCEL_OIDC_TOKEN || '';
  let blobCheck = 'no-blob-env';
  if (token || storeId) {
    try {
      const { list } = require('@vercel/blob');
      const { blobs } = await list({ prefix: 'data.json', limit: 1, ...(storeId ? { storeId } : {}) });
      blobCheck = 'list-ok:' + (blobs ? blobs.length : 0);
    } catch (e) { blobCheck = 'list-error:' + (e && e.message ? e.message : 'unknown'); }
  }
  const data = await lib.loadData();
  lib.sendJson(res, 200, { ok: true, hasBlobToken: !!token, tokenLength: token.length, hasBlobStoreId: !!storeId, storeIdLength: storeId.length, hasOidcToken: !!oidc, oidcLength: oidc.length, blobCheck, usersCount: data.users.length, node: process.version });
};
