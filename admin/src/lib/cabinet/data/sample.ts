/**
 * Namunaviy biznes — ko'rib chiqish sahifasi va vizual sinov uchun.
 *
 * Haqiqatga yaqin: 75 kunlik buyurtmalar (hafta kuniga qarab soni
 * o'zgaradi), naqd/karta/boshqa to'lovlar, chegirma, oldindan to'lov,
 * qarz va uning keyinroq to'lanishi, omborxonada qolgan buyurtmalar,
 * qayta yuvish, turkumli chiqimlar (kassadan, qo'ldagi puldan, shaxsiy
 * puldan), xodimlarning kunlik ishi va maosh sozlamalari, kassa.
 *
 * Bir xil `seed` va `now` — har doim bir xil ma'lumot (deterministik).
 */
import { makePushIdGenerator } from '../cash';
import { listOf, parseEmployee, parseStaffPay } from '../model';
import { monthPayroll, parsePayment, type PayrollPayment } from '../payroll';
import { parseWorkDays, tallyByEmployee } from '../tally';
import { DAY, HOUR, dayKeyOf, dayStartFromYmd, dayStartOf, monthKeyOf, weekdayOf, ymdOf } from '../time';

type Raw = Record<string, unknown>;

export const SAMPLE_OWNER_UID = 'owner-sample';
export const SAMPLE_TENANT = 'namuna';

function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (p: number) => next() < p,
    pick: <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!,
  };
}

type UnitKey = 'm2' | 'metr' | 'kg' | 'dona' | 'kichik' | 'katta';

const PRODUCTS: {
  id: string;
  name: string;
  units: UnitKey[];
  price: number;
  wash: number;
  pack: number;
  qty: [number, number];
}[] = [
  { id: 'p1', name: 'Gilam yuvish', units: ['m2'], price: 12_000, wash: 2_000, pack: 500, qty: [4, 24] },
  { id: 'p2', name: 'Jun gilam', units: ['m2'], price: 18_000, wash: 3_000, pack: 700, qty: [4, 16] },
  { id: 'p3', name: 'Parda yuvish', units: ['kg'], price: 15_000, wash: 2_500, pack: 500, qty: [2, 9] },
  { id: 'p4', name: 'Adyol', units: ['kichik', 'katta'], price: 40_000, wash: 8_000, pack: 2_000, qty: [1, 1] },
  { id: 'p5', name: 'Yostiq tozalash', units: ['dona'], price: 25_000, wash: 4_000, pack: 1_000, qty: [1, 4] },
  { id: 'p6', name: 'Yo\'lak gilam', units: ['metr'], price: 10_000, wash: 1_500, pack: 400, qty: [3, 12] },
];
const PRODUCT_WEIGHTS = [0.42, 0.14, 0.12, 0.12, 0.1, 0.1];

const STAFF = [
  { id: 'e1', firstName: 'Akmal', lastName: '', sections: ['yuvish'], permissions: ['measure', 'comment'], active: true, pay: { type: 'piece', pieces: ['wash'] } },
  { id: 'e2', firstName: 'Bekzod', lastName: '', sections: ['yuvish'], permissions: ['measure', 'comment', 'rewash'], active: true, pay: { type: 'mixed', monthly: 2_000_000, pieces: ['wash'] } },
  { id: 'e3', firstName: 'Dilshod', lastName: '', sections: ['qadoqlash'], permissions: ['rewash', 'comment'], active: true, pay: { type: 'piece', pieces: ['pack'] } },
  { id: 'e4', firstName: 'Sardor', lastName: '', sections: ['yetgazma', 'ombor'], permissions: ['view_phone', 'hand_expense', 'comment'], active: true, pay: { type: 'piece', pieces: ['courier'] } },
  { id: 'e5', firstName: 'Jasur', lastName: '', sections: ['yetgazma'], permissions: ['view_phone', 'hand_expense', 'comment', 'debtors'], active: true, pay: { type: 'mixed', monthly: 1_500_000, pieces: ['courier'] } },
  { id: 'e6', firstName: 'Madina', lastName: '', sections: ['yangi'], permissions: ['view_phone', 'edit_order', 'assign_courier', 'comment', 'customers'], active: true, pay: { type: 'fixed', monthly: 3_000_000, pieces: [] } },
  { id: 'e7', firstName: 'Otabek', lastName: 'Karimov', sections: ['yuvish', 'qadoqlash'], permissions: ['measure', 'comment'], active: false, pay: { type: 'piece', pieces: ['wash', 'pack'] } },
  { id: 'e8', firstName: 'Nodira', lastName: '', sections: ['ombor'], permissions: ['kassa', 'debtors', 'expenses'], active: true, pay: { type: 'fixed', monthly: 2_500_000, pieces: [] } },
] as const;

const NAMES = [
  'Dilnoza Rahimova', 'Shoxrux Aliyev', 'Gulnora', 'Bobur Toshmatov', 'Malika', 'Sanjar Qodirov', 'Feruza',
  'Aziz Nurmatov', 'Nilufar', 'Javohir Sobirov', 'Kamola', 'Rustam', 'Zarina Yusupova', 'Ulug\'bek', 'Mohira',
  'Doniyor Ergashev', 'Sevara', 'Islom', 'Lola Hamidova', 'Temur',
];

const PICKUP_PCT = 0.03;
const DELIVER_PCT = 0.05;
const DISPATCH_FIXED = 2_000;

interface Tally {
  name: string;
  wash: Partial<Record<UnitKey, number>>;
  washN: number;
  washPay: number;
  pack: Partial<Record<UnitKey, number>>;
  packN: number;
  packPay: number;
  deliverN: number;
  deliverSum: number;
  deliverPay: number;
  pickupN: number;
  pickupSum: number;
  pickupPay: number;
  createN: number;
  createPay: number;
  rewashN: number;
  rewashPay: number;
  rewashFine: number;
  wp: Record<string, Record<string, { n: number; q: number; s: number; p: number }>>;
  pp: Record<string, Record<string, { n: number; q: number; s: number; p: number }>>;
  rp: Record<string, Record<string, { n: number; q: number; s: number; p: number }>>;
}

export function sampleTree(now: number, seed = 11): Raw {
  // Har kun va har buyurtma O'Z tasodifiy oqimidan: `now`ga bog'liq
  // shartlar (hali yetkazilmagan, qarz hali to'lanmagan…) faqat o'sha
  // buyurtmani o'zgartiradi — o'tgan kunlar raqamlari soatga qarab
  // "sakramaydi".
  let r = rng(seed);
  const stream = (kind: number, day: number, k = 0) =>
    rng(seed * 1_000_003 + kind * 7_919_003 + Math.round((day - FIRST_DAY) / DAY) * 1_009 + k);
  const today = dayStartOf(now);
  const FIRST_DAY = today - 74 * DAY;

  const orders: Raw = {};
  const history: Raw = {};
  const expenses: Raw = {};
  const workDays: Record<string, Record<string, Tally>> = {};
  let historySeq = 0;
  let orderId = 1000;

  const nameOf = (id: string) => {
    const s = STAFF.find((x) => x.id === id);
    return s ? `${s.firstName} ${s.lastName}`.trim() : 'Boshqaruvchi';
  };
  const tally = (at: number, id: string): Tally => {
    const day = dayKeyOf(at);
    const d = (workDays[day] ??= {});
    return (d[id] ??= {
      name: nameOf(id),
      wash: {},
      washN: 0,
      washPay: 0,
      pack: {},
      packN: 0,
      packPay: 0,
      deliverN: 0,
      deliverSum: 0,
      deliverPay: 0,
      pickupN: 0,
      pickupSum: 0,
      pickupPay: 0,
      createN: 0,
      createPay: 0,
      rewashN: 0,
      rewashPay: 0,
      rewashFine: 0,
      wp: {},
      pp: {},
      rp: {},
    });
  };
  const addProduct = (
    map: Tally['wp'],
    pid: string,
    unit: string,
    q: number,
    s: number,
    p: number,
  ) => {
    const u = ((map[pid] ??= {})[unit] ??= { n: 0, q: 0, s: 0, p: 0 });
    u.n += 1;
    u.q += q;
    u.s += s;
    u.p += p;
  };
  const addHistory = (orderIdValue: number, type: string, at: number, by: string, extra: Raw = {}) => {
    historySeq++;
    history[`h${String(historySeq).padStart(6, '0')}`] = {
      orderId: orderIdValue,
      type,
      at,
      byEmployeeId: by,
      byName: nameOf(by),
      ...extra,
    };
  };
  const pickProduct = () => {
    let x = r.next();
    for (let i = 0; i < PRODUCTS.length; i++) {
      x -= PRODUCT_WEIGHTS[i]!;
      if (x <= 0) return PRODUCTS[i]!;
    }
    return PRODUCTS[0]!;
  };

  for (let day = FIRST_DAY; day <= today; day += DAY) {
    const weekday = (new Date(day + 5 * 3_600_000).getUTCDay() + 6) % 7;
    const factor = weekday === 6 ? 0.55 : weekday === 5 ? 1.25 : 1;
    const growth = 1 + ((day - FIRST_DAY) / (75 * DAY)) * 0.25;
    r = stream(1, day);
    const n = Math.max(3, Math.round(13 * factor * growth * (0.7 + r.next() * 0.6)));

    for (let k = 0; k < n; k++) {
      r = stream(2, day, k);
      const createdAt = day + 9 * 3_600_000 + r.int(0, 10 * 60) * 60_000;
      if (createdAt > now) continue;
      const id = ++orderId;
      const courierPickup = r.chance(0.72);
      const createdBy = r.chance(0.8) ? 'e6' : SAMPLE_OWNER_UID;
      const customer = r.pick(NAMES);
      const phone = `9989${r.int(0, 9)}${r.int(1_000_000, 9_999_999)}`;
      const order: Raw = {
        customerName: customer,
        customerPhone: phone,
        address: courierPickup ? `${r.pick(['Chilonzor', 'Yunusobod', 'Sergeli', 'Mirzo Ulug\'bek', 'Yakkasaroy'])}, ${r.int(1, 40)}-uy` : '',
        deliveryType: courierPickup ? 'olib_kelish' : 'ozi_keldi',
        status: 'olib_kelish',
        createdBy,
        createdByName: nameOf(createdBy),
        createdAt,
        totalPrice: 0,
        active: true,
      };
      orders[String(id)] = order;
      if (createdBy === 'e6') {
        const t = tally(createdAt, 'e6');
        t.createN += 1;
        t.createPay += DISPATCH_FIXED;
      }

      const courier = r.chance(0.6) ? 'e4' : 'e5';
      const pickedUpAt = courierPickup ? createdAt + r.int(60, 6 * 60) * 60_000 : undefined;
      const broughtAt = courierPickup ? pickedUpAt! : createdAt;
      if (broughtAt > now) continue; // hali olib kelinmagan — xizmatlari yo'q

      // Xizmatlar
      const items: Raw = {};
      let total = 0;
      const itemCount = r.int(1, 4);
      const washAt = broughtAt + r.int(2, 30) * 3_600_000;
      const packAt = washAt + r.int(3, 20) * 3_600_000;
      const readyAt = packAt;
      const uncollected = r.chance(0.035);
      const deliveredAt = uncollected ? Infinity : readyAt + r.int(2, 96) * 3_600_000;
      const washer = day < today - 40 * DAY && r.chance(0.2) ? 'e7' : r.chance(0.5) ? 'e1' : 'e2';
      const packer = day < today - 40 * DAY && r.chance(0.15) ? 'e7' : 'e3';

      for (let i = 0; i < itemCount; i++) {
        const p = pickProduct();
        const unit = r.pick(p.units);
        const raw = p.qty[0] + r.next() * (p.qty[1] - p.qty[0]);
        const quantity = p.qty[0] === p.qty[1] ? 1 : unit === 'dona' ? Math.round(raw) : Math.round(raw * 10) / 10;
        const price = unit === 'katta' ? 70_000 : p.price * quantity;
        const washPay = unit === 'katta' ? 12_000 : p.wash * quantity;
        const packPay = unit === 'katta' ? 3_000 : p.pack * quantity;
        total += price;
        let status = 'navbatda';
        if (deliveredAt <= now || readyAt <= now) status = 'tayyor';
        else if (washAt <= now) status = r.chance(0.5) ? 'qadoqlashda' : 'tayyor';
        else if (broughtAt + 3_600_000 <= now && r.chance(0.35)) status = 'yuvilmoqda';
        const rewashed = deliveredAt <= now && r.chance(0.03);
        items[String(i)] = {
          itemId: `${id}-${i}`,
          productId: p.id,
          productName: p.name,
          hajm: unit === 'm2' ? `(${quantity} m²)` : unit === 'kichik' || unit === 'katta' ? unit : `${quantity} ${unit === 'metr' ? 'm' : unit}`,
          price,
          status,
          unit,
          quantity,
          ...(rewashed ? { rewashReason: 'Dog\' qolgan' } : {}),
          ...(deliveredAt <= now ? { handedAt: deliveredAt } : {}),
        };
        if (washAt <= now) {
          const w = tally(washAt, washer);
          w.wash[unit] = (w.wash[unit] ?? 0) + quantity;
          w.washN += 1;
          w.washPay += washPay;
          addProduct(w.wp, p.id, unit, quantity, price, washPay);
          if (rewashed && washAt + DAY <= now) {
            const back = tally(washAt + DAY, washer);
            back.rewashN += 1;
            back.rewashPay += washPay;
            back.rewashFine += 10_000;
            addProduct(back.rp, p.id, unit, quantity, price, washPay);
            const other = tally(washAt + DAY, washer === 'e1' ? 'e2' : 'e1');
            other.wash[unit] = (other.wash[unit] ?? 0) + quantity;
            other.washN += 1;
            other.washPay += washPay;
            addProduct(other.wp, p.id, unit, quantity, price, washPay);
          }
        }
        if (packAt <= now && status === 'tayyor') {
          const t = tally(packAt, packer);
          t.pack[unit] = (t.pack[unit] ?? 0) + quantity;
          t.packN += 1;
          t.packPay += packPay;
          addProduct(t.pp, p.id, unit, quantity, price, packPay);
        }
      }
      order.items = items;
      order.totalPrice = total;
      order.status = 'yuvishda';
      if (r.chance(0.85)) order.deadline = dayStartOf(broughtAt) + 5 * DAY + 18 * 3_600_000;

      if (courierPickup) {
        Object.assign(order, { pickedUpAt, pickedUpBy: courier, pickedUpByName: nameOf(courier) });
        const t = tally(pickedUpAt!, courier);
        t.pickupN += 1;
        t.pickupSum += total;
        t.pickupPay += Math.round(total * PICKUP_PCT);
      }

      // Oldindan to'lov
      let prepaid = 0;
      if (r.chance(0.06)) {
        prepaid = Math.round((total * 0.3) / 1000) * 1000;
        const prepayAt = broughtAt + 600_000;
        if (prepayAt <= now) {
          order.prepaidAmount = prepaid;
          addHistory(id, 'prepayment', prepayAt, createdBy === 'e6' ? 'e6' : SAMPLE_OWNER_UID, {
            amount: prepaid,
            method: r.chance(0.5) ? 'Naqd pul' : 'Karta',
          });
        } else prepaid = 0;
      }

      if (readyAt <= now) {
        order.status = 'yetgazishga_tayyor';
        order.readyAt = readyAt;
      }
      if (deliveredAt <= now) {
        const discount = r.chance(0.08) ? Math.round((total * r.int(5, 10)) / 100 / 1000) * 1000 : 0;
        const final = total - discount;
        const debt = r.chance(0.07) ? Math.round(((final - prepaid) * r.int(20, 60)) / 100 / 1000) * 1000 : 0;
        const paid = Math.max(0, final - prepaid - debt);
        const deliveredBy = courierPickup ? (r.chance(0.6) ? 'e4' : 'e5') : r.chance(0.7) ? 'e6' : SAMPLE_OWNER_UID;
        const method = r.chance(0.05) ? 'Payme' : r.chance(0.55) ? 'Naqd pul' : 'Karta';
        Object.assign(order, {
          status: 'yetgazildi',
          active: false,
          deliveredAt,
          deliveredBy,
          deliveredByName: nameOf(deliveredBy),
          paymentMethod: method,
          paymentAmount: paid,
          deliveryPaidAmount: paid,
          ...(discount > 0 ? { discountAmount: discount } : {}),
          ...(courierPickup ? { courierId: deliveredBy, courierName: nameOf(deliveredBy) } : {}),
        });
        addHistory(id, 'delivered', deliveredAt, deliveredBy);
        if (deliveredBy !== SAMPLE_OWNER_UID) {
          const t = tally(deliveredAt, deliveredBy);
          t.deliverN += 1;
          t.deliverSum += final;
          t.deliverPay += Math.round(final * DELIVER_PCT);
        }
        if (debt > 0) {
          const settleAt = deliveredAt + r.int(1, 12) * DAY;
          if (r.chance(0.6) && settleAt <= now) {
            addHistory(id, 'debt_settled', settleAt, r.chance(0.5) ? courier : SAMPLE_OWNER_UID, {
              amount: debt,
              method: r.chance(0.5) ? 'Naqd pul' : 'Karta',
            });
            order.debtAmount = 0;
          } else {
            order.debtAmount = debt;
          }
        }
      }
    }

    // Chiqimlar
    r = stream(3, day);
    const { d: dom } = ymdOf(day);
    const at = (h: number) => day + h * 3_600_000 + r.int(0, 59) * 60_000;
    const add = (e: Raw) => {
      const spentAt = e.spentAt as number;
      if (spentAt > now) return;
      expenses[`x${Object.keys(expenses).length + 1}`] = { createdAt: spentAt, ...e };
    };
    const owner = { createdBy: SAMPLE_OWNER_UID, createdByName: 'Boshqaruvchi' };
    if (dom === 1) add({ title: 'Sex ijarasi', amount: 4_500_000, spentAt: at(10), categoryId: 'ijara', categoryName: 'Ijara', source: 'kassa', method: 'naqd', cash: true, ...owner });
    if (dom === 10) add({ title: 'Elektr va suv', amount: r.int(85, 140) * 10_000, spentAt: at(11), categoryId: 'kommunal', categoryName: 'Kommunal to\'lovlar', source: 'kassa', method: 'karta', cash: true, ...owner });
    if (dom === 15) add({ title: 'Soliq to\'lovi', amount: 1_200_000, spentAt: at(12), categoryId: 'soliq', categoryName: 'Soliq', source: 'kassa', method: 'karta', cash: true, ...owner });
    if (dom === 5 || dom === 20) add({ title: 'Instagram reklama', amount: r.int(20, 50) * 10_000, spentAt: at(15), categoryId: 'reklama', categoryName: 'Reklama', source: 'kassa', method: 'karta', cash: true, ...owner });
    if (weekday === 0) add({ title: 'Kukun va shampun', amount: r.int(30, 90) * 10_000, spentAt: at(9), categoryId: 'kimyo', categoryName: 'Kimyoviy vositalar', source: 'kassa', method: 'naqd', cash: true, ...owner });
    if (r.chance(0.6)) {
      const c = r.chance(0.6) ? 'e4' : 'e5';
      add({ title: 'Benzin', amount: r.int(8, 25) * 10_000, spentAt: at(13), categoryId: 'yoqilgi', categoryName: 'Yoqilg\'i', source: 'hand', method: 'naqd', employeeId: c, employeeName: nameOf(c), cash: true, createdBy: c, createdByName: nameOf(c) });
    }
    if (r.chance(0.7)) add({ title: 'Tushlik', amount: r.int(4, 12) * 10_000, spentAt: at(13), categoryId: 'oziq', categoryName: 'Oziq-ovqat', source: 'personal', method: 'naqd', employeeId: 'e6', employeeName: 'Madina', cash: false, createdBy: 'e6', createdByName: 'Madina' });
    if (r.chance(0.05)) add({ title: 'Mashina ta\'miri', amount: r.int(15, 120) * 10_000, spentAt: at(16), categoryId: 'tamirlash', categoryName: 'Ta\'mirlash', source: 'kassa', method: 'naqd', cash: true, ...owner });
    if (day < today - 55 * DAY && r.chance(0.15)) add({ title: 'Xo\'jalik mollari', amount: r.int(5, 30) * 10_000, spentAt: at(17), ...owner });
  }

  // Ish yig'indilarini Firebase shakliga (bo'sh maydonlarsiz).
  const work_days: Raw = {};
  for (const [day, staff] of Object.entries(workDays)) {
    const d: Raw = {};
    for (const [id, t] of Object.entries(staff)) {
      const o: Raw = {};
      for (const [k, v] of Object.entries(t)) {
        if (typeof v === 'number' ? v !== 0 : typeof v === 'string' ? true : Object.keys(v as object).length > 0) o[k] = v;
      }
      d[id] = o;
    }
    work_days[day] = d;
  }

  const employees: Raw = {};
  const payroll_staff: Raw = {};
  for (const s of STAFF) {
    employees[s.id] = {
      firstName: s.firstName,
      ...(s.lastName ? { lastName: s.lastName } : {}),
      phone: `99890${s.id.slice(1).padStart(7, '1')}`,
      active: s.active,
      createdAt: FIRST_DAY - 40 * DAY,
      sections: Object.fromEntries(s.sections.map((x) => [x, true])),
      ...(s.permissions.length > 0 ? { permissions: Object.fromEntries(s.permissions.map((x) => [x, true])) } : {}),
    };
    payroll_staff[s.id] = {
      type: s.pay.type,
      ...('monthly' in s.pay ? { monthly: s.pay.monthly } : {}),
      pieces: Object.fromEntries(s.pay.pieces.map((x) => [x, true])),
    };
  }

  const payroll = samplePayroll({ now, today, seed, workDays: work_days, employees, staff: payroll_staff });
  const { moves: cash_moves, hands, kassa } = sampleMoves({ orders, history, expenses, now, today, seed, nameOf, payments: payroll.payments });
  const payroll_payments: Raw = Object.fromEntries(
    payroll.payments.map((p) => [
      p.id,
      { employeeId: p.employeeId, amount: p.amount, kind: p.kind, month: p.month, at: p.at, ...(p.note ? { note: p.note } : {}), byName: 'Boshqaruvchi', method: p.method },
    ]),
  );
  const { adjustments: payroll_adjustments, closed: payroll_closed } = payroll;
  const payroll_rates: Raw = {
    products: Object.fromEntries(PRODUCTS.map((p) => [p.id, { wash: p.wash, pack: p.pack }])),
    courierPct: DELIVER_PCT * 100,
    pickupPct: PICKUP_PCT * 100,
    dispatcherMode: 'fixed',
    dispatcherValue: DISPATCH_FIXED,
  };

  return {
    employees,
    products: Object.fromEntries(PRODUCTS.map((p) => [p.id, { name: p.name, price: p.price, createdAt: FIRST_DAY }])),
    orders,
    order_history: history,
    expenses,
    cash_moves,
    work_days,
    payroll_staff,
    payroll_payments,
    payroll_adjustments,
    payroll_closed,
    payroll_rates,
    settings: { policies: { warehouseEnabled: true, warehouseDays: 15, handLimitEnabled: true, handLimit: 1_500_000 } },
    cash_balance: {
      // Kassa va qo'llardagi pul — jurnaldan yuritilgan qoldiq.
      kassa,
      hand: { ...hands, e6: { naqd: 0.0000001, karta: 0, name: 'Madina' } },
    },
  };
}

interface SamplePayment {
  id: string;
  employeeId: string;
  amount: number;
  kind: 'advance' | 'salary';
  month: string;
  at: number;
  method: 'naqd' | 'karta';
  note?: string;
}

/**
 * Maosh — ilova qoidalari bilan haqiqatga yaqin. Maosh hisobi 2026-12 dan
 * boshlanadi: undan oldingi oyda bonus, jarima va oyni yopish YO'Q.
 *
 *  * o'tgan oy: 10-sanada dastavchiklarga, 20-sanada qolganlarga avans;
 *    joriy oyning 5-sanasida o'tgan oy oyligi — hisob bo'yicha qolgani
 *    (bittasiga qisman, bittasiga ortiqcha — barcha holat ko'rinsin);
 *  * joriy oy: avanslar, bonus/mukofot/jarima; Nodira (qat'iy oylik) oy
 *    o'rtasida to'liq hisob-kitob qilingan — uning oyi yopilgan.
 *
 * Har bir to'lov kassa jurnalida ham bor (`salary`, paymentId bir xil).
 */
function samplePayroll(input: { now: number; today: number; seed: number; workDays: Raw; employees: Raw; staff: Raw }): {
  payments: SamplePayment[];
  adjustments: Raw;
  closed: Raw;
} {
  const { now } = input;
  const from = input.today - 45 * DAY;
  const r = rng(input.seed * 131 + 7);
  const emps = listOf(input.employees, parseEmployee);
  const staff = new Map(Object.entries(input.staff).map(([id, v]) => [id, parseStaffPay(v)]));
  const days = parseWorkDays(input.workDays);
  const cur = ymdOf(now);
  const curKey = monthKeyOf(now);
  const prevLast = dayStartFromYmd(cur.y, cur.m, 1) - DAY;
  const prev = ymdOf(prevLast);
  const prevKey = monthKeyOf(prevLast);
  const at = (y: number, m: number, d: number, h: number) => dayStartFromYmd(y, m, d) + h * HOUR + r.int(0, 40) * 60_000;
  const payments: SamplePayment[] = [];
  const pay = (p: Omit<SamplePayment, 'id'>) => {
    if (p.at > now || p.at < from || p.amount <= 0) return;
    payments.push({ ...p, id: `pp-${dayKeyOf(p.at)}-${p.employeeId}-${p.kind}` });
  };
  const asPayments = (list: readonly SamplePayment[]): PayrollPayment[] =>
    list.map((p) => parsePayment(p.id, { ...p })!).filter(Boolean);

  // O'tgan oy avanslari.
  for (const e of ['e4', 'e5']) pay({ employeeId: e, amount: r.int(3, 6) * 100_000, kind: 'advance', month: prevKey, at: at(prev.y, prev.m, 10, 18), method: 'naqd' });
  for (const e of ['e1', 'e2', 'e3', 'e6', 'e8']) {
    pay({ employeeId: e, amount: r.int(5, 10) * 100_000, kind: 'advance', month: prevKey, at: at(prev.y, prev.m, 20, 17), method: e === 'e6' ? 'karta' : 'naqd' });
  }

  // Joriy oyning 5-sanasi: o'tgan oy oyligi — hisob bo'yicha qolgani.
  const prevWork = tallyByEmployee(days, dayKeyOf(dayStartFromYmd(prev.y, prev.m, 1)), dayKeyOf(prevLast));
  const salaryAt = at(cur.y, cur.m, 5, 17);
  for (const row of monthPayroll({ employees: emps, staff, work: prevWork, payments: asPayments(payments) })) {
    if (!row.configured) continue;
    const left = Math.round(row.remaining);
    const amount = row.employeeId === 'e3' ? Math.round((left * 0.8) / 1_000) * 1_000 : row.employeeId === 'e5' ? left + 150_000 : left;
    pay({ employeeId: row.employeeId, amount, kind: 'salary', month: prevKey, at: salaryAt, method: 'naqd' });
  }

  // Joriy oy: avanslar, bonus va jarima.
  for (const e of ['e4', 'e5']) pay({ employeeId: e, amount: r.int(3, 6) * 100_000, kind: 'advance', month: curKey, at: at(cur.y, cur.m, 10, 18), method: 'naqd' });
  pay({ employeeId: 'e8', amount: 1_000_000, kind: 'advance', month: curKey, at: at(cur.y, cur.m, 3, 12), method: 'karta' });
  const adjustments: Raw = {};
  const adjust = (id: string, employeeId: string, amount: number, kind: string, d: number, h: number, note: string) => {
    const when = dayStartFromYmd(cur.y, cur.m, d) + h * HOUR;
    if (when <= now) adjustments[id] = { employeeId, amount, kind, month: curKey, at: when, note, byName: 'Boshqaruvchi' };
  };
  adjust('pa-fine-e4', 'e4', 50_000, 'fine', 6, 9, 'Ishga kechikdi');
  adjust('pa-bonus-e2', 'e2', 150_000, 'bonus', 9, 19, 'Reja bajarildi');
  adjust('pa-reward-e6', 'e6', 200_000, 'reward', 11, 19, 'Mijozlardan maqtov');

  // Nodira: 12-sanada to'liq hisob-kitob — qolgani berilib, oyi yopilgan.
  const closed: Raw = {};
  const closeAt = dayStartFromYmd(cur.y, cur.m, 12) + 18 * HOUR;
  if (closeAt <= now) {
    const mine = payments.filter((p) => p.employeeId === 'e8' && p.month === curKey);
    const row = monthPayroll({ employees: emps, staff, work: new Map(), payments: asPayments(mine) }).find((x) => x.employeeId === 'e8');
    if (row?.configured) {
      const left = Math.round(row.accrued - row.paid);
      pay({ employeeId: 'e8', amount: left, kind: 'salary', month: curKey, at: closeAt, method: 'naqd', note: 'Oy yopildi' });
      closed[curKey] = { e8: { at: closeAt + 1_000, accrued: row.accrued, paid: row.paid + Math.max(left, 0), byName: 'Boshqaruvchi' } };
    }
  }
  return { payments, adjustments, closed };
}

/**
 * Kassa jurnali (oxirgi 45 kun) — ilovadagi `CashService` yozuvlari
 * shaklida. Qoldiqlar JURNALDAN yuritiladi (haqiqiy biznesdagidek):
 * xodim to'lov oladi va qo'lidagi puldan sarflaydi, egasi har kuni
 * kechqurun qo'ldagi pulni kassaga qabul qiladi (ba'zan naqdning bir
 * qismi qo'lda qoladi), juma kuni kassadan foydani oladi, kassa kamayib
 * ketsa pul qo'yadi; ijara, kommunal va avanslar kassadan chiqadi.
 * Bugungi to'lovlar hali qo'llarda. Alohida tasodifiy oqim — boshqa
 * namunaviy raqamlar o'zgarmaydi.
 */
function sampleMoves(input: {
  orders: Raw;
  history: Raw;
  expenses: Raw;
  now: number;
  today: number;
  seed: number;
  nameOf: (id: string) => string;
  payments: readonly SamplePayment[];
}): { moves: Raw; hands: Raw; kassa: { naqd: number; karta: number } } {
  const { now, today, nameOf } = input;
  const from = today - 45 * DAY;
  const r = rng(input.seed * 89 + 5);
  const key = makePushIdGenerator(rng(input.seed * 97 + 13).next);
  type Move = { at: number; kind: string; amount: number; method: 'naqd' | 'karta'; source?: string; employeeId?: string } & Raw;
  const base: Move[] = [];
  const add = (m: Move) => {
    if (m.at >= from && m.at <= now) base.push(m);
  };
  const owner = { byId: SAMPLE_OWNER_UID, byName: 'Boshqaruvchi' };
  const collect = (at: number, by: string, amount: number, method: 'naqd' | 'karta', orderId: unknown) =>
    add({ at, kind: 'collect', amount, method, employeeId: by, employeeName: nameOf(by), byId: by, byName: nameOf(by), ...(typeof orderId === 'number' ? { orderId } : {}) });

  for (const o of Object.values(input.orders) as Raw[]) {
    const at = o.deliveredAt as number | undefined;
    const amount = o.paymentAmount as number | undefined;
    const by = o.deliveredBy as string | undefined;
    if (!at || !amount || amount <= 0 || !by) continue;
    collect(at, by, amount, o.paymentMethod === 'Karta' ? 'karta' : 'naqd', o.id);
  }
  for (const h of Object.values(input.history) as Raw[]) {
    if (h.type !== 'debt_settled' || typeof h.amount !== 'number') continue;
    collect(h.at as number, h.byEmployeeId as string, h.amount, h.method === 'Karta' ? 'karta' : 'naqd', h.orderId);
  }
  for (const [id, e] of Object.entries(input.expenses) as [string, Raw][]) {
    if (e.cash !== true) continue;
    const source = e.source === 'hand' ? 'hand' : 'kassa';
    add({
      at: e.spentAt as number,
      kind: 'expense',
      amount: e.amount as number,
      method: e.method === 'karta' ? 'karta' : 'naqd',
      source,
      ...(source === 'hand' ? { employeeId: e.employeeId as string, employeeName: e.employeeName } : {}),
      byId: e.createdBy,
      byName: e.createdByName,
      expenseId: id,
      category: e.categoryName,
      note: e.title,
    });
  }
  // Maosh to'lovlari — kassadan (ilovadagi `PayrollService.addPayment`).
  // Oylik kuni egasi kassaga pul qo'yadi: oylik summasi kassadagidan ko'p.
  for (const p of input.payments) {
    const label = p.kind === 'advance' ? 'Avans' : 'Oylik';
    if (p.kind === 'salary') {
      add({ at: p.at - 60_000, kind: 'income', source: 'kassa', amount: p.amount, method: p.method, note: 'Egasi oylik uchun kassaga pul qo\'ydi', ...owner });
    }
    add({
      at: p.at,
      kind: 'salary',
      amount: p.amount,
      method: p.method,
      source: 'kassa',
      employeeId: p.employeeId,
      employeeName: nameOf(p.employeeId),
      paymentId: p.id,
      note: `${label} · ${p.month}${p.note === 'Oy yopildi' ? ' (oy yopildi)' : ''}`,
      ...owner,
    });
  }

  // Vaqt bo'yicha yuritish.
  const hands: Record<string, { naqd: number; karta: number; name: string }> = {};
  const kassa = { naqd: 2_000_000, karta: 1_500_000 };
  const apply = (m: Move) => {
    const hand = m.kind === 'collect' ? m.amount : m.kind === 'accept' ? -m.amount : m.kind === 'expense' && m.source === 'hand' ? -m.amount : 0;
    if (hand !== 0 && m.employeeId) {
      const h = (hands[m.employeeId] ??= { naqd: 0, karta: 0, name: m.employeeId === SAMPLE_OWNER_UID ? '' : nameOf(m.employeeId) });
      h[m.method] += hand;
    }
    const k =
      m.kind === 'accept' || m.kind === 'income' ? m.amount
      : m.kind === 'withdraw' || m.kind === 'salary' ? -m.amount
      : m.kind === 'expense' && m.source !== 'hand' ? -m.amount
      : 0;
    kassa[m.method] += k;
  };
  base.sort((a, b) => a.at - b.at);
  const extra: Move[] = [];
  const push = (m: Move) => {
    extra.push(m);
    apply(m);
  };
  let i = 0;
  for (let day = from; day < today; day += DAY) {
    const cut = day + 19 * HOUR;
    while (i < base.length && base[i]!.at < cut) apply(base[i++]!);
    for (const emp of Object.keys(hands).sort()) {
      const h = hands[emp]!;
      const at = cut + r.int(0, 90) * 60_000;
      const naqd = h.naqd >= 1_000 ? (r.chance(0.15) ? Math.round((h.naqd * 0.8) / 1_000) * 1_000 : Math.round(h.naqd)) : 0;
      const karta = h.karta >= 1_000 ? Math.round(h.karta) : 0;
      for (const [method, amount] of [['naqd', naqd], ['karta', karta]] as const) {
        if (amount > 0) push({ at, kind: 'accept', amount, method, employeeId: emp, employeeName: nameOf(emp), ...owner });
      }
    }
    const wd = weekdayOf(day);
    const late = day + 21 * HOUR + r.int(0, 50) * 60_000;
    if (wd === 4) {
      const naqd = Math.floor((kassa.naqd * 0.8) / 100_000) * 100_000;
      const karta = Math.floor((kassa.karta * 0.6) / 100_000) * 100_000;
      if (naqd >= 500_000) push({ at: late, kind: 'withdraw', source: 'kassa', amount: naqd, method: 'naqd', note: 'Egasi foydani oldi', ...owner });
      if (karta >= 500_000) push({ at: late + 60_000, kind: 'withdraw', source: 'kassa', amount: karta, method: 'karta', note: 'Kartadan egasining hisobiga', ...owner });
    } else if (kassa.naqd < 1_000_000) {
      push({ at: late, kind: 'income', source: 'kassa', amount: r.int(15, 30) * 100_000, method: 'naqd', note: 'Egasi kassaga pul qo\'ydi', ...owner });
    }
  }
  while (i < base.length) apply(base[i++]!);

  const out: Raw = {};
  for (const m of [...base, ...extra].sort((a, b) => a.at - b.at)) out[key(m.at)] = m;
  return { moves: out, hands, kassa: { naqd: Math.round(kassa.naqd), karta: Math.round(kassa.karta) } };
}
