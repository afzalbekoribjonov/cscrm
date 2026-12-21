/**
 * Yagona-manba fayllarni backend `src/data/` ga ko'chiradi.
 *
 * Nega ko'chirma kerak: TypeScript `rootDir: "src"` chegarasidan tashqaridagi
 * faylni import qilishga ruxsat bermaydi, `dist/` ga ham chiqarmaydi. Shu
 * sabab build va dev'dan OLDIN nusxa olinadi (`predev` / `prebuild`).
 * `src/data/` git'ga tushmaydi - manba doim asl joyida.
 *
 *  * `plans.json`   — `shared/plans.json` (narx rejalari);
 *  * `lessons.json` — saytdagi video darslar katalogi
 *    (`admin/src/pages/marketing/videos/lessons.json`). Telegram bot darslarni
 *    sayt bilan BIR XIL tartib va nomlar bilan ko'rsatadi.
 */
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..');
const outDir = join(here, '..', 'src', 'data');

const FILES = [
  { from: join('shared', 'plans.json'), to: 'plans.json' },
  { from: join('admin', 'src', 'pages', 'marketing', 'videos', 'lessons.json'), to: 'lessons.json' },
];

mkdirSync(outDir, { recursive: true });
for (const file of FILES) {
  copyFileSync(join(repoRoot, file.from), join(outDir, file.to));
  console.log(`[sync-shared] ${file.from.replaceAll('\\', '/')} -> src/data/${file.to}`);
}
