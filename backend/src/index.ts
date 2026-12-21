import cors from 'cors';
import express, { type Request } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';

import { env } from './config/env.js';
import {
  describeWindow,
  hoursPerMonth,
  parseAwakeWindow,
  startKeepAwake,
  type KeepAwake,
} from './lib/keep-awake.js';
import { loggerOptions } from './lib/logger.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { employeesRouter } from './routes/employees.js';
import { healthRouter, pingRouter } from './routes/health.js';
import { licenseRouter } from './routes/license.js';
import { siteRouter } from './routes/site.js';
import { cabinetRouter } from './routes/cabinet.js';
import { telegramRouter } from './routes/telegram.js';
import { plansWithPrices } from './services/plan-prices.js';
import { getSiteSettings } from './services/site-settings.js';
import { initTelegram } from './services/telegram.js';
import { purgeExpiredArchives } from './services/tenant-admin.js';
import { FIREBASE_CONNECT_SRC, FIREBASE_SCRIPT_SRC, mountWeb, resolveWebDir } from './web.js';

const app = express();

// Render proxy ortida ishlaydi - haqiqiy mijoz IP'si shu sozlama bilan
// to'g'ri aniqlanadi (rate limit uchun muhim).
app.set('trust proxy', 1);

app.use(
  pinoHttp({
    // Daraja va MAXFIY maydonlarni yashirish — qarang: lib/logger.ts.
    ...loggerOptions(env.isProd),
    // Sog'liq tekshiruvi va uxlashga qarshi ping muntazam keladi -
    // loglarni bosib ketmasligi uchun jimlashtiramiz.
    autoLogging: {
      ignore: (req: { url?: string }) =>
        req.url === '/api/v1/health' || req.url === '/api/v1/ping',
    },
  }),
);

// Websayt shu servisdan tarqatilsa, brauzer Firebase Auth'ga chiqa
// olishi kerak. Helmet'ning odatiy CSP'sida `connect-src` yo'q va u
// `default-src 'self'` ga tushadi — natijada kirish so'rovi bloklanadi.
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'connect-src': ["'self'", ...FIREBASE_CONNECT_SRC],
        'script-src': ["'self'", ...FIREBASE_SCRIPT_SRC],
      },
    },
  }),
);
/**
 * So'rov shu servisning O'ZIDAN kelganmi.
 *
 * Websayt shu servisdan tarqatilganda uning origin'i `CORS_ORIGINS`
 * ro'yxatida bo'lmasligi mumkin - lekin u begona emas, o'zimiz.
 * `trust proxy` yoqilgani uchun `req.protocol` proksi ortida ham
 * to'g'ri sxemani beradi.
 */
function isSameOrigin(req: Request, origin: string): boolean {
  const host = req.get('host');
  return Boolean(host) && origin === `${req.protocol}://${host}`;
}

/**
 * CORS faqat `/api/` ga qo'llanadi - statik fayllarga u umuman kerak
 * emas va u yerda faqat xalaqit beradi.
 */
app.use(
  '/api/',
  cors((req, cb) => {
    const origin = req.headers.origin;

    // Origin yo'q = mobil ilova yoki server-to-server. Ularga ruxsat,
    // chunki CORS brauzer himoyasi - ilovaga aloqasi yo'q.
    if (
      !origin ||
      env.corsOrigins.includes(origin) ||
      isSameOrigin(req as Request, origin)
    ) {
      return cb(null, { origin: true, credentials: true });
    }

    // Rad etamiz, lekin XATOLIK TASHLAMAYMIZ. `throw` qilinsa Express
    // 500 qaytaradi va begona sayt bizning servisimizni xato holatga
    // tushira oladi. To'g'ri xatti-harakat - CORS sarlavhasini
    // qo'ymaslik; javobni o'qishni brauzerning o'zi to'xtatadi.
    cb(null, { origin: false });
  }),
);
app.use(express.json({ limit: '1mb' }));

// Sog'liq tekshiruvi va uxlashga qarshi ping so'rov CHEKLOVIDAN OLDIN
// ulanadi.
//
// Bu shunchaki qulaylik emas: mijozlar yuki chegarani to'ldirsa,
// Render'ning sog'liq tekshiruvi ham 429 olardi va u buni "xizmat
// nosog'lom" deb tushunib, servisni qayta ishga tushirardi — aynan eng
// band paytda. Ikkala yo'l ham arzon va maxfiy ma'lumot qaytarmaydi.
app.use('/api/v1', pingRouter);
app.use('/api/v1', healthRouter);
// Telegram webhook ham cheklovdan oldin: ko'p xodim bir vaqtda "Videoni
// ko'rish" bossa, yangilanishlar Telegram'ning bir necha manzilidan
// keladi. Himoya — maxfiy kalit (qarang: routes/telegram.ts).
app.use('/api/v1', telegramRouter);

app.use(
  '/api/',
  rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      ok: false,
      error: { code: 'rate_limited', message: 'Juda ko\'p so\'rov yuborildi.' },
    },
  }),
);

app.use('/api/v1/admin', adminRouter);
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/employees', employeesRouter);
app.use('/api/v1/license', licenseRouter);
app.use('/api/v1/site', siteRouter);
app.use('/api/v1/cabinet', cabinetRouter);

// Websayt (agar yig'ilgan bo'lsa) - API yo'llaridan KEYIN, xatolik
// ishlovchisidan OLDIN.
const webDir = resolveWebDir(process.env.WEB_DIR);
if (webDir) mountWeb(app, webDir);

app.use(notFoundHandler);
app.use(errorHandler);

const server = app.listen(env.PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`[cscrm-api] ${env.NODE_ENV} — http://localhost:${env.PORT}`);
});

// Render'ning kirish nuqtasi ulanishlarni qayta ishlatadi (keep-alive).
// Node sukut bo'yicha bo'sh ulanishni 5 soniyada yopadi — proksi aynan
// shu paytda so'rov yuborsa, foydalanuvchi 502 oladi. Render tavsiyasi:
// ikkalasi ham 120 soniya, `headersTimeout` esa undan biroz ko'p.
server.keepAliveTimeout = 120_000;
server.headersTimeout = 121_000;

let keepAwake: KeepAwake | null = null;

/**
 * Arxivda 30 kundan ortiq turgan bizneslarni o'chirish.
 *
 * FAQAT PROD SERVERDA. Ishlab chiquvchi kompyuterida backend jonli
 * baza kaliti bilan ishga tushirilsa ham, u hech narsani o'chirmasligi
 * kerak — o'chirish qaytarib bo'lmaydi.
 *
 * Ishga tushgandan 1 daqiqa keyin (bepul tarifda server tez-tez qayta
 * ishga tushadi) va har 6 soatda. Qayta chaqirish xavfsiz.
 */
if (env.isProd) {
  const runPurge = () => {
    purgeExpiredArchives(Date.now())
      .then((ids) => {
        // eslint-disable-next-line no-console
        if (ids.length > 0) console.log(`[cscrm] arxivdan o'chirildi: ${ids.length} ta biznes`);
      })
      .catch((err: unknown) => {
        // eslint-disable-next-line no-console
        console.error('[cscrm] arxivni tozalab bo\'lmadi', err);
      });
  };
  setTimeout(runPurge, 60_000).unref();
  setInterval(runPurge, 6 * 60 * 60 * 1000).unref();

  // Bazani oldindan "isitish": ulanish (token + WebSocket) va sayt har
  // ochilganda so'raydigan ma'lumot (narxlar, yuklab olish sozlamalari)
  // keshga tushadi. Servis uxlab-uyg'ongandan keyingi birinchi mehmon
  // buni kutmaydi. Xato bo'lsa — jim: so'rov kelganda o'zi qayta urinadi.
  const warmStart = Date.now();
  Promise.allSettled([plansWithPrices(), getSiteSettings()]).then(() => {
    // eslint-disable-next-line no-console
    console.log(`[cscrm] baza tayyor: ${Date.now() - warmStart} ms`);
  });

  // Bepul tarifda uyg'oq tutish (batafsil: lib/keep-awake.ts). Faqat
  // Render'da: o'z ochiq manzili bo'lmasa (mahalliy kompyuter) ishlamaydi.
  const awakeWindow = parseAwakeWindow(env.KEEP_AWAKE);
  if (env.RENDER_EXTERNAL_URL && awakeWindow && awakeWindow !== 'invalid') {
    keepAwake = startKeepAwake({
      url: `${env.RENDER_EXTERNAL_URL.replace(/\/+$/, '')}/api/v1/ping`,
      window: awakeWindow,
      onError: (message) => {
        // eslint-disable-next-line no-console
        console.warn(`[cscrm] uygʻoq tutish pingi oʻtmadi: ${message}`);
      },
    });
    // eslint-disable-next-line no-console
    console.log(
      `[cscrm] uygʻoq tutish: ${describeWindow(awakeWindow)}, oyiga ~${hoursPerMonth(awakeWindow)} soat ` +
        '(bepul tarif chegarasi — 750)',
    );
  }

  // Telegram bot: webhook, buyruqlar, tavsif. Mahalliy kompyuterda
  // CHAQIRILMAYDI — webhook jonli botning xabarlarini o'ziga tortardi.
  initTelegram()
    .then((state) => {
      // eslint-disable-next-line no-console
      console.log(`[cscrm] telegram bot: ${state}`);
    })
    .catch((err: unknown) => {
      // eslint-disable-next-line no-console
      console.error('[cscrm] telegram botni sozlab boʻlmadi', err instanceof Error ? err.message : err);
    });
}

// Render deploy paytida SIGTERM yuboradi: joriy so'rovlarni tugatib,
// keyin chiqamiz (aks holda foydalanuvchi uzilib qolgan javob oladi).
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    keepAwake?.stop();
    server.close(() => process.exit(0));
    // Bo'sh turgan keep-alive ulanishlar 120 soniya kutdirmasin.
    server.closeIdleConnections();
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
