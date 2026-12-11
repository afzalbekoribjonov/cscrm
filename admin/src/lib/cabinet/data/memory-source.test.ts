import { describe, expect, it } from 'vitest';

import { evaluate, memorySource } from './memory-source';
import { LiveStore } from './store';
import { specKey, type QuerySpec } from './source';

const tree = {
  orders: {
    '1': { createdAt: 100, active: true, debtAmount: 0 },
    '2': { createdAt: 200, active: false, debtAmount: 5000 },
    '3': { createdAt: 300, active: true },
    '10': { createdAt: 150 },
    '4': { createdAt: 'buzuq', active: true, debtAmount: 0.5 },
  },
  work_days: { '20261209': { a: 1 }, '20261210': { a: 2 }, '20261211': { a: 3 } },
  settings: { policies: { warehouseDays: 10 } },
};

/**
 * Natija kalitlari. JS obyektida raqamli kalitlar DOIM o'sish tartibida
 * turadi (Firebase `val()` da ham) — shuning uchun tarkib solishtiriladi,
 * tartib emas; ilova ham, kabinet ham ro'yxatni o'zi saralaydi.
 */
const keys = (v: unknown) => (v ? Object.keys(v as object).sort() : null);

describe('so\'rov ma\'nosi (Firebase kabi)', () => {
  it('oraliq — maydoni bo\'lmagan va boshqa turdagilar tushmaydi', () => {
    expect(keys(evaluate(tree, { path: 'orders', orderByChild: 'createdAt', startAt: 100, endAt: 200 }))).toEqual(['1', '10', '2'].sort());
  });

  it('equalTo(true) — eski yozuvlar (maydonsiz) tushmaydi; limitToLast', () => {
    expect(keys(evaluate(tree, { path: 'orders', orderByChild: 'active', equalTo: true }))).toEqual(['1', '3', '4']);
    expect(keys(evaluate(tree, { path: 'orders', orderByChild: 'active', equalTo: true, limitToLast: 2 }))).toEqual(['3', '4']);
  });

  it('qarzdorlar: startAt(0.01)', () => {
    expect(keys(evaluate(tree, { path: 'orders', orderByChild: 'debtAmount', startAt: 0.01 }))).toEqual(['2', '4']);
  });

  it('kalit bo\'yicha oraliq', () => {
    expect(keys(evaluate(tree, { path: 'work_days', orderByKey: true, startAt: '20261210', endAt: '20261211' }))).toEqual(['20261210', '20261211']);
  });

  it('bo\'sh natija — null; oddiy yo\'l — qiymatning o\'zi', () => {
    expect(evaluate(tree, { path: 'orders', orderByChild: 'createdAt', startAt: 999, endAt: 1000 })).toBeNull();
    // Firebase tartibi: matnlar sonlardan KEYIN — faqat pastki chegara bo'lsa ular ham tushadi.
    expect(keys(evaluate(tree, { path: 'orders', orderByChild: 'createdAt', startAt: 999 }))).toEqual(['4']);
    expect(evaluate(tree, { path: 'settings/policies' })).toEqual({ warehouseDays: 10 });
    expect(evaluate(tree, { path: 'yoq' })).toBeNull();
  });
});

describe('jonli ombor', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('bir xil so\'rov — bitta tinglovchi; o\'zgarish hammaga yetadi', async () => {
    const src = memorySource(tree);
    let listens = 0;
    const counting = { ...src, listen: (...a: Parameters<typeof src.listen>) => (listens++, src.listen(...a)) };
    const store = new LiveStore(counting, 0);
    const spec: QuerySpec = { path: 'orders', orderByChild: 'createdAt', startAt: 0, endAt: 1000 };
    let a = 0;
    let b = 0;
    const offA = store.subscribe(spec, () => a++);
    const offB = store.subscribe({ ...spec }, () => b++);
    await flush();
    expect(listens).toBe(1);
    expect(keys(store.snapshot(spec).data)).toEqual(['1', '10', '2', '3'].sort());
    src.set('orders/5', { createdAt: 500 });
    expect(keys(store.snapshot(spec).data)).toContain('5');
    expect(a).toBe(2);
    expect(b).toBe(2);
    // Natijaga tegmaydigan o'zgarish — xabar berilmaydi.
    src.set('settings/policies/warehouseDays', 20);
    expect(a).toBe(2);
    offA();
    offB();
    await flush();
    expect(store.snapshot(spec).loading).toBe(true); // yopildi va tozalandi
  });

  it('ruxsat yo\'q — xato holati; kalit barqaror', async () => {
    const store = new LiveStore(memorySource(tree, { denied: ['payroll_staff'] }), 0);
    const spec = { path: 'payroll_staff' };
    store.subscribe(spec, () => {});
    await flush();
    expect(String(store.snapshot(spec).error)).toMatch(/PERMISSION_DENIED/);
    expect(specKey({ path: 'a', orderByChild: 'x', startAt: 1 })).toBe(specKey({ startAt: 1, orderByChild: 'x', path: 'a' }));
  });
});
