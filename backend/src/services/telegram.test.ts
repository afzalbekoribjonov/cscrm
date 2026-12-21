import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseAppBuild } from './viewer.js';
import { createTelegramApi, TelegramError } from './telegram-api.js';
import {
  ADMIN_COMMANDS,
  BOT_DESCRIPTION,
  BOT_SHORT_DESCRIPTION,
  PUBLIC_COMMANDS,
  isValidWebhookSecret,
  linksFor,
  summarizeRelease,
  webhookSecret,
  webhookSecretFor,
  webhookUrl,
} from './telegram.js';

describe('bot profili — Telegram chegaralari', () => {
  it('tavsif 512, qisqa tavsif 120 belgidan oshmaydi', () => {
    assert.ok(BOT_DESCRIPTION.length <= 512, `tavsif: ${BOT_DESCRIPTION.length}`);
    assert.ok(BOT_SHORT_DESCRIPTION.length <= 120, `qisqa: ${BOT_SHORT_DESCRIPTION.length}`);
  });

  it("buyruqlar: nomi 1–32 kichik lotin harf/raqam, izohi 1–256 belgi, takrorsiz", () => {
    for (const list of [PUBLIC_COMMANDS, ADMIN_COMMANDS]) {
      const names = list.map((c) => c.command);
      assert.equal(new Set(names).size, names.length);
      for (const c of list) {
        assert.match(c.command, /^[a-z0-9_]{1,32}$/);
        assert.ok(c.description.length >= 1 && c.description.length <= 256);
      }
    }
    // Boshqaruvchi menyusida hamma uchun ochiq buyruqlar ham bor.
    for (const c of PUBLIC_COMMANDS) assert.ok(ADMIN_COMMANDS.some((a) => a.command === c.command));
  });
});

const TOKEN = '123456:SECRET-TOKEN-VALUE';

describe('createTelegramApi', () => {
  it("to'g'ri manzil va JSON tana; natija qaytadi", async () => {
    let seen: { url: string; body: string } | null = null;
    const api = createTelegramApi(TOKEN, async (url, init) => {
      seen = { url, body: init.body };
      return { status: 200, json: async () => ({ ok: true, result: { username: 'cscrm_bot' } }) };
    });
    const me = await api.call<{ username: string }>('getMe', { a: 1 });
    assert.equal(me.username, 'cscrm_bot');
    assert.equal(seen!.url, `https://api.telegram.org/bot${TOKEN}/getMe`);
    assert.equal(seen!.body, '{"a":1}');
  });

  it("Telegram rad etsa — izohli xato, TOKENSIZ", async () => {
    const api = createTelegramApi(TOKEN, async () => ({
      status: 400,
      json: async () => ({ ok: false, error_code: 400, description: 'Bad Request: chat not found' }),
    }));
    await assert.rejects(api.call('sendMessage'), (err: unknown) => {
      assert.ok(err instanceof TelegramError);
      assert.equal(err.code, 400);
      assert.ok(err.message.includes('chat not found'));
      assert.ok(!err.message.includes('SECRET-TOKEN'));
      return true;
    });
  });

  it("429 — Telegram so'ragan kutish vaqti xatoga yoziladi", async () => {
    const api = createTelegramApi(TOKEN, async () => ({
      status: 429,
      json: async () => ({
        ok: false,
        error_code: 429,
        description: 'Too Many Requests: retry after 7',
        parameters: { retry_after: 7 },
      }),
    }));
    await assert.rejects(api.call('sendVideo'), (err: unknown) => {
      assert.ok(err instanceof TelegramError);
      assert.equal(err.code, 429);
      assert.equal(err.retryAfter, 7);
      return true;
    });
  });

  it('tarmoq xatosi — asl xato (manzili bilan) tashlanadi', async () => {
    const api = createTelegramApi(TOKEN, async (url) => {
      throw new Error(`connect ECONNREFUSED ${url}`);
    });
    await assert.rejects(api.call('getMe'), (err: unknown) => {
      assert.ok(err instanceof TelegramError);
      assert.ok(!String(err.message).includes('SECRET-TOKEN'));
      assert.equal((err as Error & { cause?: unknown }).cause, undefined);
      return true;
    });
  });
});

describe('webhook maxfiy kaliti', () => {
  it("o'zini taniydi, boshqasini — yo'q", () => {
    const secret = webhookSecret();
    assert.match(secret, /^[A-Za-z0-9_-]{20,256}$/, 'Telegram talab qiladigan belgilar');
    assert.ok(isValidWebhookSecret(secret));
    assert.ok(!isValidWebhookSecret(`${secret}x`));
    assert.ok(!isValidWebhookSecret('noto-g-ri'));
    assert.ok(!isValidWebhookSecret(undefined));
  });

  it("bot tokenidan olinadi: token almashsa kalit ham o'zgaradi", () => {
    const a = webhookSecretFor('111:AAA');
    assert.notEqual(a, webhookSecretFor('111:BBB'));
    assert.equal(a, webhookSecretFor('111:AAA'));
    assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  });

  it("mahalliy kompyuterda (Render manzili yo'q) webhook o'rnatilmaydi", () => {
    assert.equal(webhookUrl(), null);
  });
});

describe('linksFor', () => {
  it('deep-link havolalari', () => {
    const links = linksFor('cscrm_bot');
    assert.equal(links.bot, 'https://t.me/cscrm_bot');
    assert.equal(links.video('abc'), 'https://t.me/cscrm_bot?start=v_abc');
    assert.equal(links.release, 'https://t.me/cscrm_bot?start=apk');
    assert.equal(links.link('K'), 'https://t.me/cscrm_bot?start=link_K');
  });
});

describe('summarizeRelease — saytdagi «Yuklab olish» uchun', () => {
  const release = {
    id: 'r1',
    version: '1.1.0',
    build: 261215093,
    notes: '',
    fileId: 'F',
    fileUniqueId: 'U',
    fileName: 'cscrm-1.1.0-261215093.apk',
    size: 62_914_560,
    createdAt: 1,
    by: 7,
    publishedAt: 1_765_800_000_000,
  };

  it("bot sozlanmagan — 'off', versiya ko'rsatilmaydi", () => {
    assert.deepEqual(summarizeRelease(false, release), {
      status: 'off',
      version: null,
      sizeMb: null,
      publishedAt: null,
    });
  });

  it("e'lon qilingan versiya yo'q — 'none'", () => {
    assert.equal(summarizeRelease(true, null).status, 'none');
  });

  it("tayyor: versiya va Telegram'dagidek MB (1024²), bir xona aniqlikda", () => {
    assert.deepEqual(summarizeRelease(true, release), {
      status: 'ready',
      version: '1.1.0',
      sizeMb: 60,
      publishedAt: 1_765_800_000_000,
    });
    assert.equal(summarizeRelease(true, { ...release, size: 63_400_000 }).sizeMb, 60.5);
  });

  it("hajm noma'lum — null, '0 MB' emas", () => {
    assert.equal(summarizeRelease(true, { ...release, size: null }).sizeMb, null);
    assert.equal(summarizeRelease(true, { ...release, size: 0 }).sizeMb, null);
  });
});

describe('parseAppBuild — x-app-build sarlavhasi', () => {
  it('raqam — qabul; boshqasi — null', () => {
    assert.equal(parseAppBuild('261210153'), 261210153);
    assert.equal(parseAppBuild(' 42 '), 42);
    assert.equal(parseAppBuild(undefined), null);
    assert.equal(parseAppBuild(''), null);
    assert.equal(parseAppBuild('0'), null);
    assert.equal(parseAppBuild('12a'), null);
    assert.equal(parseAppBuild('99999999999'), null);
  });
});
