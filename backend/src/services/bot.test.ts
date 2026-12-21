import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import {
  BULK_PAUSE_MS,
  LINKS,
  MAX_BULK_CHATS,
  TEXT,
  deepLink,
  esc,
  handleUpdate,
  isApk,
  parseCommand,
  parseRelease,
  parseStart,
  publishRelease,
  releaseCaption,
  videoOf,
  type BotContext,
} from './bot.js';
import { availableLessons, parseCatalog, uzText, type Lesson } from './bot-lessons.js';
import type { BotAdmin, BotRelease, BotStore, BotVideo } from './bot-store.js';
import { TelegramError, type TelegramApi, type TgCallbackQuery, type TgMessage, type TgUpdate } from './telegram-api.js';

// --- Soxta Telegram va xotiradagi ombor ---

interface Call {
  method: string;
  params: Record<string, unknown>;
}

function fakeApi(): TelegramApi & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    async call<T>(method: string, params: Record<string, unknown> = {}) {
      calls.push({ method, params });
      return true as T;
    },
  };
}

function memoryStore(): BotStore & {
  admins: Map<number, BotAdmin>;
  codes: Map<string, { by: string; expiresAt: number }>;
  videos: Map<string, BotVideo>;
  releases: Map<string, BotRelease>;
} {
  const admins = new Map<number, BotAdmin>();
  const codes = new Map<string, { by: string; expiresAt: number }>();
  const videos = new Map<string, BotVideo>();
  const releases = new Map<string, BotRelease>();
  return {
    admins,
    codes,
    videos,
    releases,
    async isAdmin(id) {
      return admins.has(id);
    },
    async listAdmins() {
      return [...admins.values()];
    },
    async addAdmin(a) {
      admins.set(a.id, a);
    },
    async removeAdmin(id) {
      admins.delete(id);
    },
    async saveLinkCode(code, by, expiresAt) {
      codes.set(code, { by, expiresAt });
    },
    async takeLinkCode(code, now) {
      const c = codes.get(code);
      codes.delete(code);
      return c && c.expiresAt >= now ? c.by : null;
    },
    async listVideos() {
      return [...videos.values()];
    },
    async getVideo(id) {
      return videos.get(id) ?? null;
    },
    async saveVideo(v) {
      videos.set(v.id, v);
    },
    async deleteVideo(id) {
      videos.delete(id);
    },
    async listReleases() {
      return [...releases.values()].sort((a, b) => b.build - a.build);
    },
    async getRelease(id) {
      return releases.get(id) ?? null;
    },
    async saveRelease(r) {
      releases.set(r.id, r);
    },
    async deleteRelease(id) {
      releases.delete(id);
    },
  };
}

const NOW = 1_765_000_000_000;
const ADMIN = { id: 111, first_name: 'Afzal', username: 'afzal' };
const USER = { id: 222, first_name: 'Sardor' };

function video(over: Partial<BotVideo> = {}): BotVideo {
  return {
    id: 'vid1',
    title: 'Yuvish boʻlimi',
    fileId: 'FILE_VIDEO',
    fileUniqueId: 'U_VIDEO',
    method: 'video',
    duration: 95,
    size: 1000,
    audience: 'all',
    published: true,
    publishedAt: NOW - 10,
    key: null,
    createdAt: NOW - 100,
    by: ADMIN.id,
    ...over,
  };
}

function release(over: Partial<BotRelease> = {}): BotRelease {
  return {
    id: 'rel1',
    version: '1.1.0',
    build: 261210153,
    notes: 'Faoliyatim yangilandi',
    fileId: 'FILE_APK',
    fileUniqueId: 'U_APK',
    fileName: 'cscrm-1.1.0-261210153.apk',
    size: 60_000_000,
    createdAt: NOW - 100,
    by: ADMIN.id,
    publishedAt: NOW - 50,
    ...over,
  };
}

let api: ReturnType<typeof fakeApi>;
let store: ReturnType<typeof memoryStore>;
let announced: BotRelease[];
let linked: number[];
let ids: number;
let jobs: Promise<void>[];
let bulkChats: Set<number>;
let pauses: number[];

/** Sinov katalogi: saytdagi tuzilish (bo'limlar, tartib), lekin qisqa. */
const CATALOG: Lesson[] = [
  { id: 'umumiy', title: 'CSCRM bilan tanishuv', summary: "Ilova qanday ishlaydi.", group: 'umumiy', duration: 203 },
  { id: 'b-01', title: "Ro'yxatdan o'tish", summary: "Biznesni ro'yxatdan o'tkazish.", group: 'boshqaruvchi', duration: 89 },
  { id: 'b-02', title: 'Xizmatlar va narxlar', summary: '', group: 'boshqaruvchi', duration: 98 },
  { id: 'b-03', title: 'Ishxonam qoidalari', summary: '', group: 'boshqaruvchi', duration: 121 },
  { id: 'x-01', title: 'Ilovaga kirish', summary: '', group: 'xodim', duration: 110 },
];

function ctx(): BotContext {
  return {
    api,
    store,
    username: 'cscrm_bot',
    now: () => NOW,
    newId: () => `id${++ids}`,
    announceRelease: async (r) => {
      announced.push(r);
      return 7;
    },
    onAdminLinked: async (chatId) => {
      linked.push(chatId);
    },
    background: (task) => {
      jobs.push(task());
    },
    bulkChats,
    sleep: async (ms) => {
      pauses.push(ms);
    },
    catalog: CATALOG,
  };
}

/** Fondagi ishlar (barcha darslarni yuborish) tugashini kutadi. */
const settle = async () => {
  await Promise.all(jobs);
};

function callback(data: string, over: Partial<TgCallbackQuery> = {}): TgUpdate {
  return {
    update_id: 5,
    callback_query: {
      id: 'q',
      from: USER,
      data,
      message: { message_id: 50, chat: { id: USER.id, type: 'private' }, text: 'menyu' },
      ...over,
    },
  };
}

type Keyboard = { text: string; callback_data?: string; url?: string }[][];
const keyboardOf = (call: Call | undefined): Keyboard =>
  ((call?.params.reply_markup as { inline_keyboard?: Keyboard } | undefined)?.inline_keyboard ?? []);
const buttons = (call: Call | undefined) => keyboardOf(call).flat();

function message(from: { id: number; first_name: string }, over: Partial<TgMessage> = {}): TgUpdate {
  return {
    update_id: 1,
    message: { message_id: 10, from, chat: { id: from.id, type: 'private' }, ...over },
  };
}

const sent = (method: string) => api.calls.filter((c) => c.method === method);
const lastText = () => String(sent('sendMessage').at(-1)?.params.text ?? '');

beforeEach(() => {
  api = fakeApi();
  store = memoryStore();
  announced = [];
  linked = [];
  ids = 0;
  jobs = [];
  bulkChats = new Set();
  pauses = [];
});

// --- Sof yordamchilar ---

describe('parseStart', () => {
  it('payload bilan va payloadsiz', () => {
    assert.equal(parseStart('/start'), '');
    assert.equal(parseStart('/start v_abc'), 'v_abc');
    assert.equal(parseStart('  /start apk  '), 'apk');
    assert.equal(parseStart('/start@cscrm_bot link_x'), 'link_x');
  });

  it('boshqa matn — null', () => {
    assert.equal(parseStart('salom'), null);
    assert.equal(parseStart('/videolar'), null);
    assert.equal(parseStart('/starting'), null);
    assert.equal(parseStart(undefined), null);
  });
});

describe('parseRelease — APK versiyasi', () => {
  it('fayl nomidan (build_apk.sh beradigan nom)', () => {
    assert.deepEqual(parseRelease(undefined, 'cscrm-1.1.0-261210153.apk'), {
      version: '1.1.0',
      build: 261210153,
      notes: '',
    });
  });

  it("izohdan — qolgan qismi yangiliklar bo'ladi", () => {
    assert.deepEqual(parseRelease('1.2.0+261212090 — Kassa tezlashdi\nYangi hisobot', 'app-release.apk'), {
      version: '1.2.0',
      build: 261212090,
      notes: 'Kassa tezlashdi\nYangi hisobot',
    });
  });

  it('versiya fayl nomida, izoh — yangiliklar', () => {
    assert.deepEqual(parseRelease('Yangi Faoliyatim', 'cscrm-1.1.0-261210153.apk')?.notes, 'Yangi Faoliyatim');
  });

  it("versiyasiz yoki aql bovar qilmaydigan build — null", () => {
    assert.equal(parseRelease('yangi versiya', 'app-release.apk'), null);
    assert.equal(parseRelease(undefined, 'cscrm-1.1.0-0.apk'), null);
    assert.equal(parseRelease(undefined, 'cscrm-1.1.0-9999999999.apk'), null);
  });
});

describe('isApk / videoOf', () => {
  it('APK — MIME yoki kengaytma bo\'yicha', () => {
    assert.ok(isApk({ file_id: 'a', file_unique_id: 'b', mime_type: 'application/vnd.android.package-archive' }));
    assert.ok(isApk({ file_id: 'a', file_unique_id: 'b', file_name: 'X.APK' }));
    assert.ok(!isApk({ file_id: 'a', file_unique_id: 'b', file_name: 'x.pdf' }));
    assert.ok(!isApk(undefined));
  });

  it('video, animatsiya yoki video-fayl', () => {
    const f = { file_id: 'f', file_unique_id: 'u' };
    const m = (over: Partial<TgMessage>): TgMessage => ({ message_id: 1, chat: { id: 1, type: 'private' }, ...over });
    assert.equal(videoOf(m({ video: f }))?.method, 'video');
    assert.equal(videoOf(m({ animation: f }))?.method, 'animation');
    assert.equal(videoOf(m({ document: { ...f, mime_type: 'video/mp4' } }))?.method, 'document');
    assert.equal(videoOf(m({ document: { ...f, mime_type: 'application/pdf' } })), null);
  });
});

/** Telegram ko'rsatadigan matn: teglarsiz, belgilar ochilgan. */
const visible = (html: string) =>
  html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

describe('releaseCaption', () => {
  it("Telegram izoh chegarasi (1024 ko'rinadigan belgi) oshmaydi", () => {
    const caption = releaseCaption(release({ notes: 'x'.repeat(5000) }));
    assert.ok(visible(caption).length <= 1024);
    assert.ok(visible(caption).startsWith('📲 CSCRM 1.1.0 — Android ilovasi'));
  });

  it('yangiliklar matni HTML sifatida emas, oddiy matn sifatida chiqadi', () => {
    const caption = releaseCaption(release({ notes: 'Kassa <tezroq> & qulayroq' }));
    assert.ok(caption.includes('Kassa &lt;tezroq&gt; &amp; qulayroq'));
    assert.ok(visible(caption).length <= 1024);
  });
});

describe('matn yordamchilari', () => {
  it('esc — HTML belgilari', () => {
    assert.equal(esc('a < b & c > d'), 'a &lt; b &amp; c &gt; d');
  });

  it('uzText — rasmiy imlo: oʻ, gʻ va tutuq belgisi', () => {
    assert.equal(uzText("Ro'yxatdan o'tish"), 'Roʻyxatdan oʻtish');
    assert.equal(uzText("Mijoz qo'ng'iroq qilsa"), 'Mijoz qoʻngʻiroq qilsa');
    assert.equal(uzText("E'lon va ma'lumot"), 'Eʼlon va maʼlumot');
    assert.equal(uzText('Oʻzgarmas'), 'Oʻzgarmas');
  });

  it('parseCommand — buyruq nomi, bot nomi va qo\'shimchasiz', () => {
    assert.equal(parseCommand('/darslar'), 'darslar');
    assert.equal(parseCommand('/Ilova@cscrmuz_bot'), 'ilova');
    assert.equal(parseCommand('/aloqa iltimos'), 'aloqa');
    assert.equal(parseCommand('salom /darslar'), null);
    assert.equal(parseCommand(undefined), null);
  });
});

describe('darslar katalogi', () => {
  it("parseCatalog — noto'g'ri va takror yozuvlar tashlanadi", () => {
    const parsed = parseCatalog([
      { id: 'umumiy', title: 'Tanishuv', summary: 'x', group: 'umumiy', duration: 10.4 },
      { id: 'umumiy', title: 'Takror', group: 'umumiy', duration: 5 },
      { id: 'Yomon ID', title: 'X', group: 'umumiy' },
      { id: 'b-01', title: '', group: 'boshqaruvchi' },
      { id: 'b-02', title: 'Begona bo\'lim', group: 'mehmon' },
      { id: 'x-01', title: 'Kirish', group: 'xodim' },
      null,
    ]);
    assert.deepEqual(
      parsed.map((l) => [l.id, l.duration]),
      [
        ['umumiy', 10],
        ['x-01', 0],
      ],
    );
    assert.deepEqual(parseCatalog({ not: 'array' }), []);
  });

  it("availableLessons — katalog tartibida, raqam saytdagidek, kalit bo'yicha eng yangi video", () => {
    const items = availableLessons(
      [
        video({ id: 'a', key: 'b-03', createdAt: 5 }),
        video({ id: 'b', key: 'b-01', createdAt: 1 }),
        video({ id: 'c', key: 'b-01', createdAt: 9 }),
        video({ id: 'd', key: 'begona', createdAt: 9 }),
        video({ id: 'e', key: null, createdAt: 9 }),
      ],
      CATALOG,
    );
    assert.deepEqual(
      items.map((i) => [i.lesson.id, i.video.id, i.number]),
      [
        ['b-01', 'c', 1],
        ['b-03', 'a', 3],
      ],
    );
  });
});

// --- Oddiy foydalanuvchi ---

describe('/start — ilovadagi tugmalar', () => {
  it('video HIMOYALANGAN holda keladi', async () => {
    await store.saveVideo(video());
    await handleUpdate(message(USER, { text: '/start v_vid1' }), ctx());
    const call = sent('sendVideo')[0];
    assert.ok(call, 'video yuborilishi kerak');
    assert.equal(call.params.video, 'FILE_VIDEO');
    assert.equal(call.params.chat_id, USER.id);
    assert.equal(call.params.protect_content, true);
  });

  it('e\'lon qilinmagan video ham havola orqali ochiladi (xabardagi tugma)', async () => {
    await store.saveVideo(video({ published: false }));
    await handleUpdate(message(USER, { text: '/start v_vid1' }), ctx());
    assert.equal(sent('sendVideo').length, 1);
  });

  it('animatsiya va fayl ko\'rinishidagi video — o\'z usuli bilan', async () => {
    await store.saveVideo(video({ id: 'a1', method: 'animation' }));
    await store.saveVideo(video({ id: 'd1', method: 'document' }));
    await handleUpdate(message(USER, { text: '/start v_a1' }), ctx());
    await handleUpdate(message(USER, { text: '/start v_d1' }), ctx());
    assert.equal(sent('sendAnimation')[0]?.params.protect_content, true);
    assert.equal(sent('sendDocument')[0]?.params.protect_content, true);
  });

  it('saytdagi havola (kalit) — shu kalitli ENG YANGI video, himoyalangan', async () => {
    await store.saveVideo(video({ id: 'old', key: 'umumiy', fileId: 'F_OLD', createdAt: NOW - 500 }));
    await store.saveVideo(video({ id: 'new', key: 'umumiy', fileId: 'F_NEW', createdAt: NOW - 50 }));
    await store.saveVideo(video({ id: 'other', key: 'kassa', fileId: 'F_KASSA', createdAt: NOW }));
    await handleUpdate(message(USER, { text: '/start v_umumiy' }), ctx());
    const call = sent('sendVideo')[0];
    assert.equal(call?.params.video, 'F_NEW');
    assert.equal(call?.params.protect_content, true);
  });

  it("id va kalit bir xil bo'lsa — id ustun (eski havolalar buzilmaydi)", async () => {
    await store.saveVideo(video({ id: 'kassa', key: null, fileId: 'F_ID' }));
    await store.saveVideo(video({ id: 'v2', key: 'kassa', fileId: 'F_KEY', createdAt: NOW }));
    await handleUpdate(message(USER, { text: '/start v_kassa' }), ctx());
    assert.equal(sent('sendVideo')[0]?.params.video, 'F_ID');
  });

  it("o'chirilgan video — tushuntirish", async () => {
    await handleUpdate(message(USER, { text: '/start v_yoq' }), ctx());
    assert.equal(sent('sendVideo').length, 0);
    assert.equal(lastText(), TEXT.videoMissing);
  });

  it("APK — eng yangi E'LON QILINGAN versiya, himoyasiz (o'rnatish uchun)", async () => {
    await store.saveRelease(release());
    await store.saveRelease(release({ id: 'rel2', build: 261212000, publishedAt: null, fileId: 'FILE_NEW' }));
    await handleUpdate(message(USER, { text: '/start apk' }), ctx());
    const call = sent('sendDocument')[0];
    assert.equal(call?.params.document, 'FILE_APK');
    assert.equal(call?.params.protect_content, false);
  });

  it("versiya yo'q — tushuntirish", async () => {
    await handleUpdate(message(USER, { text: '/start apk' }), ctx());
    assert.equal(lastText(), TEXT.noRelease);
  });

  it("oddiy /start — salomlashuv va yuklab olish tugmasi", async () => {
    await store.saveRelease(release());
    await handleUpdate(message(USER, { text: '/start' }), ctx());
    const call = sent('sendMessage')[0]!;
    assert.equal(call.params.text, TEXT.welcome);
    const keyboard = (call.params.reply_markup as { inline_keyboard: { callback_data: string }[][] }).inline_keyboard;
    assert.equal(keyboard[0]?.[0]?.callback_data, 'apk');
  });

  it("begona odam yuborgan video SAQLANMAYDI — bosh menyu ko'rsatiladi", async () => {
    await handleUpdate(
      message(USER, { video: { file_id: 'X', file_unique_id: 'UX' }, caption: 'Mening videoim' }),
      ctx(),
    );
    assert.equal(store.videos.size, 0);
    assert.equal(lastText(), TEXT.menu);
    assert.ok(buttons(sent('sendMessage').at(-1)).some((b) => b.callback_data === 'vl'));
  });

  it('guruhdagi xabarlar e\'tiborga olinmaydi', async () => {
    await handleUpdate(
      { update_id: 1, message: { message_id: 1, from: ADMIN, chat: { id: -5, type: 'group' }, text: '/start' } },
      ctx(),
    );
    assert.equal(api.calls.length, 0);
  });

  it('"Yuklab olish" tugmasi (callback) — APK yuboriladi', async () => {
    await store.saveRelease(release());
    await handleUpdate(
      { update_id: 2, callback_query: { id: 'q1', from: USER, data: 'apk', message: { message_id: 5, chat: { id: USER.id, type: 'private' } } } },
      ctx(),
    );
    assert.equal(sent('answerCallbackQuery').length, 1);
    assert.equal(sent('sendDocument')[0]?.params.document, 'FILE_APK');
  });
});

// --- Boshqaruvchini bog'lash ---

describe("boshqaruvchini bog'lash", () => {
  it("to'g'ri kod — bog'lanadi, kod qayta ishlamaydi", async () => {
    await store.saveLinkCode('KOD123', 'panel_uid', NOW + 60_000);
    await handleUpdate(message(ADMIN, { text: '/start link_KOD123' }), ctx());
    assert.equal(store.admins.get(ADMIN.id)?.linkedBy, 'panel_uid');
    assert.equal(store.admins.get(ADMIN.id)?.username, 'afzal');
    assert.deepEqual(linked, [ADMIN.id]);
    assert.ok(lastText().includes('bogʻlandi'));

    await handleUpdate(message(USER, { text: '/start link_KOD123' }), ctx());
    assert.equal(store.admins.has(USER.id), false);
    assert.equal(lastText(), TEXT.linkBad);
  });

  it("eskirgan kod — bog'lanmaydi", async () => {
    await store.saveLinkCode('ESKI', 'panel_uid', NOW - 1);
    await handleUpdate(message(USER, { text: '/start link_ESKI' }), ctx());
    assert.equal(store.admins.size, 0);
    assert.equal(lastText(), TEXT.linkBad);
  });
});

// --- Boshqaruvchi yuklaydi ---

describe('boshqaruvchi video va APK yuboradi', () => {
  beforeEach(async () => {
    await store.addAdmin({ id: ADMIN.id, name: 'Afzal', username: 'afzal', linkedAt: 1, linkedBy: 'u' });
  });

  it("video saqlanadi: e'lon qilinmagan, hammaga, havola bilan", async () => {
    await handleUpdate(
      message(ADMIN, {
        video: { file_id: 'F1', file_unique_id: 'U1', duration: 120, file_size: 5000 },
        caption: 'Dastavchik uchun qoʻllanma\nqoʻshimcha izoh',
      }),
      ctx(),
    );
    const saved = [...store.videos.values()][0]!;
    assert.equal(saved.title, 'Dastavchik uchun qoʻllanma');
    assert.equal(saved.fileId, 'F1');
    assert.equal(saved.published, false);
    assert.equal(saved.audience, 'all');
    assert.equal(saved.duration, 120);
    assert.ok(lastText().includes(deepLink('cscrm_bot', `v_${saved.id}`)));
  });

  it('izohdagi #teg — saytdagi dars kaliti; sarlavhaga tushmaydi', async () => {
    await handleUpdate(
      message(ADMIN, {
        video: { file_id: 'F1', file_unique_id: 'U1' },
        caption: 'CSCRM bilan tanishuv #Umumiy\nqoʻshimcha izoh',
      }),
      ctx(),
    );
    const saved = [...store.videos.values()][0]!;
    assert.equal(saved.title, 'CSCRM bilan tanishuv');
    assert.equal(saved.key, 'umumiy');
    assert.ok(lastText().includes(deepLink('cscrm_bot', 'v_umumiy')));
  });

  it("teg alohida qatorda bo'lsa ham topiladi; noto'g'ri teg — kalitsiz", async () => {
    await handleUpdate(
      message(ADMIN, { video: { file_id: 'F1', file_unique_id: 'U1' }, caption: '#boshqaruvchi-08-kassa\nKassa' }),
      ctx(),
    );
    await handleUpdate(
      message(ADMIN, { video: { file_id: 'F2', file_unique_id: 'U2' }, caption: 'Chiqimlar #-yomon-' }),
      ctx(),
    );
    const [a, b] = [...store.videos.values()];
    assert.equal(a!.title, 'Kassa');
    assert.equal(a!.key, 'boshqaruvchi-08-kassa');
    assert.equal(b!.key, null);
  });

  it("avval kalitsiz saqlangan video teg bilan qayta yuborilsa — kalit qo'shiladi", async () => {
    await handleUpdate(message(ADMIN, { video: { file_id: 'F1', file_unique_id: 'U1' }, caption: 'Kassa' }), ctx());
    await handleUpdate(message(ADMIN, { video: { file_id: 'F1', file_unique_id: 'U1' }, caption: 'Kassa #kassa' }), ctx());
    assert.equal(store.videos.size, 1);
    assert.equal([...store.videos.values()][0]!.key, 'kassa');
    assert.ok(lastText().includes(deepLink('cscrm_bot', 'v_kassa')));
  });

  it('bir video ikki marta yuborilsa — bitta yozuv', async () => {
    const upd = message(ADMIN, { video: { file_id: 'F1', file_unique_id: 'U1' }, caption: 'A' });
    await handleUpdate(upd, ctx());
    await handleUpdate(message(ADMIN, { video: { file_id: 'F1b', file_unique_id: 'U1' }, caption: 'B' }), ctx());
    assert.equal(store.videos.size, 1);
    assert.ok(lastText().includes('avval saqlangan'));
  });

  it("izohsiz video — fayl nomi yoki sana nom bo'ladi", async () => {
    await handleUpdate(
      message(ADMIN, { document: { file_id: 'F2', file_unique_id: 'U2', mime_type: 'video/mp4', file_name: 'kassa.mp4' } }),
      ctx(),
    );
    assert.equal([...store.videos.values()][0]?.title, 'kassa');
    assert.equal([...store.videos.values()][0]?.method, 'document');
  });

  it("APK saqlanadi va e'lon qilish tugmasi beriladi", async () => {
    await handleUpdate(
      message(ADMIN, {
        document: { file_id: 'A1', file_unique_id: 'UA1', file_name: 'cscrm-1.1.0-261210153.apk', file_size: 61_000_000 },
        caption: 'Faoliyatim yangilandi',
      }),
      ctx(),
    );
    const saved = [...store.releases.values()][0]!;
    assert.equal(saved.version, '1.1.0');
    assert.equal(saved.build, 261210153);
    assert.equal(saved.notes, 'Faoliyatim yangilandi');
    assert.equal(saved.publishedAt, null);
    const keyboard = sent('sendMessage').at(-1)?.params.reply_markup as { inline_keyboard: { callback_data: string }[][] };
    assert.equal(keyboard.inline_keyboard[0]?.[0]?.callback_data, `rel:${saved.id}`);
  });

  it('versiyasi aniqlanmagan APK saqlanmaydi', async () => {
    await handleUpdate(
      message(ADMIN, { document: { file_id: 'A1', file_unique_id: 'UA1', file_name: 'app-release.apk' } }),
      ctx(),
    );
    assert.equal(store.releases.size, 0);
    assert.equal(lastText(), TEXT.noVersion);
  });

  it("e'lon qilinganidan eski APK — saqlanadi, lekin e'lon tugmasi yo'q", async () => {
    await store.saveRelease(release({ build: 261212000 }));
    await handleUpdate(
      message(ADMIN, { document: { file_id: 'A2', file_unique_id: 'UA2', file_name: 'cscrm-1.1.0-261210153.apk' } }),
      ctx(),
    );
    assert.equal(store.releases.size, 2);
    assert.equal(sent('sendMessage').at(-1)?.params.reply_markup, undefined);
    assert.ok(lastText().includes('eʼlon qilib boʻlmaydi'));
  });

  it('/videolar va /versiya — ro\'yxatlar', async () => {
    await store.saveVideo(video());
    await store.saveRelease(release());
    await handleUpdate(message(ADMIN, { text: '/videolar' }), ctx());
    assert.ok(lastText().includes('Yuvish boʻlimi'));
    await handleUpdate(message(ADMIN, { text: '/versiya' }), ctx());
    assert.ok(lastText().includes('1.1.0 (261210153)'));
  });

  it("boshqa matn — yordam", async () => {
    await handleUpdate(message(ADMIN, { text: 'salom' }), ctx());
    assert.equal(lastText(), TEXT.adminHelp);
  });
});

// --- Versiyani e'lon qilish ---

describe("versiyani e'lon qilish", () => {
  it("boshqaruvchi tugmani bossa — e'lon qilinadi va bildirishnoma ketadi", async () => {
    await store.addAdmin({ id: ADMIN.id, name: 'Afzal', username: null, linkedAt: 1, linkedBy: 'u' });
    await store.saveRelease(release({ publishedAt: null }));
    await handleUpdate(
      { update_id: 3, callback_query: { id: 'q', from: ADMIN, data: 'rel:rel1', message: { message_id: 9, chat: { id: ADMIN.id, type: 'private' } } } },
      ctx(),
    );
    assert.equal(store.releases.get('rel1')?.publishedAt, NOW);
    assert.equal(announced.length, 1);
    assert.equal(sent('editMessageReplyMarkup').length, 1);
    assert.ok(lastText().includes('7 ta telefonga'));
  });

  it("begona odam e'lon qila olmaydi", async () => {
    await store.saveRelease(release({ publishedAt: null }));
    await handleUpdate(
      { update_id: 4, callback_query: { id: 'q', from: USER, data: 'rel:rel1' } },
      ctx(),
    );
    assert.equal(store.releases.get('rel1')?.publishedAt, null);
    assert.equal(announced.length, 0);
    assert.equal(sent('answerCallbackQuery')[0]?.params.text, TEXT.noRights);
  });

  it('publishRelease: ikkinchi marta va eski versiya — rad', async () => {
    await store.saveRelease(release({ id: 'old', build: 100, publishedAt: null }));
    await store.saveRelease(release({ id: 'new', build: 200, publishedAt: null }));
    assert.equal((await publishRelease(store, 'new', NOW)).ok, true);
    const again = await publishRelease(store, 'new', NOW);
    assert.equal(again.ok ? 'ok' : again.reason, 'already');
    const older = await publishRelease(store, 'old', NOW);
    assert.equal(older.ok ? 'ok' : older.reason, 'not_newer');
    const missing = await publishRelease(store, 'yoq', NOW);
    assert.equal(missing.ok ? 'ok' : missing.reason, 'not_found');
  });
});

// --- Bosh menyu, darslar va aloqa ---

/** Katalogdagi darslar botga yuklangan holat: umumiy, b-01, b-02, b-03, x-01. */
async function uploadCatalog(except: string[] = []) {
  let n = 0;
  for (const l of CATALOG) {
    if (except.includes(l.id)) continue;
    n += 1;
    await store.saveVideo(video({ id: `lv${n}`, key: l.id, fileId: `F_${l.id}`, fileUniqueId: `U_${l.id}`, createdAt: NOW - 1000 + n }));
  }
}

describe('bosh menyu', () => {
  it('/start — salomlashuv: ilova, darslar, veb-versiya, sayt va aloqa', async () => {
    await store.saveRelease(release());
    await handleUpdate(message(USER, { text: '/start' }), ctx());
    const call = sent('sendMessage')[0];
    assert.equal(call?.params.parse_mode, 'HTML');
    const all = buttons(call);
    assert.deepEqual(
      all.map((b) => b.callback_data ?? b.url),
      ['apk', 'vl', LINKS.webApp, LINKS.site, 'help'],
    );
  });

  it("versiya e'lon qilinmagan bo'lsa — yuklab olish tugmasi chiqmaydi", async () => {
    await handleUpdate(message(USER, { text: '/start' }), ctx());
    assert.ok(!buttons(sent('sendMessage')[0]).some((b) => b.callback_data === 'apk'));
  });

  it("menyu tugmalari xabarning o'zini yangilaydi (chat to'lmaydi)", async () => {
    await handleUpdate(callback('help'), ctx());
    const edit = sent('editMessageText')[0];
    assert.equal(edit?.params.text, TEXT.contact);
    assert.equal(edit?.params.message_id, 50);
    assert.equal(sent('sendMessage').length, 0);
    assert.equal(sent('answerCallbackQuery').length, 1);

    await handleUpdate(callback('m'), ctx());
    assert.equal(sent('editMessageText')[1]?.params.text, TEXT.menu);
  });

  it("video ostidagi tugma — yangi xabar (videoni matnga aylantirib bo'lmaydi)", async () => {
    await uploadCatalog();
    await handleUpdate(
      callback('vl', { message: { message_id: 51, chat: { id: USER.id, type: 'private' }, video: { file_id: 'F', file_unique_id: 'U' } } }),
      ctx(),
    );
    assert.equal(sent('editMessageText').length, 0);
    assert.ok(lastText().includes('Video darslar'));
  });

  it("menyu o'zgarmagan bo'lsa — xato yutiladi, yangi xabar yuborilmaydi", async () => {
    const base = fakeApi();
    api = {
      calls: base.calls,
      async call<T>(method: string, params: Record<string, unknown> = {}) {
        base.calls.push({ method, params });
        if (method === 'editMessageText') {
          throw new TelegramError(method, 400, 'Bad Request: message is not modified');
        }
        return true as T;
      },
    };
    await handleUpdate(callback('m'), ctx());
    assert.equal(sent('sendMessage').length, 0);
  });

  it('/aloqa, /ilova va /darslar — hamma uchun', async () => {
    await store.saveRelease(release());
    await uploadCatalog();
    await handleUpdate(message(USER, { text: '/aloqa' }), ctx());
    assert.equal(lastText(), TEXT.contact);
    assert.ok(buttons(sent('sendMessage').at(-1)).some((b) => b.url === LINKS.support));
    await handleUpdate(message(USER, { text: '/ilova' }), ctx());
    assert.equal(sent('sendDocument')[0]?.params.document, 'FILE_APK');
    await handleUpdate(message(USER, { text: '/darslar@cscrm_bot' }), ctx());
    assert.ok(lastText().includes('Video darslar'));
  });

  it("versiya yo'q — veb-versiya taklif qilinadi", async () => {
    await handleUpdate(message(USER, { text: '/ilova' }), ctx());
    assert.equal(lastText(), TEXT.noRelease);
    assert.equal(buttons(sent('sendMessage').at(-1))[0]?.url, LINKS.webApp);
  });
});

describe('video darslar', () => {
  it("darslar menyusi: bo'limlar (sayt tartibida), barchasini yuborish, orqaga", async () => {
    await uploadCatalog();
    await handleUpdate(callback('vl'), ctx());
    const edit = sent('editMessageText')[0];
    assert.ok(String(edit?.params.text).includes('5 ta qisqa dars'));
    assert.deepEqual(
      buttons(edit).map((b) => [b.text, b.callback_data]),
      [
        // Bitta darsli bo'lim — ro'yxatsiz, to'g'ridan-to'g'ri dars.
        ['Umumiy tanishuv — 1 ta dars', 'v:umumiy'],
        ['Biznes egasi uchun — 3 ta dars', 'vg:boshqaruvchi'],
        ['Xodimlar uchun — 1 ta dars', 'v:x-01'],
        ['📥 Barchasini yuborish (5 ta)', 'va'],
        ['⬅️ Orqaga', 'm'],
      ],
    );
  });

  it("botga hali yuklanmagan darslar ko'rinmaydi, o'rniga saytga havola", async () => {
    await uploadCatalog(['b-02', 'x-01']);
    await handleUpdate(callback('vl'), ctx());
    const all = buttons(sent('editMessageText')[0]);
    assert.ok(!all.some((b) => b.callback_data === 'v:x-01'));
    assert.ok(all.some((b) => b.url === LINKS.lessons));
  });

  it("botda dars umuman yo'q — saytga yo'naltiriladi", async () => {
    await handleUpdate(message(USER, { text: '/darslar' }), ctx());
    assert.equal(lastText(), TEXT.lessonsEmpty);
    assert.equal(buttons(sent('sendMessage').at(-1))[0]?.url, LINKS.lessons);
  });

  it("bo'lim: raqamli ro'yxat, davomiylik, har bir dars — tugma", async () => {
    await uploadCatalog(['b-02']);
    await handleUpdate(callback('vg:boshqaruvchi'), ctx());
    const edit = sent('editMessageText')[0];
    const text = String(edit?.params.text);
    assert.ok(text.includes('<b>Biznes egasi uchun</b>'));
    // Raqam saytdagidek: 2-dars yuklanmagan bo'lsa ham, 3-dars — "3.".
    assert.ok(text.includes('1. Roʻyxatdan oʻtish — 1:29'));
    assert.ok(text.includes('3. Ishxonam qoidalari — 2:01'));
    assert.deepEqual(
      buttons(edit).map((b) => b.callback_data),
      ['v:b-01', 'v:b-03', 'va:boshqaruvchi', 'vl'],
    );
  });

  it("dars: HIMOYALANGAN video, sarlavha, bo'lim, keyingi dars tugmasi", async () => {
    await uploadCatalog();
    await handleUpdate(callback('v:b-01'), ctx());
    const call = sent('sendVideo')[0];
    assert.equal(call?.params.video, 'F_b-01');
    assert.equal(call?.params.protect_content, true);
    assert.equal(call?.params.parse_mode, 'HTML');
    const caption = String(call?.params.caption);
    assert.ok(caption.startsWith('<b>Roʻyxatdan oʻtish</b>\nBiznes egasi uchun · 1-dars · 1:29'));
    assert.ok(caption.includes('Biznesni roʻyxatdan oʻtkazish.'));
    assert.deepEqual(
      buttons(call).map((b) => b.callback_data),
      ['v:b-02', 'vg:boshqaruvchi'],
    );
    assert.equal(buttons(call)[0]?.text, '▶️ Keyingi: Xizmatlar va narxlar');
  });

  it("bo'limning oxirgi darsida «Keyingi» tugmasi yo'q", async () => {
    await uploadCatalog();
    await handleUpdate(callback('v:b-03'), ctx());
    assert.deepEqual(buttons(sent('sendVideo')[0]).map((b) => b.callback_data), ['vg:boshqaruvchi']);
  });

  it('saytdagi tugma (/start v_<dars>) — dars ko\'rinishida keladi', async () => {
    await uploadCatalog();
    await handleUpdate(message(USER, { text: '/start v_x-01' }), ctx());
    const call = sent('sendVideo')[0];
    assert.equal(call?.params.video, 'F_x-01');
    assert.ok(String(call?.params.caption).includes('Xodimlar uchun · 1-dars'));
  });

  it("saytdagi dars botga hali yuklanmagan — saytdagi sahifasiga havola", async () => {
    await handleUpdate(message(USER, { text: '/start v_b-02' }), ctx());
    assert.equal(lastText(), TEXT.lessonOnSite);
    assert.equal(buttons(sent('sendMessage').at(-1))[0]?.url, 'https://cscrm.uz/video-darslar/b-02');
  });

  it('/start darslar — darslar menyusi', async () => {
    await uploadCatalog();
    await handleUpdate(message(USER, { text: '/start darslar' }), ctx());
    assert.ok(lastText().includes('Video darslar'));
  });

  it("video yuborilmasa — tushuntirish", async () => {
    await uploadCatalog();
    const base = fakeApi();
    api = {
      calls: base.calls,
      async call<T>(method: string, params: Record<string, unknown> = {}) {
        base.calls.push({ method, params });
        if (method === 'sendVideo') throw new TelegramError(method, 400, 'Bad Request: wrong file');
        return true as T;
      },
    };
    await handleUpdate(callback('v:umumiy'), ctx());
    assert.equal(lastText(), TEXT.sendFailed);
  });
});

describe('barchasini yuborish', () => {
  it('hammasi — katalog tartibida, bittadan, himoyalangan; boshida va oxirida xabar', async () => {
    await uploadCatalog();
    await handleUpdate(callback('va'), ctx());
    // Javob darhol: tugmadagi soat to'xtaydi, yuborish fonda davom etadi.
    assert.equal(sent('answerCallbackQuery')[0]?.params.text, 'Darslar yuborilmoqda');
    await settle();

    const videos = sent('sendVideo');
    assert.deepEqual(
      videos.map((c) => c.params.video),
      ['F_umumiy', 'F_b-01', 'F_b-02', 'F_b-03', 'F_x-01'],
    );
    assert.ok(videos.every((c) => c.params.protect_content === true));
    // Ommaviy yuborishda dars ostida tugma yo'q — chat toza qoladi.
    assert.ok(videos.every((c) => c.params.reply_markup === undefined));
    assert.deepEqual(pauses, Array(4).fill(BULK_PAUSE_MS));

    const texts = sent('sendMessage').map((c) => String(c.params.text));
    assert.ok(texts[0]!.includes('5 ta dars ketma-ket keladi'));
    assert.equal(texts.at(-1), '✅ 5 ta dars yuborildi.');
    assert.equal(bulkChats.size, 0);
  });

  it("bo'lim bo'yicha — faqat shu bo'lim darslari", async () => {
    await uploadCatalog();
    await handleUpdate(callback('va:boshqaruvchi'), ctx());
    await settle();
    assert.deepEqual(sent('sendVideo').map((c) => c.params.video), ['F_b-01', 'F_b-02', 'F_b-03']);
  });

  it('yuborish davomida qayta bosilsa — ikkinchi marta boshlanmaydi', async () => {
    await uploadCatalog();
    await handleUpdate(callback('va'), ctx());
    await handleUpdate(callback('va'), ctx());
    await settle();
    assert.equal(sent('sendVideo').length, 5);
    assert.equal(sent('answerCallbackQuery')[1]?.params.text, TEXT.bulkBusy);
  });

  it("bir vaqtda ko'p chat bo'lsa — navbat band", async () => {
    await uploadCatalog();
    for (let i = 0; i < MAX_BULK_CHATS; i += 1) bulkChats.add(1000 + i);
    await handleUpdate(callback('va'), ctx());
    assert.equal(sent('answerCallbackQuery')[0]?.params.text, TEXT.bulkFull);
    assert.equal(sent('answerCallbackQuery')[0]?.params.show_alert, true);
    assert.equal(jobs.length, 0);
  });

  it("Telegram 'sekinroq' desa (429) — kutib, qayta yuboradi", async () => {
    await uploadCatalog(['b-01', 'b-02', 'b-03', 'x-01']);
    await store.saveVideo(video({ id: 'x', key: 'x-01', fileId: 'F_x-01', fileUniqueId: 'U_x', createdAt: NOW }));
    const base = fakeApi();
    let limited = false;
    api = {
      calls: base.calls,
      async call<T>(method: string, params: Record<string, unknown> = {}) {
        base.calls.push({ method, params });
        if (method === 'sendVideo' && params.video === 'F_x-01' && !limited) {
          limited = true;
          throw new TelegramError(method, 429, 'Too Many Requests: retry after 4', 4);
        }
        return true as T;
      },
    };
    await handleUpdate(callback('va'), ctx());
    await settle();
    assert.deepEqual(
      sent('sendVideo').map((c) => c.params.video),
      ['F_umumiy', 'F_x-01', 'F_x-01'],
    );
    assert.ok(pauses.includes(4000));
    assert.equal(lastText(), '✅ 2 ta dars yuborildi.');
  });

  it("biror dars yuborilmasa — qolganlari davom etadi, oxirida aytiladi", async () => {
    await uploadCatalog();
    const base = fakeApi();
    api = {
      calls: base.calls,
      async call<T>(method: string, params: Record<string, unknown> = {}) {
        base.calls.push({ method, params });
        if (method === 'sendVideo' && params.video === 'F_b-02') {
          throw new TelegramError(method, 400, 'Bad Request: wrong file');
        }
        return true as T;
      },
    };
    await handleUpdate(callback('va'), ctx());
    await settle();
    assert.equal(sent('sendVideo').length, 5);
    assert.ok(lastText().startsWith('✅ 4 ta dars yuborildi. 1 ta darsni yuborib boʻlmadi'));
    assert.equal(bulkChats.size, 0);
  });
});

describe('boshqaruvchi — darslar holati', () => {
  beforeEach(async () => {
    await store.addAdmin({ id: ADMIN.id, name: 'Afzal', username: 'afzal', linkedAt: 1, linkedBy: 'u' });
  });

  it("/videolar — qaysi darslar yuklanmagani (kaliti bilan) va boshqa videolar", async () => {
    await uploadCatalog(['b-02', 'x-01']);
    await store.saveVideo(video({ id: 'q1', title: 'Kassa <yangi>', key: null }));
    await handleUpdate(message(ADMIN, { text: '/videolar' }), ctx());
    const text = lastText();
    assert.ok(text.includes('3/5 tasi botga yuklangan'));
    assert.ok(text.includes('• #b-02 — Xizmatlar va narxlar'));
    assert.ok(text.includes('• #x-01 — Ilovaga kirish'));
    assert.ok(text.includes('Kassa &lt;yangi&gt;'));
    assert.ok(text.includes(deepLink('cscrm_bot', 'v_q1')));
  });

  it("kalitli video saqlanganda — qaysi darsga tegishliligi aytiladi", async () => {
    await handleUpdate(
      message(ADMIN, { video: { file_id: 'F9', file_unique_id: 'U9' }, caption: "Ro'yxatdan o'tish #b-01" }),
      ctx(),
    );
    assert.ok(lastText().includes('Dars: «Roʻyxatdan oʻtish»'));
    await handleUpdate(
      message(ADMIN, { video: { file_id: 'F8', file_unique_id: 'U8' }, caption: 'Eski dars #b-99' }),
      ctx(),
    );
    assert.ok(lastText().includes('#b-99 kaliti saytdagi darslar roʻyxatida yoʻq'));
  });

  it('boshqaruvchi ham bosh menyudan foydalanadi', async () => {
    await handleUpdate(message(ADMIN, { text: '/start' }), ctx());
    assert.equal(lastText(), TEXT.welcome);
  });
});

describe("barchasini yuborish — foydalanuvchi botni to'xtatgan", () => {
  it('403 kelsa — qolgan videolar yuborilmaydi, navbat bo\'shaydi', async () => {
    await uploadCatalog();
    const base = fakeApi();
    api = {
      calls: base.calls,
      async call<T>(method: string, params: Record<string, unknown> = {}) {
        base.calls.push({ method, params });
        if (method === 'sendVideo' && params.video === 'F_b-01') {
          throw new TelegramError(method, 403, 'Forbidden: bot was blocked by the user');
        }
        return true as T;
      },
    };
    await handleUpdate(callback('va'), ctx());
    await settle();
    assert.deepEqual(sent('sendVideo').map((c) => c.params.video), ['F_umumiy', 'F_b-01']);
    assert.ok(!lastText().includes('yuborildi'));
    assert.equal(bulkChats.size, 0);
  });
});
