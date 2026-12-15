/**
 * PRERENDER — saytning ochiq sahifalarini tayyor HTML qilib yozadi va
 * `sitemap.xml` yaratadi. `npm run build` ning oxirgi bosqichi:
 *
 *   1. `vite build`                          → dist/ (brauzer uchun)
 *   2. `vite build --ssr src/entry-server.tsx` → dist-ssr/ (shu skript uchun)
 *   3. `node scripts/prerender.mjs`           → dist/.prerender/, dist/sitemap.xml
 *
 * Natija `dist/.prerender/` da: nuqta bilan boshlangani uchun statik
 * fayl sifatida tarqatilmaydi — uni backend (`backend/src/web.ts`)
 * `routes.json` bo'yicha o'zi beradi. Panel, kirish va kabinet bu yerda
 * yo'q: ular oddiy SPA qobig'i (`dist/index.html`) bilan ochiladi.
 *
 * Har qanday xato yig'ishni TO'XTATADI — yarim tayyor sayt joylanmasin.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const ssrDir = join(root, 'dist-ssr');
const outDir = join(dist, '.prerender');

const started = Date.now();
const ssr = await import(pathToFileURL(join(ssrDir, 'entry-server.js')).href);
const template = await readFile(join(dist, 'index.html'), 'utf8');
const manifest = JSON.parse(await readFile(join(dist, '.vite', 'manifest.json'), 'utf8'));

await rm(outDir, { recursive: true, force: true });

/** Yo'l → fayl (backend shu ro'yxat bo'yicha beradi). */
const routes = {};
let bytes = 0;

for (const page of ssr.SITE_PAGES) {
  const rendered = await ssr.render(page.path);
  const fail = (why) => {
    throw new Error(`prerender ${page.path}: ${why}`);
  };

  // Sahifa haqiqatan chizilganini tekshiramiz — "Yuklanmoqda" yoki 404
  // holatidagi HTML qidiruv tizimiga chiqib ketmasin.
  if (!rendered.head.title) fail('sarlavha yo\'q (useSeo chaqirilmagan).');
  if (rendered.head.noindex) fail('sahifa noindex — u xaritada bo\'lmasligi kerak.');
  if (rendered.html.includes('route-loading')) fail('bo\'lak yuklanmagan (App.tsx → SECTION_PAGES).');
  if (!rendered.html.includes('<h1')) fail('sahifada <h1> yo\'q.');

  const assets = ssr.assetsFor(manifest, rendered.sources);
  const html = ssr.buildDocument(template, { path: page.path, ...rendered, ...assets });

  const file = ssr.prerenderFile(page.path);
  await mkdir(dirname(join(outDir, file)), { recursive: true });
  await writeFile(join(outDir, file), html);
  routes[page.path] = file;
  bytes += Buffer.byteLength(html);
}

await writeFile(join(outDir, 'routes.json'), `${JSON.stringify(routes, null, 2)}\n`);
await writeFile(join(dist, 'sitemap.xml'), ssr.sitemapXml(ssr.SITE_PAGES, ssr.SITE_ORIGIN));
await rm(ssrDir, { recursive: true, force: true });

const count = Object.keys(routes).length;
console.log(
  `prerender: ${count} ta sahifa (${Math.round(bytes / 1024)} KB) va sitemap.xml — ${Date.now() - started} ms`,
);
