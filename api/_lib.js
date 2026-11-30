// Shared helpers for all api/ routes. CommonJS so Vercel Node functions can require() it.
// Persistence: @vercel/blob v2 with OIDC (BLOB_STORE_ID + VERCEL_OIDC_TOKEN,
// no long-lived BLOB_READ_WRITE_TOKEN needed on Vercel), otherwise a local
// JSON file (for `npm start` / local testing). No data is fabricated.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SECRET = process.env.SESSION_SECRET || 'sarahah-demo-secret-change-me';
const LOCAL_FILE = path.join('/tmp', 'sarahah-data.json');

function defaultData() {
  return {
    users: [],
    messages: [],
    settings: {
      siteName: 'صارحني',
      title: 'ابعت رسالة صريحة',
      intro: 'ابعت رسالة مجهولة لأي شخص من غير ما يعرف مين انت. صراحة، سؤال، نصيحة، أو كلمة حلوة.',
      footer: 'صارحني — رسائل صريحة ومجهولة',
      announcement: '',
      theme: 'green',
      demoMode: false,
    },
  };
}

// No in-memory cache: Vercel serverless runs many separate instances,
// and a cached empty read on one instance would hide a registration
// saved by another instance. Every request reads fresh from Blob.
async function loadData() {
  // @vercel/blob v2 resolves credentials by OIDC: VERCEL_OIDC_TOKEN (set
  // automatically by Vercel on every deploy) + BLOB_STORE_ID. Pass storeId
  // explicitly so the SDK does not fall back to looking for a static
  // BLOB_READ_WRITE_TOKEN, which this project does not have.
  const storeId = process.env.PUBLIC_STORE_ID || process.env.BLOB_STORE_ID || '';
  const token = process.env.PUBLIC_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN || '';
  const blobAvailable = !!(token || storeId);
  if (blobAvailable) {
    try {
      const { list, head } = require('@vercel/blob');
      const { blobs } = await list({ prefix: 'data.json', limit: 1, ...(storeId ? { storeId } : {}), ...(token ? { token } : {}) });
      if (blobs && blobs.length > 0) {
        // Private store: blobs[0].url is not publicly fetchable, so get a
        // signed downloadUrl via head() first.
        let url = blobs[0].url;
        try {
          const meta = await head(blobs[0].url, { ...(storeId ? { storeId } : {}), ...(token ? { token } : {}) });
          if (meta && meta.downloadUrl) url = meta.downloadUrl;
        } catch (e) { /* fall back to the listed url */ }
        const fetchUrl = url + (url.includes('?') ? '&' : '?') + 'v=' + Date.now();
        const res = await fetch(fetchUrl, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          return { users: data.users || [], messages: data.messages || [], settings: { ...defaultData().settings, ...(data.settings || {}) } };
        } else {
          console.error('loadData fetch failed', res.status);
        }
      }
    } catch (e) { console.error('loadData blob error', e && e.message); }
    return defaultData();
  }
  try {
    if (fs.existsSync(LOCAL_FILE)) {
      const data = JSON.parse(fs.readFileSync(LOCAL_FILE, 'utf8'));
      return { users: data.users || [], messages: data.messages || [], settings: { ...defaultData().settings, ...(data.settings || {}) } };
    }
  } catch (e) { /* ignore */ }
  return defaultData();
}

async function saveData(data) {
  const storeId = process.env.PUBLIC_STORE_ID || process.env.BLOB_STORE_ID || '';
  const token = process.env.PUBLIC_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN || '';
  const blobAvailable = !!(token || storeId);
  if (blobAvailable) {
    // Retry once: a transient Blob failure must not become a silent
    // "account created" that disappears on the next request.
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const { put } = require('@vercel/blob');
        await put('data.json', JSON.stringify(data), { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 0, ...(storeId ? { storeId } : {}), ...(token ? { token } : {}) });
        return;
      } catch (e) { lastErr = e; console.error('saveData blob error', e && e.message); }
    }
    throw new Error('فشل حفظ البيانات في التخزين: ' + (lastErr && lastErr.message ? lastErr.message : 'unknown'));
  }
  try { fs.writeFileSync(LOCAL_FILE, JSON.stringify(data, null, 2)); } catch (e) { /* ignore */ }
}

function uid() { return crypto.randomBytes(12).toString('hex'); }

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const check = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(check));
}

function signToken(user) {
  const payload = Buffer.from(JSON.stringify({ id: user.id, username: user.username, role: user.role, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
function verifyToken(token) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expect = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  try { if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null; } catch (e) { return null; }
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data.exp < Date.now()) return null;
    return data;
  } catch (e) { return null; }
}
function authUser(req) {
  const h = req.headers.authorization || req.headers.Authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  return verifyToken(token);
}

function readBody(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === 'object') return resolve(req.body);
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(obj));
}
function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
}
function handleOptions(req, res) {
  if (req.method === 'OPTIONS') { cors(res); res.statusCode = 204; res.end(); return true; }
  cors(res);
  return false;
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || '';
  const first = String(fwd).split(',')[0].trim();
  if (first) return first;
  if (req.socket && req.socket.remoteAddress) return req.socket.remoteAddress;
  return '';
}
function isPrivateIp(ip) {
  return !ip || ip === '::1' || ip === '127.0.0.1' || ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('172.16.') || ip.startsWith('172.17.') || ip.startsWith('172.18.') || ip.startsWith('172.19.') || ip.startsWith('172.2') || ip.startsWith('172.30.') || ip.startsWith('172.31.');
}

// IP geolocation via ipwho.is, 2s timeout. Returns {} on any failure — never fabricated.
async function lookupIp(ip) {
  if (!ip || isPrivateIp(ip)) return {};
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2000);
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return {};
    const j = await res.json();
    if (!j || j.success === false) return {};
    return {
      city: j.city || '',
      region: j.region || '',
      country: j.country || '',
      countryCode: j.country_code || '',
      isp: (j.connection && j.connection.isp) || j.isp || '',
      latitude: j.latitude || '',
      longitude: j.longitude || '',
      timezone: (j.timezone && (j.timezone.id || j.timezone)) || j.timezone || '',
      asn: (j.connection && j.connection.asn) || '',
      org: (j.connection && (j.connection.org || j.connection.domain)) || '',
      ip,
    };
  } catch (e) { return {}; }
}

// Minimal server-side UA parsing (client also sends its own parsed info).
function parseUA(ua) {
  ua = ua || '';
  let browser = 'غير معروف', os = 'غير معروف', deviceType = 'كمبيوتر';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  if (/Android/i.test(ua)) { os = 'Android'; deviceType = 'موبايل'; }
  else if (/iPhone|iPad|iOS/i.test(ua)) { os = 'iOS'; deviceType = /iPad/i.test(ua) ? 'تابلت' : 'موبايل'; }
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';
  if (/Mobile/i.test(ua)) deviceType = 'موبايل';
  return { browser, os, deviceType };
}

function publicUser(u) {
  return { id: u.id, username: u.username, displayName: u.displayName || u.username, role: u.role, createdAt: u.createdAt };
}

module.exports = { defaultData, loadData, saveData, uid, hashPassword, verifyPassword, signToken, verifyToken, authUser, readBody, sendJson, cors, handleOptions, getClientIp, lookupIp, parseUA, publicUser };
