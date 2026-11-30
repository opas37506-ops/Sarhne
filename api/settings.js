'use strict';
const lib = require('./_lib.js');
const THEMES = ['green', 'teal', 'purple', 'blue', 'dark', 'pink'];
module.exports = async (req, res) => {
  if (lib.handleOptions(req, res)) return;
  const data = await lib.loadData();
  if (req.method === 'GET') return lib.sendJson(res, 200, { ok: true, settings: data.settings });
  if (req.method === 'POST') {
    const me = lib.authUser(req);
    if (!me || me.role !== 'admin') return lib.sendJson(res, 403, { error: 'هذه الصفحة خاصة بإدارة الموقع' });
    const body = await lib.readBody(req);
    const s = data.settings;
    if (typeof body.siteName === 'string' && body.siteName.trim()) s.siteName = body.siteName.trim().slice(0, 40);
    if (typeof body.title === 'string') s.title = body.title.slice(0, 120);
    if (typeof body.intro === 'string') s.intro = body.intro.slice(0, 300);
    if (typeof body.footer === 'string') s.footer = body.footer.slice(0, 120);
    if (typeof body.announcement === 'string') s.announcement = body.announcement.slice(0, 160);
    if (typeof body.theme === 'string' && THEMES.includes(body.theme)) s.theme = body.theme;
    if (typeof body.demoMode === 'boolean') s.demoMode = body.demoMode;
    await lib.saveData(data);
    return lib.sendJson(res, 200, { ok: true, settings: s });
  }
  return lib.sendJson(res, 405, { error: 'Method not allowed' });
};
