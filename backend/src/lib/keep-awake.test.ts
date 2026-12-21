import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  DEFAULT_KEEP_AWAKE,
  describeWindow,
  hoursPerMonth,
  isAwakeTime,
  parseAwakeWindow,
  startKeepAwake,
  tashkentHour,
} from './keep-awake.js';

/** Toshkent vaqti bo'yicha `soat:daqiqa` (2026-12-21) → UTC millisoniya. */
const at = (hour: number, minute = 0) => Date.UTC(2026, 11, 21, hour - 5, minute);

describe('parseAwakeWindow', () => {
  it('sukut, oraliq, kecha-kunduz va o\'chiq', () => {
    assert.deepEqual(parseAwakeWindow(DEFAULT_KEEP_AWAKE), { from: 6, to: 24 });
    assert.deepEqual(parseAwakeWindow(' 7 - 23 '), { from: 7, to: 23 });
    assert.deepEqual(parseAwakeWindow('22-6'), { from: 22, to: 6 });
    assert.deepEqual(parseAwakeWindow('6-0'), { from: 6, to: 24 });
    assert.deepEqual(parseAwakeWindow('always'), { from: 0, to: 24 });
    assert.deepEqual(parseAwakeWindow('0-24'), { from: 0, to: 24 });
    assert.equal(parseAwakeWindow('off'), null);
    assert.equal(parseAwakeWindow('OFF'), null);
  });

  it("tushunarsiz qiymat — 'invalid'", () => {
    for (const bad of ['', 'kunduz', '6', '6-6', '25-3', '6-25', '-1-5']) {
      assert.equal(parseAwakeWindow(bad), 'invalid', bad);
    }
  });
});

describe('isAwakeTime — Toshkent vaqti', () => {
  it('UTC+5 hisoblanadi', () => {
    assert.equal(tashkentHour(at(6)), 6);
    assert.equal(tashkentHour(at(0, 30)), 0);
  });

  it('oddiy oraliq [06:00, 24:00)', () => {
    const w = { from: 6, to: 24 };
    assert.equal(isAwakeTime(at(5, 59), w), false);
    assert.equal(isAwakeTime(at(6), w), true);
    assert.equal(isAwakeTime(at(23, 59), w), true);
    assert.equal(isAwakeTime(at(0, 10), w), false);
  });

  it('yarim tundan o\'tuvchi oraliq [22:00, 06:00)', () => {
    const w = { from: 22, to: 6 };
    assert.equal(isAwakeTime(at(23), w), true);
    assert.equal(isAwakeTime(at(3), w), true);
    assert.equal(isAwakeTime(at(6), w), false);
    assert.equal(isAwakeTime(at(12), w), false);
  });

  it('tavsif va oylik soatlar', () => {
    assert.equal(describeWindow({ from: 6, to: 24 }), '06:00–24:00 (Toshkent vaqti)');
    assert.equal(describeWindow({ from: 0, to: 24 }), 'kecha-kunduz');
    assert.equal(hoursPerMonth({ from: 6, to: 24 }), 558);
    assert.equal(hoursPerMonth({ from: 22, to: 6 }), 248);
  });
});

describe('startKeepAwake', () => {
  it('oraliq ichida ping yuboradi, tashqarisida — yo\'q', async () => {
    const urls: string[] = [];
    let now = at(10);
    const ka = startKeepAwake({
      url: 'https://cscrm.onrender.com/api/v1/ping',
      window: { from: 6, to: 24 },
      now: () => now,
      fetchImpl: async (url) => {
        urls.push(url);
        return { ok: true, status: 200 };
      },
    });
    try {
      await ka.tick();
      now = at(2);
      await ka.tick();
      assert.deepEqual(urls, ['https://cscrm.onrender.com/api/v1/ping']);
    } finally {
      ka.stop();
    }
  });

  it('xato jarayonni yiqitmaydi — faqat xabar beradi', async () => {
    const errors: string[] = [];
    const ka = startKeepAwake({
      url: 'https://x.test/api/v1/ping',
      window: { from: 0, to: 24 },
      fetchImpl: async () => {
        throw new Error('tarmoq yo\'q');
      },
      onError: (m) => errors.push(m),
    });
    try {
      await ka.tick();
      const bad = startKeepAwake({
        url: 'https://x.test/api/v1/ping',
        window: { from: 0, to: 24 },
        fetchImpl: async () => ({ ok: false, status: 503 }),
        onError: (m) => errors.push(m),
      });
      await bad.tick();
      bad.stop();
      assert.deepEqual(errors, ["tarmoq yo'q", 'ping javobi 503']);
    } finally {
      ka.stop();
    }
  });
});
