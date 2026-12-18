// Video darslar fayllarini saytga joylaydi (Render yig'ishida, admin yig'ilgandan KEYIN).
//
//   node tools/fetch-videos.mjs
//
// `admin/src/pages/marketing/videos/lessons.json` dagi har bir dars uchun
// `<id>.mp4`, `<id>.jpg` (muqova) va `<id>.vtt` (subtitr) GitHub Release'dan
// (`video-darslar` yorlig'i) `admin/dist/videos/` ga yuklab olinadi.
// Videolar gitga tushmaydi — repozitoriy yengil qoladi.
//
// Biror fayl olinmasa yig'ish TO'XTAYDI: saytda buzuq pleyer chiqmasin,
// Render esa oldingi (ishlayotgan) versiyani qoldiradi.

import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const lessonsFile = join(root, 'admin', 'src', 'pages', 'marketing', 'videos', 'lessons.json');
const dest = join(root, 'admin', 'dist', 'videos');
const base =
  process.env.VIDEO_RELEASE_BASE ?? 'https://github.com/afzalbekoribjonov/cscrm/releases/download/video-darslar';

const ID_RE = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
const lessons = JSON.parse(readFileSync(lessonsFile, 'utf8'));
if (!Array.isArray(lessons)) throw new Error(`${lessonsFile}: ro'yxat kutilgan`);
if (lessons.length === 0) {
  console.log('[video] darslar yo\'q — o\'tkazib yuborildi');
  process.exit(0);
}
if (!existsSync(join(root, 'admin', 'dist', 'index.html'))) {
  throw new Error('[video] admin/dist topilmadi — avval admin yig\'ilishi kerak');
}
mkdirSync(dest, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function download(name) {
  const url = `${base}/${name}`;
  const file = join(dest, name);
  const tmp = `${file}.part`;
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await fetch(url, { redirect: 'follow' });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp));
      const size = statSync(tmp).size;
      if (size === 0) throw new Error("bo'sh fayl");
      renameSync(tmp, file);
      return size;
    } catch (e) {
      lastError = e;
      rmSync(tmp, { force: true });
      if (attempt < 3) await sleep(2000 * attempt);
    }
  }
  throw new Error(`[video] ${name} olinmadi (${url}): ${lastError?.message ?? lastError}`);
}

let total = 0;
const started = Date.now();
for (const lesson of lessons) {
  if (!ID_RE.test(lesson?.id ?? '')) throw new Error(`[video] noto'g'ri id: ${JSON.stringify(lesson?.id)}`);
  for (const ext of ['mp4', 'jpg', 'vtt']) {
    total += await download(`${lesson.id}.${ext}`);
  }
}
console.log(
  `[video] ${lessons.length} ta dars, ${(total / 1024 / 1024).toFixed(1)} MB, ${((Date.now() - started) / 1000).toFixed(0)} s`,
);
