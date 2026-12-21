import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import express, { type Express, type NextFunction, type Request, type Response } from 'express';

/**
 * Websaytni SHU servisning o'zi tarqatadi.
 *
 * Nega bitta servis: Render'da har bir web-servis alohida hisoblanadi.
 * Backend va sayt bitta joyda tursa — bitta manzil, bitta uyg'oq tutish
 * pingi, CORS esa umuman kerak emas (sayt va API bir xil origin'da).
 *
 * Papka `WEB_DIR` bilan ko'rsatiladi yoki o'zi topiladi. Topilmasa
 * sayt tarqatilmaydi va servis faqat API bo'lib ishlaydi — mahalliy
 * ishlab chiqishda `admin` alohida Vite serverida turadi.
 */

/** Bu fayl `dist/` da ham, `src/` da ham bir xil natija beradi. */
const here = dirname(fileURLToPath(import.meta.url));

export function resolveWebDir(configured?: string): string | null {
  // `WEB_DIR` nisbiy bo'lsa — joriy papkaga, keyin `backend/` ga nisbatan:
  // servis repo ildizidan (`node backend/dist/index.js`) ham, `backend/`
  // ichidan (`npm start`) ham ishga tushirilishi mumkin.
  const candidates = configured
    ? [resolve(process.cwd(), configured), resolve(here, '..', configured)]
    : [resolve(here, '../../admin/dist')];

  return candidates.find((dir) => existsSync(join(dir, 'index.html'))) ?? null;
}

/**
 * Statik fayllar va SPA yo'naltirishini ulaydi.
 *
 * API yo'llaridan KEYIN, xatolik ishlovchisidan OLDIN chaqiriladi.
 */
export function mountWeb(app: Express, webDir: string): void {
  const indexHtml = join(webDir, 'index.html');
  const assetsDir = join(webDir, 'assets');
  const pages = loadPrerendered(webDir);
  // eslint-disable-next-line no-console
  console.log(`[cscrm-web] ${webDir} — tayyor sahifalar: ${pages.size}`);

  app.use(
    express.static(webDir, {
      // `index.html` ni express.static bermaydi — uni quyidagi SPA
      // yo'naltirishi beradi, shunda kesh sarlavhasi bir joyda boshqariladi.
      index: false,
      // Nuqtali papkalar (`.prerender/`, `.vite/`) TARQATILMAYDI. Sukut
      // bo'yicha faqat nuqtali FAYL nomlari yashiriladi, papka ichidagilar
      // esa ochiq qolardi — tayyor sahifalar ikkinchi manzilda ham chiqardi.
      dotfiles: 'ignore',
      setHeaders(res, filePath) {
        // Vite `assets/` ichidagi fayl nomiga hash qo'yadi: mazmuni
        // o'zgarsa nom ham o'zgaradi, ya'ni uzoq keshlash xavfsiz.
        if (filePath.startsWith(assetsDir)) {
          res.setHeader('cache-control', 'public, max-age=31536000, immutable');
        } else {
          // Qolganlari (favicon va h.k.) hashsiz - qisqa kesh.
          res.setHeader('cache-control', 'public, max-age=3600');
        }
      },
    }),
  );

  /**
   * Sahifalar:
   *  * ochiq sahifalar (`/narxlar`, `/yordam/...`) — yig'ishda tayyorlangan
   *    HTML (prerender): mazmun JavaScript'siz ko'rinadi, qidiruv tizimi
   *    uni to'liq o'qiydi;
   *  * panel, kirish, kabinet — SPA qobig'i (`index.html`), ularni
   *    brauzerdagi router hal qiladi;
   *  * qolgani — o'sha qobiq, lekin 404 holati bilan: sahifa "topilmadi"
   *    deb chiziladi, qidiruv tizimi esa uni bo'sh sahifa deb saqlamaydi.
   *
   * `/api/` ISTISNO: noma'lum API yo'li HTML emas, JSON 404 qaytarishi
   * kerak - aks holda ilova "server buzildi" deb tushunadi.
   */
  app.get('*', (req: Request, res: Response, next: NextFunction) => {
    if (!isSpaRoute(req.path)) return next();

    const page = resolvePage(req.path, pages);
    // Yangi joylashdan keyin foydalanuvchi eski ilovada qolib
    // ketmasligi uchun sahifalar keshlanmaydi.
    res.setHeader('cache-control', 'no-cache');
    res.status(page.status);
    res.sendFile(
      page.file ?? indexHtml,
      {
        // Tayyor sahifalar `.prerender/` da (nuqtali papka statik fayl
        // sifatida tarqatilmaydi) — bu yerda ruxsat: fayl yo'li
        // so'rovdan emas, `routes.json` ro'yxatidan olinadi.
        dotfiles: 'allow',
        // 404 javobi "o'zgarmagan" (304) bo'lib qolmasin.
        etag: page.status === 200,
        lastModified: page.status === 200,
      },
      (err) => {
        if (err) next(err);
      },
    );
  });
}

/** Tayyor sahifalar papkasi (`admin/scripts/prerender.mjs` yozadi). */
const PRERENDER_DIR = '.prerender';

/**
 * Prerender ro'yxati: sahifa yo'li → faylning to'liq yo'li.
 *
 * Ro'yxat bo'lmasa (eski yig'ish, mahalliy ishlab chiqish) — bo'sh: sayt
 * avvalgidek oddiy SPA bo'lib ishlaydi. Fayl nomi qat'iy tekshiriladi —
 * `..` kabi yo'llar bilan papkadan chiqib bo'lmaydi.
 */
export function loadPrerendered(webDir: string): Map<string, string> {
  const dir = join(webDir, PRERENDER_DIR);
  const pages = new Map<string, string>();
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(join(dir, 'routes.json'), 'utf8'));
  } catch {
    return pages;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return pages;

  for (const [route, file] of Object.entries(raw)) {
    if (!/^\/([a-z0-9-]+(\/[a-z0-9-]+)*)?$/.test(route)) continue;
    if (typeof file !== 'string' || !/^[a-z0-9-]+(\/[a-z0-9-]+)*\.html$/.test(file)) continue;
    if (!existsSync(join(dir, file))) continue;
    pages.set(route, join(dir, file));
  }
  return pages;
}

/** Brauzerdagi ilova yo'llari — prerender qilinmaydi, lekin mavjud. */
const APP_SECTIONS = ['/kabinet', '/admin', '/kirish'];

/**
 * So'ralgan yo'lga qaysi fayl va qaysi holat (status) beriladi.
 * `file: null` — SPA qobig'i (`index.html`).
 *
 * Sof funksiya — sinovda tekshiriladi.
 */
export function resolvePage(
  path: string,
  pages: ReadonlyMap<string, string>,
): { file: string | null; status: 200 | 404 } {
  // `/narxlar/` va `/Narxlar` — o'sha sahifa (brauzerdagi router ham
  // shunday tushunadi).
  const clean = (path.length > 1 ? path.replace(/\/+$/, '') : path).toLowerCase() || '/';
  const file = pages.get(clean);
  if (file) return { file, status: 200 };

  // Prerender umuman yo'q bo'lsa — avvalgi xatti-harakat: hamma narsa 200.
  if (pages.size === 0) return { file: null, status: 200 };

  const isApp = APP_SECTIONS.some((s) => clean === s || clean.startsWith(`${s}/`));
  return { file: null, status: isApp ? 200 : 404 };
}

/**
 * Bu yo'lga `index.html` berilsinmi (SPA yo'naltirishi).
 *
 * ISTISNOLAR — ular 404 oladi:
 *  * `/api/` — noma'lum API yo'li HTML emas, JSON 404 qaytarishi kerak,
 *    aks holda ilova "server buzildi" deb tushunadi;
 *  * `/assets/` va kengaytmali fayllar (`.js`, `.map`, `.txt`…) —
 *    yangi joylashdan keyin eski sahifa o'chirilgan JS faylni so'rasa,
 *    unga HTML berilsa brauzer uni skript deb o'qib "Unexpected token <"
 *    bilan yiqiladi. Haqiqiy 404 bo'lsa brauzer buni to'g'ri tushunadi.
 *
 * Sof funksiya — sinovda tekshiriladi.
 */
export function isSpaRoute(path: string): boolean {
  if (path.startsWith('/api/') || path.startsWith('/assets/')) return false;
  const last = path.slice(path.lastIndexOf('/') + 1);
  return !/\.[a-z0-9]+$/i.test(last);
}

/**
 * Firebase uchun ruxsat etilgan manzillar.
 *
 * Helmet'ning odatiy CSP'sida `connect-src` yo'q, shuning uchun u
 * `default-src 'self'` ga tushadi va brauzer Firebase'ga chiqishni
 * BLOKLAYDI. Bu faqat ishlab chiqarishda chiqadigan xato: Vite'ning
 * ishlab chiqish serveri CSP qo'ymaydi.
 *
 * Realtime Database (2026-12-11): ega kabineti ma'lumotni brauzerdan
 * JONLI o'qiydi (WebSocket). Baza mintaqaviy (`*.firebasedatabase.app`),
 * eski loyihalar esa `*.firebaseio.com` da — ikkalasi ham. Ruxsatni
 * baza QOIDALARI tekshiradi (egasining tokeni), CSP faqat yo'lni ochadi.
 */
export const FIREBASE_CONNECT_SRC = [
  'https://identitytoolkit.googleapis.com',
  'https://securetoken.googleapis.com',
  'https://*.firebasedatabase.app',
  'wss://*.firebasedatabase.app',
  'https://*.firebaseio.com',
  'wss://*.firebaseio.com',
];

/**
 * WebSocket ishlamasa Realtime Database "long polling"ga o'tadi va
 * javobni `<script>` sifatida yuklaydi — zaxira yo'l ham ishlashi uchun.
 */
export const FIREBASE_SCRIPT_SRC = ['https://*.firebasedatabase.app', 'https://*.firebaseio.com'];
