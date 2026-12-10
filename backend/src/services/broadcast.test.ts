import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { cleanAction, toPublicBroadcast } from './broadcast.js';

describe('toPublicBroadcast — ilovaga ketadigan xabar', () => {
  const stored = {
    id: 'b1',
    title: 'Yangilik',
    body: 'Matn',
    kind: 'yangilik' as const,
    createdAt: 1,
    createdBy: 'uid_super_admin',
    expiresAt: null,
  };

  it('super-admin UID\'i chiqmaydi', () => {
    const out = toPublicBroadcast(stored);
    assert.equal('createdBy' in out, false);
    assert.ok(!JSON.stringify(out).includes('uid_super_admin'));
  });

  it('keyinchalik qo\'shilgan ichki maydon ham chiqmaydi', () => {
    const out = toPublicBroadcast({ ...stored, internalNote: 'x' } as never);
    assert.deepEqual(Object.keys(out).sort(), [
      'action', 'body', 'createdAt', 'expiresAt', 'id', 'kind', 'style', 'title',
    ]);
  });

  it('kerakli maydonlar saqlanadi', () => {
    const out = toPublicBroadcast({ ...stored, expiresAt: 99 });
    assert.equal(out.title, 'Yangilik');
    assert.equal(out.expiresAt, 99);
  });
});

describe("toPublicBroadcast — ko'rinish va tugma", () => {
  const stored = {
    id: 'b1',
    title: 'T',
    body: 'B',
    kind: 'taklif' as const,
    createdAt: 1,
    createdBy: 'u',
    expiresAt: null,
  };

  it("eski xabar — oddiy, tugmasiz", () => {
    const out = toPublicBroadcast(stored);
    assert.equal(out.style, 'normal');
    assert.equal(out.action, null);
  });

  it("tugma faqat havolasi topilsa chiqadi", () => {
    const withAction = { ...stored, style: 'promo' as const, action: { type: 'release' as const } };
    assert.equal(toPublicBroadcast(withAction).action, null, 'havola beruvchi yo’q');
    assert.deepEqual(
      toPublicBroadcast(withAction, () => ({ type: 'release', label: 'Yuklab olish', url: 'https://t.me/x?start=apk' })).action,
      { type: 'release', label: 'Yuklab olish', url: 'https://t.me/x?start=apk' },
    );
    assert.equal(toPublicBroadcast(withAction).style, 'promo');
  });
});

describe('cleanAction — xabardagi tugma', () => {
  it('https havola, yorliq qisqartiriladi', () => {
    assert.deepEqual(cleanAction({ type: 'link', url: ' https://cscrm.uz/a ', label: '  Batafsil oʻqish  ' }), {
      type: 'link',
      url: 'https://cscrm.uz/a',
      label: 'Batafsil oʻqish',
    });
  });

  it('xavfli sxemalar rad etiladi', () => {
    for (const url of ['http://cscrm.uz', 'javascript:alert(1)', 'intent://x', 'tg://resolve?domain=x', 'yoq']) {
      assert.throws(() => cleanAction({ type: "link", url }), Error, url);
    }
  });

  it('video ID tekshiriladi', () => {
    assert.deepEqual(cleanAction({ type: 'video', videoId: 'abc_12-X' }), { type: 'video', videoId: 'abc_12-X' });
    assert.throws(() => cleanAction({ type: 'video', videoId: '../x' }));
  });

  it("tugma yo'q — undefined", () => {
    assert.equal(cleanAction(undefined), undefined);
    assert.deepEqual(cleanAction({ type: 'release' }), { type: 'release' });
  });
});
