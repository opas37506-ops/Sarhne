'use strict';
const lib = require('./_lib.js');
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  const token = process.env.PUBLIC_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN || '';
  const storeId = process.env.PUBLIC_STORE_ID || process.env.BLOB_STORE_ID || '';
  const oidc = process.env.VERCEL_OIDC_TOKEN || '';
  let blobCheck = 'no-blob-env';
  let debug = {};
  if (token || storeId) {
    try {
      const { list, head } = require('@vercel/blob');
      const { blobs } = await list({ prefix: 'data.json', limit: 1, ...(storeId ? { storeId } : {}), ...(token ? { token } : {}) });
      debug.listCount = blobs ? blobs.length : 0;
      debug.firstUrl = blobs && blobs[0] ? blobs[0].url.slice(0, 80) : '';
      if (blobs && blobs[0]) {
        try {
          const meta = await head(blobs[0].url, { ...(storeId ? { storeId } : {}), ...(token ? { token } : {}) });
          debug.headOk = true;
          debug.hasDownloadUrl = !!(meta && meta.downloadUrl);
          debug.downloadUrlPrefix = meta && meta.downloadUrl ? meta.downloadUrl.slice(0, 80) : '';
          const fetchUrl = (meta && meta.downloadUrl ? meta.downloadUrl : blobs[0].url) + '?v=' + Date.now();
          const r = await fetch(fetchUrl, { cache: 'no-store' });
          debug.fetchStatus = r.status;
          const txt = await r.text();
          debug.fetchLen = txt.length;
          debug.fetchPrefix = txt.slice(0, 120);
          blobCheck = 'fetch-' + r.status;
        } catch (e) { debug.headError = (e && e.message ? e.message : 'unknown').slice(0, 200); blobCheck = 'head-error'; }
      } else {
        blobCheck = 'list-ok:0';
      }
    } catch (e) { blobCheck = 'list-error:' + (e && e.message ? e.message : 'unknown'); debug.listError = blobCheck; }
  }
  const data = await lib.loadData();
  lib.sendJson(res, 200, { ok: true, hasBlobToken: !!token, tokenLength: token.length, hasBlobStoreId: !!storeId, storeIdLength: storeId.length, hasOidcToken: !!oidc, oidcLength: oidc.length, blobCheck, debug, usersCount: data.users.length, node: process.version });
};
