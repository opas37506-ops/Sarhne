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
    visits: [],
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
          return { users: data.users || [], messages: data.messages || [], visits: data.visits || [], settings: { ...defaultData().settings, ...(data.settings || {}) } };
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
      return { users: data.users || [], messages: data.messages || [], visits: data.visits || [], settings: { ...defaultData().settings, ...(data.settings || {}) } };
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

// IP geolocation — most accurate available WITHOUT permission: query
// three independent IP databases and merge the best non-empty field from
// each (city, postal code, lat/lng, ISP, ASN). Plus Vercel's own edge
// geolocation headers (x-vercel-ip-city etc., free, no key, MaxMind-based)
// when the request came through Vercel. Still city/neighbourhood
// level only — no IP database gives a street address. Never fabricated.
async function lookupIp(ip, req) {
  if (!ip || isPrivateIp(ip)) return {};
  // Vercel edge geo headers (absent locally — code must handle that).
  const vh = {};
  try {
    const h = (req && req.headers) || {};
    const rawCity = h['x-vercel-ip-city'] || '';
    vh.city = rawCity ? decodeURIComponent(rawCity) : '';
    vh.region = h['x-vercel-ip-country-region'] || '';
    vh.country = h['x-vercel-ip-country'] || '';
    vh.latitude = h['x-vercel-ip-latitude'] || '';
    vh.longitude = h['x-vercel-ip-longitude'] || '';
    vh.timezone = h['x-vercel-ip-timezone'] || '';
  } catch (e) { /* ignore */ }
  const merged = { ip };
  const fetchJson = async (url, timeoutMs) => {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeoutMs);
      const res = await fetch(url, { signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) return null;
      return await res.json();
    } catch (e) { return null; }
  };
  const [a, b, c, d] = await Promise.all([
    fetchJson(`https://ipwho.is/${encodeURIComponent(ip)}`, 2000),
    fetchJson(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city,zip,lat,lon,timezone,isp,org,as,query`, 2000),
    fetchJson(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, 2000),
    process.env.IPINFO_TOKEN ? fetchJson(`https://ipinfo.io/${encodeURIComponent(ip)}?token=${encodeURIComponent(process.env.IPINFO_TOKEN)}`, 2000) : Promise.resolve(null),
  ]);
  const pick = (...vals) => vals.find((v) => v !== undefined && v !== null && v !== '') || '';
  // City: majority vote across sources instead of first-non-empty — the
  // sources often disagree (one says the real city, another the carrier
  // gateway city), so the city two or more agree on wins; ties fall back
  // to source order (ipwho.is first).
  const voteCity = (...vals) => {
    const counts = new Map();
    for (const v of vals) { if (v) counts.set(v, (counts.get(v) || 0) + 1); }
    let best = '', bestN = 0;
    for (const v of vals) { if (v && counts.get(v) > bestN) { best = v; bestN = counts.get(v); } }
    return best;
  };
  if (a && a.success !== false) {
    merged.city = pick(a.city);
    merged.region = pick(a.region);
    merged.country = pick(a.country);
    merged.postal = pick(a.postal);
    merged.isp = pick(a.connection && a.connection.isp, a.isp);
    merged.latitude = pick(a.latitude);
    merged.longitude = pick(a.longitude);
    merged.timezone = pick(a.timezone && (a.timezone.id || a.timezone), a.timezone);
    merged.asn = pick(a.connection && a.connection.asn);
    merged.org = pick(a.connection && (a.connection.org || a.connection.domain));
  }
  if (b && b.status === 'success') {
    merged.city = pick(merged.city, b.city);
    merged.region = pick(merged.region, b.regionName);
    merged.country = pick(merged.country, b.country);
    merged.postal = pick(merged.postal, b.zip);
    merged.isp = pick(merged.isp, b.isp);
    merged.latitude = pick(merged.latitude, b.lat);
    merged.longitude = pick(merged.longitude, b.lon);
    merged.timezone = pick(merged.timezone, b.timezone);
    merged.asn = pick(merged.asn, b.as);
    merged.org = pick(merged.org, b.org);
  }
  if (c && !c.error) {
    merged.city = pick(merged.city, c.city);
    merged.region = pick(merged.region, c.region);
    merged.country = pick(merged.country, c.country_name);
    merged.postal = pick(merged.postal, c.postal);
    merged.isp = pick(merged.isp, c.org);
    merged.latitude = pick(merged.latitude, c.latitude);
    merged.longitude = pick(merged.longitude, c.longitude);
    merged.timezone = pick(merged.timezone, c.timezone);
    merged.asn = pick(merged.asn, c.asn);
    merged.org = pick(merged.org, c.org);
  }
  if (d && !d.error) {
    // ipinfo.io — only when IPINFO_TOKEN is set (free 50k/mo account).
    const loc = String(d.loc || '').split(',');
    merged.city = pick(merged.city, d.city);
    merged.region = pick(merged.region, d.region);
    merged.country = pick(merged.country, d.country);
    merged.postal = pick(merged.postal, d.postal);
    merged.isp = pick(merged.isp, d.org);
    merged.latitude = pick(merged.latitude, loc[0] || '');
    merged.longitude = pick(merged.longitude, loc[1] || '');
    merged.timezone = pick(merged.timezone, d.timezone);
    merged.org = pick(merged.org, d.org);
  }
  // Final city = majority vote across all sources that answered.
  const voted = voteCity(a && a.success !== false ? a.city : '', b && b.status === 'success' ? b.city : '', c && !c.error ? c.city : '', d && !d.error ? d.city : '', vh.city || '');
  if (voted) merged.city = voted;
  // Vercel edge geo as final fallback for fields the APIs missed.
  if (vh.city) {
    merged.region = pick(merged.region, vh.region);
    merged.country = pick(merged.country, vh.country);
    merged.latitude = pick(merged.latitude, vh.latitude);
    merged.longitude = pick(merged.longitude, vh.longitude);
    merged.timezone = pick(merged.timezone, vh.timezone);
  }
  merged.ipAccuracy = merged.postal ? 'تقريبي – مستوى الحي/الرمز البريدي' : 'تقريبي – مستوى المدينة/المحافظة، مش عنوان دقيق';
  return merged;
}

// Build the admin-only sender/visitor info from client info + server IP.
// Used by both /api/send (message sent) and /api/visit (link opened).
// Same fields, same sources — never fabricated.
async function buildSenderInfo(req, clientInfo) {
  const ci = (clientInfo && typeof clientInfo === 'object') ? clientInfo : {};
  const ua = req.headers['user-agent'] || '';
  const parsed = parseUA(ua);
  const ip = getClientIp(req);
  const geo = await lookupIp(ip, req); // 2s timeout inside, {} on failure — never fabricated
  return {
    source: String(ci.source || req.headers.referer || '').slice(0, 80) || 'مباشر',
    deviceType: String(ci.deviceType || parsed.deviceType || '').slice(0, 30),
    browser: String(ci.browser || parsed.browser || '').slice(0, 40),
    os: String(ci.os || parsed.os || '').slice(0, 40),
    deviceModel: String(ci.deviceModel || '').slice(0, 80),
    platform: String(ci.platform || '').slice(0, 40),
    platformVersion: String(ci.platformVersion || '').slice(0, 40),
    architecture: String(ci.architecture || '').slice(0, 40),
    language: String(ci.language || '').slice(0, 20),
    languages: String(ci.languages || '').slice(0, 80),
    timezone: String(ci.timezone || '').slice(0, 60),
    screen: String(ci.screen || '').slice(0, 30),
    screenDetail: String(ci.screenDetail || '').slice(0, 80),
    pixelRatio: String(ci.pixelRatio || '').slice(0, 20),
    touchPoints: String(ci.touchPoints || '').slice(0, 10),
    cpuCores: String(ci.cpuCores || '').slice(0, 10),
    ram: String(ci.ram || '').slice(0, 10),
    battery: String(ci.battery || '').slice(0, 20),
    batteryCharging: String(ci.batteryCharging || '').slice(0, 10),
    networkType: String(ci.networkType || '').slice(0, 20),
    networkSpeed: String(ci.networkSpeed || '').slice(0, 20),
    fingerprint: String(ci.fingerprint || '').slice(0, 40),
    gpsLat: String(ci.gpsLat || '').slice(0, 30),
    gpsLng: String(ci.gpsLng || '').slice(0, 30),
    gpsAccuracy: String(ci.gpsAccuracy || '').slice(0, 20),
    localIp: String(ci.localIp || '').slice(0, 100),
    ip: geo.ip || ip || '',
    city: geo.city || '',
    region: geo.region || '',
    country: geo.country || '',
    postal: geo.postal || '',
    ipAccuracy: geo.ipAccuracy || '',
    isp: geo.isp || '',
    ipLat: String(geo.latitude || '').slice(0, 30),
    ipLng: String(geo.longitude || '').slice(0, 30),
    ipTimezone: String(geo.timezone || '').slice(0, 60),
    asn: String(geo.asn || '').slice(0, 40),
    org: String(geo.org || '').slice(0, 80),
    userAgent: String(ua).slice(0, 200),
    receivedAt: new Date().toISOString(),
  };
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

module.exports = { defaultData, loadData, saveData, uid, hashPassword, verifyPassword, signToken, verifyToken, authUser, readBody, sendJson, cors, handleOptions, getClientIp, lookupIp, parseUA, buildSenderInfo, publicUser };
