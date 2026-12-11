#!/usr/bin/env node
// Veb-versiyani MAHALLIY sinash: `build/web` ni render.yaml dagi
// sarlavhalar (CSP va boshqalar) bilan tarqatadi — Render'dagidek.
//
//     bash tool/build_web.sh && node tool/serve_web.mjs     # app/ dan
//     → http://localhost:8098
//
// localhost'da https yo'q, shuning uchun faqat ikki sarlavha olib
// tashlanadi: Strict-Transport-Security va CSP'dagi
// `upgrade-insecure-requests` (aks holda brauzer fayllarni https orqali
// so'rab, ochilmay qolardi). Qolgani — aynan Render'dagi.

import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(appDir, 'build/web');
const port = Number(process.env.PORT || 8098);

/** render.yaml → `cscrm-work` servisining `headers` ro'yxati. */
function readHeaders() {
  const lines = readFileSync(resolve(appDir, '../render.yaml'), 'utf8').split(/\r?\n/);
  const start = lines.findIndex((l) => /^\s*name:\s*cscrm-work\s*$/.test(l));
  if (start < 0) throw new Error('render.yaml: cscrm-work topilmadi');
  const out = [];
  let inHeaders = false;
  let current = null;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s{2}-\s+type:/.test(line)) break; // keyingi servis
    if (/^\s{4}headers:\s*$/.test(line)) { inHeaders = true; continue; }
    if (!inHeaders) continue;
    if (/^\s{4}\S/.test(line)) break; // headers tugadi
    const item = line.match(/^\s{6}-\s+path:\s*(.+)$/);
    if (item) { current = { path: item[1].trim(), name: '', value: '' }; out.push(current); continue; }
    const name = line.match(/^\s{8}name:\s*(.+)$/);
    if (name && current) { current.name = name[1].trim(); continue; }
    const value = line.match(/^\s{8}value:\s*(.*)$/);
    if (value && current) {
      if (value[1].trim() === '>-') {
        const parts = [];
        while (i + 1 < lines.length && /^\s{10}\S/.test(lines[i + 1])) parts.push(lines[++i].trim());
        current.value = parts.join(' ');
      } else {
        current.value = value[1].trim();
      }
    }
  }
  return out.filter((h) => h.path === '/*' && h.name);
}

const headers = readHeaders()
  .filter((h) => h.name.toLowerCase() !== 'strict-transport-security')
  .map((h) =>
    h.name.toLowerCase() === 'content-security-policy'
      ? { ...h, value: h.value.replace(/;\s*upgrade-insecure-requests/, '') }
      : h,
  );

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let path = decodeURIComponent(url.pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = resolve(join(root, path));
  // Papkadan tashqariga chiqish (../) taqiqlangan.
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(403).end();
    return;
  }
  let stat;
  try {
    stat = statSync(file);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('topilmadi');
    return;
  }
  if (!stat.isFile()) {
    res.writeHead(404).end();
    return;
  }
  for (const h of headers) res.setHeader(h.name, h.value);
  res.setHeader('content-type', types[extname(file).toLowerCase()] ?? 'application/octet-stream');
  res.setHeader('content-length', stat.size);
  createReadStream(file).pipe(res);
}).listen(port, () => {
  console.log(`CSCRM veb: http://localhost:${port}  (${headers.length} ta sarlavha render.yaml dan)`);
});
