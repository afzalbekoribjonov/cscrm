// Tayyor darslarni sayt katalogiga yozadi va GitHub Release uchun fayllarni yig'adi.
//
//   node tools/catalog.mjs umumiy boshqaruvchi-02-xizmatlar ...
//
// Har bir dars uchun:
//  * out/videos/<id>.mp4, .jpg, .vtt bo'lishi SHART (yakuniy, qoralama emas);
//  * admin/src/pages/marketing/videos/lessons.json ga yozuv qo'shiladi yoki
//    yangilanadi (sarlavha, tavsif, guruh, yo'nalish, davomiylik, maqola);
//  * fayllar out/release/ ga ko'chiriladi — ular Release'ga (video-darslar)
//    yuklanadi; sayt yig'ilishida tools/fetch-videos.mjs shu joydan oladi.
//
// Tartib: avval umumiy, keyin boshqaruvchi, keyin xodim (raqam bo'yicha).

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { PATHS } from '../lib/env.mjs';

const ids = process.argv.slice(2);
if (!ids.length) {
  console.error('Foydalanish: node tools/catalog.mjs <id> [<id> ...]');
  process.exit(1);
}

const catalogFile = join(PATHS.repo, 'admin', 'src', 'pages', 'marketing', 'videos', 'lessons.json');
const videos = join(PATHS.out, 'videos');
const release = join(PATHS.out, 'release');
mkdirSync(release, { recursive: true });

const GROUP_ORDER = { umumiy: 0, boshqaruvchi: 1, xodim: 2 };
const groupOf = (id) => (id.startsWith('boshqaruvchi') ? 'boshqaruvchi' : id.startsWith('xodim') ? 'xodim' : 'umumiy');

function duration(file) {
  const out = execFileSync(PATHS.ffprobe, [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file,
  ]).toString();
  return Math.round(Number(out));
}

const catalog = JSON.parse(readFileSync(catalogFile, 'utf8'));
for (const id of ids) {
  const script = (await import(pathToFileURL(join(PATHS.root, 'scripts', `${id}.mjs`)).href)).default;
  for (const ext of ['mp4', 'jpg', 'vtt']) {
    const f = join(videos, `${id}.${ext}`);
    if (!existsSync(f)) throw new Error(`${id}: ${id}.${ext} yo'q — avval yakuniy videoni yig'ing`);
    copyFileSync(f, join(release, `${id}.${ext}`));
  }
  if (!script.summary) throw new Error(`${id}: ssenariyda "summary" yo'q`);
  const entry = {
    id,
    title: script.title,
    summary: script.summary,
    group: groupOf(id),
    orientation: script.layout === 'portrait' ? 'portrait' : 'landscape',
    duration: duration(join(videos, `${id}.mp4`)),
    ...(script.article ? { article: script.article } : {}),
  };
  const at = catalog.findIndex((l) => l.id === id);
  if (at >= 0) catalog[at] = entry;
  else catalog.push(entry);
  console.log(`${id}: ${entry.duration} s, ${entry.orientation}`);
}
catalog.sort((a, b) => GROUP_ORDER[a.group] - GROUP_ORDER[b.group] || a.id.localeCompare(b.id));
writeFileSync(catalogFile, `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`katalog: ${catalog.length} ta dars → ${catalogFile}`);
// Botga yuklash uchun izohlar: videoni botga shu izoh bilan yuboring —
// saytdagi «Botdan yuklab olish» tugmasi (?start=v_<id>) aynan shu videoni ochadi.
const captions = catalog.map((l) => `${l.id}.mp4  →  ${l.title} #${l.id}`);
writeFileSync(join(release, 'bot-izohlar.txt'), `${captions.join('\n')}\n`);
console.log(`Release fayllari: ${release} (botga izohlar: bot-izohlar.txt)`);
