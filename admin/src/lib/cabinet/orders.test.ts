import { describe, expect, it } from 'vitest';

import { parseHistory, parseOrder, type Order, type Raw } from './model';
import {
  activeStats,
  customerSummary,
  deadlineText,
  debtDays,
  debtStats,
  dueOf,
  finalPrice,
  historyEvent,
  isOverdue,
  itemsProgress,
  itemsSummary,
  listTotals,
  matchesActiveFilter,
  matchesOrderQuery,
  matchesOrderText,
  matchesPeriodFilter,
  milestones,
  orderTimeline,
  ordersDoc,
  ordersFileName,
  orderStage,
  paidOf,
  parseOrderQuery,
  progressText,
  sortActive,
  uniqueOrders,
  whenText,
} from './orders';
import { som } from './format';
import { monthPeriod } from './time';

const H = 3_600_000;
const D = 24 * H;
const NOW = Date.UTC(2026, 11, 14, 7); // 14-dekabr, 12:00 (Toshkent)

function order(id: number, over: Raw = {}): Order {
  return parseOrder(String(id), {
    customerName: 'Dilnoza Rahimova',
    customerPhone: '998901234567',
    address: 'Chilonzor, 12-uy',
    status: 'yuvishda',
    createdAt: NOW - 2 * D,
    createdBy: 'e6',
    createdByName: 'Madina',
    totalPrice: 300_000,
    items: {
      0: { productName: 'Gilam', status: 'tayyor', unit: 'm2', quantity: 12.5, price: 200_000, hajm: '(12.5 m²)' },
      1: { productName: 'Parda', status: 'yuvilmoqda', unit: 'kg', quantity: 4, price: 100_000, hajm: '4 kg' },
    },
    active: true,
    ...over,
  });
}

describe('bosqich va kechikish', () => {
  it('holatlar bosqichga mos', () => {
    expect(orderStage(order(1, { status: 'olib_kelish' }))).toBe('olib');
    expect(orderStage(order(1, { status: 'ishni_boshlash' }))).toBe('sex');
    expect(orderStage(order(1, { status: 'yuvishda' }))).toBe('sex');
    expect(orderStage(order(1, { status: 'yetgazishga_tayyor' }))).toBe('tayyor');
    expect(orderStage(order(1, { status: 'yetgazildi' }))).toBe('topshirildi');
  });

  it('muddati o\'tgan — faqat topshirilmagan buyurtma', () => {
    expect(isOverdue(order(1, { deadline: NOW - H }), NOW)).toBe(true);
    expect(isOverdue(order(1, { deadline: NOW + H }), NOW)).toBe(false);
    expect(isOverdue(order(1), NOW)).toBe(false);
    expect(isOverdue(order(1, { deadline: NOW - H, status: 'yetgazildi' }), NOW)).toBe(false);
  });
});

describe('pul — ilovadagi qoidalar', () => {
  it('ishdagi buyurtma: to\'langan = oldindan, qolgani topshirishda', () => {
    const o = order(1, { prepaidAmount: 50_000 });
    expect(finalPrice(o)).toBe(300_000);
    expect(paidOf(o)).toBe(50_000);
    expect(dueOf(o)).toBe(250_000);
  });

  it('topshirilgan: yakuniy = narx − chegirma, to\'langan + qarz = yakuniy', () => {
    const o = order(1, { status: 'yetgazildi', deliveredAt: NOW - D, discountAmount: 20_000, debtAmount: 80_000, prepaidAmount: 50_000 });
    expect(finalPrice(o)).toBe(280_000);
    expect(dueOf(o)).toBe(80_000);
    expect(paidOf(o) + dueOf(o)).toBe(finalPrice(o));
  });

  it('ortiqcha oldindan to\'lov manfiy qoldiq bermaydi', () => {
    expect(dueOf(order(1, { prepaidAmount: 999_000 }))).toBe(0);
  });

  it('jami ko\'rsatkichlar', () => {
    const list = [
      order(1, { prepaidAmount: 50_000 }),
      order(2, { status: 'yetgazildi', deliveredAt: NOW, discountAmount: 10_000, debtAmount: 0 }),
    ];
    const t = listTotals(list);
    expect(t).toEqual({ count: 2, delivered: 1, amount: 590_000, discount: 10_000, paid: 340_000, due: 250_000 });
  });
});

describe('xizmatlar', () => {
  it('tayyorlik va qisqa matn', () => {
    const o = order(1);
    expect(itemsProgress(o)).toEqual({ total: 2, ready: 1, handed: 0, rewash: 0 });
    expect(progressText(o)).toBe('1/2 tayyor');
    expect(itemsSummary(o)).toMatch(/^2 ta xizmat · /);
    expect(progressText(order(1, { status: 'olib_kelish', items: null, totalPrice: 0 }))).toBe('Xizmat kiritilmagan');
    expect(progressText(order(1, { status: 'yetgazildi' }))).toBe('2 tasi topshirilgan');
  });

  it('qayta yuvish birinchi ko\'rsatiladi', () => {
    const o = order(1, { items: { 0: { productName: 'Gilam', status: 'qayta_yuvildi', price: 1 } } });
    expect(progressText(o)).toBe('1 tasi qayta yuvishda');
  });
});

describe('qidiruv', () => {
  it('raqam, telefon va matn ajratiladi', () => {
    expect(parseOrderQuery('')).toEqual({ kind: 'none' });
    expect(parseOrderQuery('125')).toMatchObject({ kind: 'id', id: 125, marked: false });
    expect(parseOrderQuery('№ 125')).toMatchObject({ kind: 'id', id: 125, marked: true });
    expect(parseOrderQuery('#7')).toMatchObject({ kind: 'id', id: 7, marked: true });
    expect(parseOrderQuery('+998 90 123 45 67')).toMatchObject({ kind: 'phone', phone: '998901234567' });
    expect(parseOrderQuery('90-123-45-67')).toMatchObject({ kind: 'phone', phone: '998901234567' });
    expect(parseOrderQuery('(90) 123 45 67')).toMatchObject({ kind: 'phone', phone: '998901234567' });
    expect(parseOrderQuery('1234567')).toMatchObject({ kind: 'text' });
    expect(parseOrderQuery('0')).toMatchObject({ kind: 'text' });
    expect(parseOrderQuery('Dilnoza')).toMatchObject({ kind: 'text' });
    expect(parseOrderQuery('Gilam 12')).toMatchObject({ kind: 'text' });
  });

  it('"+" bilan telefon yozilayotganda buyurtma raqami deb olinmaydi', () => {
    expect(parseOrderQuery('+998')).toMatchObject({ kind: 'text' });
    expect(parseOrderQuery('+998 9')).toMatchObject({ kind: 'text' });
    expect(parseOrderQuery('+998 90 123')).toMatchObject({ kind: 'text' });
  });

  it('matn: ism (kirillda ham), manzil, xizmat, telefon qismi', () => {
    const o = order(77);
    expect(matchesOrderText(o, 'dilnoza')).toBe(true);
    expect(matchesOrderText(o, 'Дилноза')).toBe(true);
    expect(matchesOrderText(o, 'chilonzor parda')).toBe(true);
    expect(matchesOrderText(o, '4567')).toBe(true);
    expect(matchesOrderText(o, '+998 90 12')).toBe(true);
    expect(matchesOrderText(o, '77')).toBe(true);
    expect(matchesOrderText(o, '7')).toBe(false);
    expect(matchesOrderText(o, 'yunusobod')).toBe(false);
  });

  it('ro\'yxat ichida: raqam aniq, belgisiz raqam telefon qismiga ham mos', () => {
    const o = order(77);
    expect(matchesOrderQuery(o, parseOrderQuery('77'))).toBe(true);
    expect(matchesOrderQuery(o, parseOrderQuery('№ 456'))).toBe(false);
    expect(matchesOrderQuery(o, parseOrderQuery('456'))).toBe(true);
    expect(matchesOrderQuery(o, parseOrderQuery('45'))).toBe(false);
    expect(matchesOrderQuery(o, parseOrderQuery('901234567'))).toBe(true);
    expect(matchesOrderQuery(o, parseOrderQuery('911234567'))).toBe(false);
  });
});

describe('mijoz va vaqt', () => {
  it('mijoz xulosasi: oxirgi ism, topshirilganlar summasi, qarz', () => {
    const s = customerSummary([
      order(1, { createdAt: NOW - 30 * D, status: 'yetgazildi', deliveredAt: NOW - 28 * D, discountAmount: 10_000, debtAmount: 40_000 }),
      order(2, { createdAt: NOW - D, customerName: 'Dilnoza R.' }),
    ])!;
    expect(s).toMatchObject({ name: 'Dilnoza R.', orders: 2, inWork: 1, delivered: 1, spent: 290_000, debt: 40_000 });
    expect(s.firstAt).toBe(NOW - 30 * D);
    expect(customerSummary([])).toBeNull();
  });

  it('muddat matni', () => {
    expect(deadlineText(order(1), NOW)).toBeNull();
    expect(deadlineText(order(1, { deadline: NOW - 5 * H - 60_000 }), NOW)).toBe('5 soat kechikdi');
    expect(deadlineText(order(1, { deadline: NOW - 60_000 }), NOW)).toBe('1 soat kechikdi');
    expect(deadlineText(order(1, { deadline: NOW - 2 * D - H }), NOW)).toBe('2 kun kechikdi');
    expect(deadlineText(order(1, { deadline: NOW + 6 * H }), NOW)).toBe('Bugun, 18:00');
    expect(whenText(NOW + D, NOW)).toBe('Ertaga, 12:00');
    expect(whenText(NOW - D, NOW)).toBe('Kecha, 12:00');
    expect(whenText(NOW + 3 * D, NOW)).toBe('17-dekabr, 12:00');
  });

  it('qarz ko\'rsatkichlari', () => {
    const s = debtStats(
      [
        order(1, { status: 'yetgazildi', deliveredAt: NOW - 40 * D, debtAmount: 100_000, customerName: 'Aziz' }),
        order(2, { status: 'yetgazildi', deliveredAt: NOW - 2 * D, debtAmount: 50_000 }),
        order(3, { status: 'yetgazildi', deliveredAt: NOW - D, debtAmount: 20_000, customerPhone: '998911111111' }),
      ],
      NOW,
    );
    expect(s).toEqual({ total: 170_000, orders: 3, customers: 2, stale: { count: 1, amount: 100_000 }, oldest: { days: 40, name: 'Aziz' } });
  });
});

describe('filtrlar va tartib', () => {
  const list = [
    order(1, { status: 'olib_kelish' }),
    order(2, { deadline: NOW - H }),
    order(3, { status: 'yetgazishga_tayyor', deadline: NOW + 2 * H }),
    order(4, { status: 'yetgazildi', deliveredAt: NOW, debtAmount: 5_000 }),
  ];

  it('ishdagilar filtri', () => {
    expect(list.filter((o) => matchesActiveFilter(o, 'kech', NOW)).map((o) => o.id)).toEqual([2]);
    expect(list.filter((o) => matchesActiveFilter(o, 'tayyor', NOW)).map((o) => o.id)).toEqual([3]);
  });

  it('davr filtri', () => {
    expect(list.filter((o) => matchesPeriodFilter(o, 'ishda')).map((o) => o.id)).toEqual([1, 2, 3]);
    expect(list.filter((o) => matchesPeriodFilter(o, 'qarz')).map((o) => o.id)).toEqual([4]);
  });

  it('kechikkan birinchi, keyin muddati yaqin', () => {
    expect(sortActive(list.slice(0, 3), NOW).map((o) => o.id)).toEqual([2, 3, 1]);
  });

  it('ko\'rsatkichlar topshirilganni sanamaydi', () => {
    const s = activeStats(list, NOW, NOW + 12 * H);
    expect(s.total).toBe(3);
    expect(s.overdue).toBe(1);
    expect(s.dueToday).toBe(1);
    expect(s.byStage).toEqual({ olib: 1, sex: 1, tayyor: 1, topshirildi: 0 });
  });

  it('takrorsiz birlashma va qarz kunlari', () => {
    expect(uniqueOrders([list[0]!, list[1]!], [list[1]!], undefined).length).toBe(2);
    expect(debtDays(order(1, { deliveredAt: NOW - 3 * D - H }), NOW)).toBe(3);
    expect(debtDays(order(1), NOW)).toBeNull();
  });
});

describe('tarix — ilovadagi matnlar', () => {
  const h = (raw: Raw) => historyEvent(parseHistory('h1', { orderId: 1, at: NOW, byName: 'Madina', ...raw }));

  it('asosiy turlar', () => {
    expect(h({ type: 'order_created', toStatus: 'olib_kelish' }).text).toBe('Buyurtma yaratildi (Olib kelish)');
    expect(h({ type: 'item_status_changed', itemProductName: 'Gilam', toStatus: 'tayyor' }).text).toBe('Gilam: qadoqlandi, tayyor');
    expect(h({ type: 'item_status_changed', itemProductName: 'Gilam', toStatus: 'qayta_yuvildi', note: 'dog\'' }).text).toBe(
      'Gilam: qayta yuvishga qaytarildi — sabab: dog\'',
    );
    expect(h({ type: 'prepayment', amount: 50_000, method: 'Naqd pul' }).text).toBe(`Oldindan to'lov: ${som(50_000)} (Naqd pul)`);
    expect(h({ type: 'debt_settled', amount: 80_000, method: 'Karta' }).text).toBe(`Qarz to'landi: ${som(80_000)} (Karta)`);
    expect(h({ type: 'status_changed', fromStatus: 'olib_kelish', toStatus: 'yuvishda' }).text).toBe(
      'Mijozdan olib kelindi, sexga qabul qilindi',
    );
    expect(h({ type: 'status_changed', fromStatus: 'yetgazishga_tayyor', toStatus: 'yetgazildi' }).text).toBe('Mijozga topshirildi');
    expect(h({ type: 'noma\'lum' }).text).toBe('Buyurtmada o\'zgarish');
  });

  it('tarix + undagi yo\'q asosiy bosqichlar, vaqt bo\'yicha', () => {
    const o = order(1, { createdAt: NOW - 3 * D, pickedUpAt: NOW - 2 * D, pickedUpByName: 'Sardor', status: 'yetgazildi', deliveredAt: NOW - H, deliveredByName: 'Aziz' });
    const hist = [
      parseHistory('h1', { orderId: 1, type: 'order_created', toStatus: 'olib_kelish', at: NOW - 3 * D, byName: 'Madina' }),
      parseHistory('h2', { orderId: 1, type: 'prepayment', amount: 10_000, method: 'Karta', at: NOW - D, byName: 'Madina' }),
    ];
    expect(orderTimeline(o, hist).map((e) => e.text)).toEqual([
      'Buyurtma yaratildi (Olib kelish)',
      'Mijozdan olib kelindi',
      `Oldindan to'lov: ${som(10_000)} (Karta)`,
      'Mijozga topshirildi',
    ]);
    // To'liq tarixda bosqich takrorlanmaydi.
    const full = [...hist, parseHistory('h3', { orderId: 1, type: 'status_changed', fromStatus: 'olib_kelish', toStatus: 'yuvishda', at: NOW - 2 * D })];
    expect(orderTimeline(o, full).filter((e) => e.text.startsWith('Mijozdan olib kelindi')).length).toBe(1);
    expect(orderTimeline(o, undefined).length).toBe(3);
  });

  it('asosiy bosqichlar buyurtmaning o\'zidan', () => {
    const m = milestones(order(1, { pickedUpAt: NOW - D, pickedUpByName: 'Sardor', readyAt: NOW - H }));
    expect(m.map((x) => x.text)).toEqual(['Buyurtma qabul qilindi', 'Mijozdan olib kelindi', 'Hamma xizmat tayyor bo\'ldi']);
  });
});

describe('Excel hujjati', () => {
  it('qatorlar va jami bir-biriga mos', () => {
    const list = [order(2, { prepaidAmount: 50_000 }), order(1, { status: 'yetgazildi', deliveredAt: NOW, debtAmount: 30_000 })];
    const doc = ordersDoc({ business: 'Toza Gilam', title: 'Buyurtmalar', scope: 'Dekabr 2026', orders: list, now: NOW });
    const t = doc.sections[0]!.tables[0]!;
    expect(t.rows.map((r) => r[0])).toEqual([1, 2]);
    const col = (name: string) => t.columns.findIndex((c) => c.header === name);
    const sum = (name: string) => t.rows.reduce((s, r) => s + ((r[col(name)] as number | null) ?? 0), 0);
    expect(t.totals![col('Yakuniy narx')]).toBe(sum('Yakuniy narx'));
    expect(t.totals![col('To\'langan')]).toBe(sum('To\'langan'));
    expect(t.totals![col('Qoldiq / qarz')]).toBe(sum('Qoldiq / qarz'));
    expect(sum('To\'langan') + sum('Qoldiq / qarz')).toBe(sum('Yakuniy narx'));
  });

  it('fayl nomi', () => {
    expect(ordersFileName('Toza Gilam', 'buyurtmalar', monthPeriod(2026, 12), NOW)).toBe('Toza-Gilam_buyurtmalar_2026-12.xlsx');
    expect(ordersFileName('Toza Gilam', 'ishdagi-buyurtmalar', null, NOW)).toBe('Toza-Gilam_ishdagi-buyurtmalar_2026-12-14.xlsx');
  });
});
