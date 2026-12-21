// Render yig'ishining oxirgi qadami: ishlashda kerak bo'lmagan narsalarni o'chiradi.
//
//   node tools/slim-deploy.mjs
//
// Render yig'ilgan papkani to'liq joylaydi. Unda ~200 MB `admin/node_modules`
// (Vite va boshqalar — sayt allaqachon `admin/dist` ga yig'ilgan) va
// backend'ning yig'ish vositalari (TypeScript, tsx — ~40 MB) ham bo'ladi.
// Ular serverda HECH QACHON ishlatilmaydi, lekin joylash hajmini ikki
// baravar oshiradi: joylash va bepul tarifda uxlab-uyg'onish sekinlashadi.
//
// FAQAT RENDER'DA ishlaydi (`RENDER=true`): mahalliy kompyuterda
// `npm run build` qilinsa, ishlab chiqish uchun kerakli papkalar
// o'chib ketmasligi kerak.

import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

if (process.env.RENDER !== 'true') {
  console.log("[slim] Render emas — o'tkazib yuborildi (mahalliy papkalar saqlanadi)");
  process.exit(0);
}

const adminModules = join(root, 'admin', 'node_modules');
if (existsSync(adminModules)) {
  rmSync(adminModules, { recursive: true, force: true });
  console.log("[slim] admin/node_modules o'chirildi (sayt admin/dist da tayyor)");
}

// Backend: faqat ishlash uchun kerakli paketlar qoladi.
execFileSync('npm', ['prune', '--omit=dev', '--no-audit', '--no-fund'], {
  cwd: join(root, 'backend'),
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
console.log('[slim] backend: yig\'ish vositalari olib tashlandi');
