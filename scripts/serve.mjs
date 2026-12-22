#!/usr/bin/env node
// Runs the dashboard and API on this computer: node --env-file=.env scripts/serve.mjs
// On Vercel the files in api/ run as functions, so this file is only for local use.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const PORT = Number(process.env.PORT || 4310);
// The same security headers as on Vercel, so a problem with them shows up here first.
const HEADERS = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).headers[0].headers.map((h) => [h.key, h.value]));

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    const api = url.pathname.match(/^\/api\/([a-z]+)$/);
    if (api && fs.existsSync(path.join(ROOT, 'api', `${api[1]}.mjs`))) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const mod = await import(pathToFileURL(path.join(ROOT, 'api', `${api[1]}.mjs`)));
      const out = mod[req.method] ? await mod[req.method](new Request(url, { method: req.method, headers: req.headers, body: req.method === 'GET' ? undefined : Buffer.concat(chunks) })) : new Response('', { status: 405 });
      res.writeHead(out.status, { ...HEADERS, ...Object.fromEntries(out.headers) }); return res.end(Buffer.from(await out.arrayBuffer()));
    }
    const file = path.join(ROOT, 'dashboard', path.normalize(url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
    if (!file.startsWith(path.join(ROOT, 'dashboard') + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(fs.readFileSync(file));
  } catch (e) { console.error(e); res.writeHead(500); res.end('Server error'); }
}).listen(PORT, '127.0.0.1', () => console.log(`Boss Command Center: http://localhost:${PORT}`));
