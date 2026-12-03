// Local dev server: serves public/ and mounts api/*.js with a Node http adapter.
// Run: npm start  -> http://localhost:3000
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const routes = {};
for (const f of fs.readdirSync(path.join(__dirname, 'api'))) {
  if (f.endsWith('.js') && !f.startsWith('_')) routes['/' + f.replace('.js', '')] = require('./api/' + f);
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    const handler = routes['/' + url.pathname.slice(5)] || routes['/' + url.pathname.slice(5).replace(/\/$/, '')];
    if (!handler) { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: 'not found' })); }
    req.query = Object.fromEntries(url.searchParams.entries());
    // minimal res shim compatible with the handlers (statusCode, setHeader, end)
    const origEnd = res.end.bind(res);
    res.end = (body) => { if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8'); return origEnd(body); };
    try { await handler(req, res); } catch (e) { res.writeHead(500); res.end(JSON.stringify({ error: String(e && e.message || e) })); }
    return;
  }
  let file = url.pathname === '/' || url.pathname.startsWith('/u/') || /^\/[a-z0-9_]+$/.test(url.pathname) ? '/index.html' : url.pathname;
  const fp = path.join(__dirname, 'public', file);
  if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});
server.listen(3000, () => console.log('http://localhost:3000'));
