import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Broadcast } from './broadcast.js';
import type { BotRelease, BotVideo } from './bot-store.js';
import { buildMessages, parseAppPlatform } from './messages.js';
import { linksFor } from './telegram.js';

const links = linksFor('cscrm_bot');

function bc(id: string, over: Partial<Broadcast> = {}): Broadcast & { id: string } {
  return {
    id,
    title: `Xabar ${id}`,
    body: 'Matn',
    kind: 'yangilik',
    createdAt: 100,
    createdBy: 'SUPER',
    expiresAt: null,
    ...over,
  };
}

function video(id: string, over: Partial<BotVideo> = {}): BotVideo {
  return {
    id,
    title: `Video ${id}`,
    fileId: `F_${id}`,
    fileUniqueId: `U_${id}`,
    method: 'video',
    duration: 60,
    size: null,
    audience: 'all',
    published: true,
    publishedAt: 50,
    key: null,
    createdAt: 10,
    by: 1,
    ...over,
  };
}

const RELEASE: BotRelease = {
  id: 'r1',
  version: '1.1.0',
  build: 500,
  notes: 'Yangiliklar',
  fileId: 'FA',
  fileUniqueId: 'UA',
  fileName: 'cscrm-1.1.0-500.apk',
  size: null,
  createdAt: 1,
  by: 1,
  publishedAt: 200,
};

function build(over: Partial<Parameters<typeof buildMessages>[0]> = {}) {
  return buildMessages({
    broadcasts: [],
    videos: [],
    releases: [],
    groups: [],
    links,
    appBuild: 400,
    ...over,
  });
}

describe('buildMessages — kim nimani ko\'radi', () => {
  it("auditoriya: eski xabar hammaga, tanlangan — faqat o'z guruhiga", () => {
    const broadcasts = [
      bc('eski'),
      bc('yuvuvchi', { audience: { yuvish: true } }),
      bc('ega', { audience: { managers: true } }),
    ];
    const washer = build({ broadcasts, groups: ['yuvish'] });
    assert.deepEqual(washer.messages.map((m) => m.id), ['eski', 'yuvuvchi']);
    const owner = build({ broadcasts, groups: ['managers'] });
    assert.deepEqual(owner.messages.map((m) => m.id), ['eski', 'ega']);
    const noSections = build({ broadcasts, groups: [] });
    assert.deepEqual(noSections.messages.map((m) => m.id), ['eski']);
  });

  it("ichki maydonlar chiqmaydi, ko'rinish — normal yoki promo", () => {
    const out = build({ broadcasts: [bc('a', { style: 'promo' }), bc('b')] });
    assert.equal(out.messages[0]?.style, 'promo');
    assert.equal(out.messages[1]?.style, 'normal');
    assert.ok(!JSON.stringify(out).includes('SUPER'));
  });
});

describe('buildMessages — tugmalar', () => {
  it('video tugmasi — bot havolasi; video o\'chirilsa tugma yo\'qoladi', () => {
    const broadcasts = [bc('a', { action: { type: 'video', videoId: 'v1' } })];
    const withVideo = build({ broadcasts, videos: [video('v1')] });
    assert.deepEqual(withVideo.messages[0]?.action, {
      type: 'video',
      label: 'Videoni koʻrish',
      url: 'https://t.me/cscrm_bot?start=v_v1',
    });
    const deleted = build({ broadcasts, videos: [] });
    assert.equal(deleted.messages[0]?.action, null);
    assert.equal(deleted.messages.length, 1, 'xabarning o\'zi qoladi');
  });

  it("havola tugmasi — bot o'chiq bo'lsa ham ishlaydi", () => {
    const out = build({
      links: null,
      broadcasts: [bc('a', { action: { type: 'link', url: 'https://cscrm.uz/yangilik' } })],
    });
    assert.deepEqual(out.messages[0]?.action, {
      type: 'link',
      label: 'Batafsil',
      url: 'https://cscrm.uz/yangilik',
    });
  });

  it('yuklab olish tugmasi — faqat eski versiyadagi ilovaga', () => {
    const broadcasts = [bc('a', { action: { type: 'release' } })];
    const old = build({ broadcasts, releases: [RELEASE], appBuild: 400 });
    assert.equal(old.messages[0]?.action?.url, 'https://t.me/cscrm_bot?start=apk');
    const fresh = build({ broadcasts, releases: [RELEASE], appBuild: 500 });
    assert.equal(fresh.messages[0]?.action, null);
  });

  it("bot o'chiq — video tugmasi ham, qo'llanma ham, versiya ham yo'q", () => {
    const out = build({
      links: null,
      broadcasts: [bc('a', { action: { type: 'video', videoId: 'v1' } })],
      videos: [video('v1')],
      releases: [RELEASE],
    });
    assert.equal(out.messages[0]?.action, null);
    assert.deepEqual(out.guides, []);
    assert.equal(out.release, null);
  });
});

describe("buildMessages — qo'llanma videolari", () => {
  it("faqat e'lon qilingan va o'z guruhiga mo'ljallangan", () => {
    const videos = [
      video('hamma'),
      video('yuvish', { audience: ['yuvish'] }),
      video('ega', { audience: ['managers'] }),
      video('qoralama', { published: false }),
    ];
    const washer = build({ videos, groups: ['yuvish'] });
    assert.deepEqual(washer.guides.map((g) => g.id), ['hamma', 'yuvish']);
    assert.equal(washer.guides[1]?.url, 'https://t.me/cscrm_bot?start=v_yuvish');
    const owner = build({ videos, groups: ['managers'] });
    assert.deepEqual(owner.guides.map((g) => g.id), ['hamma', 'ega']);
  });
});

describe('buildMessages — yangi versiya', () => {
  it('karta faqat eski versiyadagi ilovaga', () => {
    assert.equal(build({ releases: [RELEASE], appBuild: 400 }).release?.version, '1.1.0');
    assert.equal(build({ releases: [RELEASE], appBuild: 500 }).release, null);
    assert.equal(build({ releases: [RELEASE], appBuild: 600 }).release, null);
  });

  it("e'lon qilinmagan versiya ko'rinmaydi", () => {
    assert.equal(build({ releases: [{ ...RELEASE, publishedAt: null }], appBuild: 1 }).release, null);
  });

  it("eski ilovaga (build yubormaydi) — oddiy xabar ko'rinishida, bot nomi bilan", () => {
    const out = build({ releases: [RELEASE], appBuild: null, broadcasts: [bc('a')] });
    assert.equal(out.messages[0]?.id, 'release_r1');
    assert.ok(out.messages[0]?.body.includes('@cscrm_bot'));
    assert.ok(out.messages[0]?.body.includes('Yangiliklar'));
    assert.equal(out.messages[1]?.id, 'a');
  });

  it("yangi ilovaga sun'iy xabar qo'shilmaydi — uning o'z kartasi bor", () => {
    const out = build({ releases: [RELEASE], appBuild: 400 });
    assert.equal(out.messages.length, 0);
  });
});

describe('buildMessages — veb-versiya (work.cscrm.uz)', () => {
  it("APK haqida hech narsa: karta ham, sun'iy xabar ham, tugma ham yo'q", () => {
    const broadcasts = [bc('a', { action: { type: 'release' } })];
    for (const appBuild of [null, 1, 400]) {
      const out = build({ broadcasts, releases: [RELEASE], appBuild, platform: 'web' });
      assert.equal(out.release, null);
      assert.deepEqual(out.messages.map((m) => m.id), ['a'], 'faqat haqiqiy xabar');
      assert.equal(out.messages[0]?.action, null, '"Yuklab olish" tugmasi yo\'q');
    }
  });

  it('video va havola tugmalari veb-versiyada ham ishlaydi', () => {
    const out = build({
      platform: 'web',
      broadcasts: [bc('a', { action: { type: 'video', videoId: 'v1' } })],
      videos: [video('v1')],
    });
    assert.equal(out.messages[0]?.action?.type, 'video');
    assert.equal(out.guides.length, 1);
  });

  it('sarlavha: faqat "web" alohida, qolgani — ilova', () => {
    assert.equal(parseAppPlatform('web'), 'web');
    assert.equal(parseAppPlatform(' WEB '), 'web');
    for (const v of ['android', 'ios', '', undefined, null, 5]) {
      assert.equal(parseAppPlatform(v), 'app');
    }
  });
});
