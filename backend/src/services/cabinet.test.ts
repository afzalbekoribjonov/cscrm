import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  isInWarehouse,
  CARD_LABEL,
  CASH_LABEL,
  buildCabinetSummary,
  cabinetPeriod,
  expensesForRange,
  incomeForRange,
  paidAtDelivery,
} from './cabinet.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Toshkent vaqti bo'yicha sana → UTC ms. */
const tash = (y: number, m: number, d: number, h = 0) => Date.UTC(y, m - 1, d, h) - 5 * HOUR;
const NOW = tash(2026, 9, 23, 14);

describe('cabinetPeriod — Toshkent kuni', () => {
  it('7 kun: bugun bilan birga, oldingi 7 kun bilan taqqoslanadi', () => {
    const p = cabinetPeriod('7d', NOW);
    assert.equal(p.start, tash(2026, 9, 17));
    assert.equal(p.end, tash(2026, 9, 24) - 1);
    assert.equal(p.prevStart, tash(2026, 9, 10));
    assert.equal(p.prevEnd, tash(2026, 9, 17) - 1);
    assert.equal(p.days, 7);
  });

  it('bugun — UTC 19:30 allaqachon Toshkentda ertangi kun', () => {
    const p = cabinetPeriod('today', Date.UTC(2026, 8, 22, 19, 30));
    assert.equal(p.start, tash(2026, 9, 23));
  });

  it('oy: 1-sanadan bugungacha, o\'tgan oyning xuddi shu kunlari bilan', () => {
    const p = cabinetPeriod('month', NOW);
    assert.equal(p.start, tash(2026, 9, 1));
    assert.equal(p.days, 23);
    assert.equal(p.prevStart, tash(2026, 8, 1));
    assert.equal(p.prevEnd, tash(2026, 8, 24) - 1);
  });

  it('oy: o\'tgan oy qisqa bo\'lsa, uning oxiridan oshmaydi', () => {
    const p = cabinetPeriod('month', tash(2026, 3, 31, 10));
    assert.equal(p.prevEnd, tash(2026, 3, 1) - 1); // fevralda 28 kun
  });
});

describe('incomeForRange — ilovadagi qoida bilan bir xil', () => {
  const start = tash(2026, 9, 1);
  const end = tash(2026, 10, 1) - 1;

  it('yetkazishda olingan pul yetkazilgan kunga, usuli bo\'yicha', () => {
    const r = incomeForRange(
      [
        { id: '1', deliveredAt: tash(2026, 9, 5), paymentMethod: CASH_LABEL, deliveryPaidAmount: 100_000 },
        { id: '2', deliveredAt: tash(2026, 9, 6), paymentMethod: CARD_LABEL, paymentAmount: 50_000 },
        { id: '3', deliveredAt: tash(2026, 9, 7), paymentMethod: 'Click', deliveryPaidAmount: 20_000 },
        { id: '4', deliveredAt: tash(2026, 8, 31, 23), paymentMethod: CASH_LABEL, deliveryPaidAmount: 999 },
        { id: '5', createdAt: tash(2026, 9, 7), paymentMethod: CASH_LABEL, deliveryPaidAmount: 777 },
      ],
      [],
      start,
      end,
    );
    assert.deepEqual(r, { cash: 100_000, card: 50_000, other: 20_000, debtPayments: 0, total: 170_000 });
  });

  it('bo\'lib topshirishdagi pul o\'z kunida sanaladi, qarz to\'lovi emas', () => {
    const r = incomeForRange(
      [{ id: '1', deliveredAt: tash(2026, 9, 5), paymentMethod: CASH_LABEL, paymentAmount: 300_000, deliveryPaidAmount: 200_000 }],
      [{ type: 'partial_delivery', at: tash(2026, 9, 3), amount: 100_000, method: CARD_LABEL }],
      start,
      end,
    );
    // Oldindan 100 000 (karta) + topshirishda 200 000 (naqd) = 300 000 —
    // ikki marta sanalmaydi.
    assert.deepEqual(r, { cash: 200_000, card: 100_000, other: 0, debtPayments: 0, total: 300_000 });
  });

  it('oldindan to\'lov (yaratishda yoki olib kelishda) o\'z kunida sanaladi', () => {
    const r = incomeForRange(
      [{ id: '1', deliveredAt: tash(2026, 9, 6), paymentMethod: CARD_LABEL, paymentAmount: 250_000, deliveryPaidAmount: 200_000 }],
      [
        { type: 'prepayment', at: tash(2026, 9, 2), amount: 50_000, method: CASH_LABEL },
        // Davrdan tashqarida olingan oldindan to'lov sanalmaydi.
        { type: 'prepayment', at: tash(2026, 8, 25), amount: 30_000, method: CASH_LABEL },
      ],
      start,
      end,
    );
    assert.deepEqual(r, { cash: 50_000, card: 200_000, other: 0, debtPayments: 0, total: 250_000 });
  });

  it('keyin to\'langan qarz — to\'langan kunga va o\'z usuli bilan (jamlanma paymentAmount emas)', () => {
    const r = incomeForRange(
      [{ id: '1', deliveredAt: tash(2026, 8, 20), paymentMethod: CARD_LABEL, paymentAmount: 150_000, deliveryPaidAmount: 100_000 }],
      [
        { type: 'debt_settled', at: tash(2026, 9, 3), amount: 50_000, method: CASH_LABEL },
        { type: 'status_changed', at: tash(2026, 9, 3), amount: 1 },
        { type: 'debt_settled', at: tash(2026, 9, 4), amount: 0, method: CASH_LABEL },
      ],
      start,
      end,
    );
    assert.deepEqual(r, { cash: 50_000, card: 0, other: 0, debtPayments: 50_000, total: 50_000 });
  });

  it('eski yozuv: deliveryPaidAmount yo\'q — paymentAmount olinadi', () => {
    assert.equal(paidAtDelivery({ id: 'x', paymentAmount: 30 }), 30);
    assert.equal(paidAtDelivery({ id: 'x' }), 0);
  });
});

describe('chiqimlar', () => {
  it('sarflangan kun bo\'yicha; eski yozuvda — yozilgan kun', () => {
    const total = expensesForRange(
      [
        { amount: 10, spentAt: tash(2026, 9, 2) },
        { amount: 5, createdAt: tash(2026, 9, 3) },
        { amount: 7, spentAt: tash(2026, 8, 30) },
        { amount: -3, spentAt: tash(2026, 9, 2) },
      ],
      tash(2026, 9, 1),
      tash(2026, 10, 1) - 1,
    );
    assert.equal(total, 15);
  });
});

describe('buildCabinetSummary', () => {
  const s = buildCabinetSummary({
    range: '7d',
    now: NOW,
    ordersInPeriod: [
      { id: '1', createdAt: tash(2026, 9, 18), deliveredAt: tash(2026, 9, 20), paymentMethod: CASH_LABEL, deliveryPaidAmount: 100 },
      // Ikkala so'rovda ham chiqqan — bir marta sanaladi.
      { id: '1', createdAt: tash(2026, 9, 18), deliveredAt: tash(2026, 9, 20), paymentMethod: CASH_LABEL, deliveryPaidAmount: 100 },
      { id: '2', createdAt: tash(2026, 9, 12) },
    ],
    activeOrders: [
      { id: '3', createdAt: tash(2026, 9, 23, 9), status: 'yuvishda', active: true },
      { id: '4', createdAt: tash(2026, 9, 1), status: 'yetgazishga_tayyor', active: true },
    ],
    debtors: [{ id: '9', debtAmount: 40 }, { id: '8', debtAmount: 0 }],
    history: [{ type: 'debt_settled', at: tash(2026, 9, 14), amount: 30, method: CARD_LABEL }],
    expenses: [{ amount: 25, spentAt: tash(2026, 9, 21) }],
  });

  it('tushum, chiqim, foyda va taqqoslash', () => {
    assert.equal(s.income.total, 100);
    assert.equal(s.previousIncome, 30);
    assert.equal(s.expenses, 25);
    assert.equal(s.profit, 75);
  });

  it('buyurtmalar: qabul, topshirish, ishda, tayyor', () => {
    assert.deepEqual(s.orders, { created: 2, previousCreated: 1, delivered: 1, active: 2, readyToDeliver: 1, warehouse: 0 });
  });

  it('qarzdorlar — faqat haqiqiy qarz', () => {
    assert.deepEqual(s.debt, { count: 1, total: 40 });
  });

  it('kunlik qator: 7 kun, tushum topshirilgan kunda', () => {
    assert.equal(s.series.starts.length, 7);
    assert.equal(s.series.income[3], 100); // 20-sentabr
    assert.equal(s.series.income.reduce((a, b) => a + b, 0), 100);
    assert.equal(s.series.created[6], 1); // bugun qabul qilingan
    assert.equal(s.series.starts[0], tash(2026, 9, 17));
  });
});

describe('omborxona — ishda sanalmaydi', () => {
  const activeOrders = [
    { id: '1', status: 'yuvishda', active: true },
    { id: '2', status: 'yetgazishga_tayyor', active: true, readyAt: NOW - 2 * DAY },
    { id: '3', status: 'yetgazishga_tayyor', active: true, readyAt: NOW - 20 * DAY },
  ];
  const summary = (policy?: { warehouseEnabled?: boolean; warehouseDays?: number }) =>
    buildCabinetSummary({
      range: 'today',
      now: NOW,
      ordersInPeriod: [],
      activeOrders,
      debtors: [],
      history: [],
      expenses: [],
      ...(policy ? { policy } : {}),
    }).orders;

  it('standart (15 kun): 20 kunlik tayyor buyurtma omborda, ishda emas', () => {
    const o = summary();
    assert.equal(o.active, 2);
    assert.equal(o.readyToDeliver, 1);
    assert.equal(o.warehouse, 1);
  });

  it('kunlar soni qoidadan olinadi', () => {
    assert.equal(summary({ warehouseDays: 30 }).warehouse, 0);
    assert.equal(summary({ warehouseDays: 3 }).warehouse, 1);
  });

  it("omborxona o'chirilgan bo'lsa — hammasi ishda", () => {
    const o = summary({ warehouseEnabled: false });
    assert.equal(o.active, 3);
    assert.equal(o.readyToDeliver, 2);
    assert.equal(o.warehouse, 0);
  });

  it("isInWarehouse: tayyor bo'lmagan yoki readyAt yo'q — hech qachon", () => {
    assert.equal(isInWarehouse({ id: 'x', status: 'yuvishda', readyAt: NOW - 99 * DAY }, {}, NOW), false);
    assert.equal(isInWarehouse({ id: 'y', status: 'yetgazishga_tayyor' }, {}, NOW), false);
  });
});
