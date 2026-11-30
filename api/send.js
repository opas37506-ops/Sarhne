'use strict';
const lib = require('./_lib.js');
// POST {to, text, type, clientInfo:{source, deviceType, browser, os, language, timezone, screen}}
// Sender info is stored ONLY for the admin. The recipient inbox never receives it.
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  if (req.method !== 'POST') return lib.sendJson(res, 405, { error: 'Method not allowed' });
  const body = await lib.readBody(req);
  const to = String(body.to || '').trim().toLowerCase();
  const text = String(body.text || '').trim();
  const type = String(body.type || 'صراحة');
  if (!to) return lib.sendJson(res, 400, { error: 'حدد المستلم' });
  if (!text) return lib.sendJson(res, 400, { error: 'اكتب الرسالة' });
  if (text.length > 500) return lib.sendJson(res, 400, { error: 'الرسالة أطول من 500 حرف' });
  const data = await lib.loadData();
  if (!data.users.some((u) => u.username === to)) return lib.sendJson(res, 404, { error: 'المستخدم مش موجود' });
  const ci = (body.clientInfo && typeof body.clientInfo === 'object') ? body.clientInfo : {};
  const ua = req.headers['user-agent'] || '';
  const parsed = lib.parseUA(ua);
  const ip = lib.getClientIp(req);
  const geo = await lib.lookupIp(ip); // 2s timeout inside, {} on failure — never fabricated
  const senderInfo = {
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
  const msg = { id: lib.uid(), recipientUsername: to, text, type, createdAt: new Date().toISOString(), read: false, senderInfo };
  data.messages.push(msg);
  try {
    await lib.saveData(data);
  } catch (e) {
    return lib.sendJson(res, 500, { error: String(e && e.message ? e.message : 'فشل حفظ الرسالة') });
  }
  lib.sendJson(res, 200, { ok: true, id: msg.id });
};
