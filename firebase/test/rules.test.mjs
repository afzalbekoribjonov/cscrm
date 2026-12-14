/**
 * Baza qoidalari sinovi — Firebase EMULATORIDA, jonli bazaga tegmasdan.
 *
 * Ishga tushirish (`firebase/` papkasidan, Java 11+ kerak):
 *   npm install
 *   npm test
 *
 * Qoidalar to'g'ridan-to'g'ri MANBADAN (`rules.mjs`) olinadi.
 *
 * "ilova:" holatlari — ilovaning haqiqiy yozuv va o'qish yo'llari
 * (order_service.dart, expense_service.dart, product_service.dart,
 * employee_service.dart, home_shell.dart). Qoidani o'zgartirganda ular
 * o'tishi SHART: mijozlar qo'lidagi ilova eski versiyada qolishi mumkin.
 *
 * Hujum holatlari (X1, X3...) — docs/KAMCHILIKLAR.md dagi
 * "2026-09-23 xavfsizlik auditi" bandlari. 2026-09-23 da ular avvalgi
 * qoidalarda haqiqatan O'TISHI emulatorda tasdiqlangan.
 */
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';

import { rules, stripComments } from '../rules.mjs';

const TS = { '.sv': 'timestamp' };

// Obuna muddati sinovlari uchun haqiqiy vaqt (emulatordagi `now` ham shu).
const NOW = Date.now();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Muddat sinovi uchun biznes: litsenziyadan boshqa hammasi bir xil. */
const expiryTenant = (n, license) => ({
  profile: { name: `Muddat ${n}`, ownerUid: `owner${n}`, createdAt: 1 },
  ...(license ? { license } : {}),
  members: { [`owner${n}`]: true },
  employees: { e1: { firstName: 'A', lastName: '', phone: `99890111224${n}`, active: true } },
  counters: { orderId: 1 },
  orders: { 1: { id: 1, status: 'qabul', active: true, createdAt: 1 } },
});

/** Ilova saqlaydigan to'liq qonuniyatlar (BusinessPolicies.toMap). */
const POLICIES = {
  deadlineDays: 3,
  deadlineRequired: true,
  addressRequired: false,
  pickupGpsRequired: false,
  debtAllowed: true,
  measureBeforeWash: false,
  measureBeforePackaging: true,
  rewashReasonRequired: true,
  partialHandoverEnabled: true,
  warehouseEnabled: true,
  warehouseDays: 15,
};

const SEED = {
  tenants: {
    t1: {
      profile: { name: 'Biznes 1', ownerUid: 'owner1', createdAt: 1 },
      license: { planId: 'm1', kind: 'subscription', startedAt: 1, expiresAt: 9e12 },
      members: { owner1: true },
      employees: {
        e1: { firstName: 'Ali', lastName: '', phone: '998901112233', active: true, pinHash: 'ESKI_JOYDAGI_HASH', permissions: { hand_expense: true } },
        e2: { firstName: 'Vali', lastName: '', phone: '998901112234', active: false },
        // Eski yozuv — `active` maydoni umuman yo'q.
        e3: { firstName: 'Eski', lastName: '', phone: '998901112235' },
        // Kassir (2026-12-10): `kassa` vakolati.
        e4: { firstName: 'Kassir', lastName: '', phone: '998901112236', active: true, permissions: { kassa: true } },
        // Bloklangan kassir — vakolati bor, lekin faol emas.
        e5: { firstName: 'Sobiq', lastName: '', phone: '998901112237', active: false, permissions: { kassa: true } },
      },
      products: { p1: { name: 'Gilam', price: 10000 } },
      counters: { orderId: 2 },
      orders: {
        1: { id: 1, status: 'qabul', active: true, createdAt: 1, items: { i1: { price: 1000 } } },
        2: { id: 2, status: 'qabul', active: true, createdAt: 2 },
      },
      order_history: { h1: { orderId: 1, type: 'created', at: 1 } },
      expenses: { x1: { amount: 5000, spentAt: 1 } },
      payments: { pay1: { amount: 1 } },
      payment_requests: { r1: { status: 'pending' } },
      payroll_rates: { products: { p1: { wash: 1500, pack: 500 } }, courierPct: 5, dispatcherMode: 'percent', dispatcherValue: 2 },
      payroll_staff: { e1: { type: 'mixed', monthly: 3000000, pieces: { wash: true } } },
      payroll_payments: { pp1: { employeeId: 'e1', amount: 500000, kind: 'advance', month: '2026-11', at: 1 } },
      work_days: { 20261120: { e1: { name: 'Ali', washN: 2, washPay: 18000, wash: { m2: 12 } } } },
      warnings: { e1: { w1: { at: 1, orderId: 1, itemKey: 'i1', productName: 'Gilam', reason: "Dog'", byId: 'e3', byName: 'Eski' } } },
      cash_balance: { kassa: { naqd: 100000, karta: 0 }, hand: { e1: { naqd: 50000, karta: 20000, name: 'Ali' }, e3: { naqd: 10000 } } },
      cash_moves: { m1: { at: 1, kind: 'collect', amount: 50000, method: 'naqd', employeeId: 'e1', byId: 'e1', byName: 'Ali' } },
      alerts: { e1: { a1: { at: 1, type: 'call', orderId: 1, customerName: 'Mijoz', note: 'Tezlashtiring', byId: 'e3', byName: 'Eski' } } },
      payroll_adjustments: { ad1: { employeeId: 'e1', amount: 100000, kind: 'bonus', month: '2026-12', at: 1 } },
      payroll_self: { e1: { '2026-12': { advance: 200000 } } },
      work_months: { 202612: { e1: { name: 'Ali', washN: 2 } } },
    },
    t2: {
      profile: { name: 'Biznes 2', ownerUid: 'owner2', createdAt: 1 },
      license: { planId: 'm1', kind: 'subscription', startedAt: 1, expiresAt: 9e12 },
      members: { owner2: true },
      orders: { 1: { id: 1, status: 'qabul', active: true, createdAt: 1 } },
    },
    t3: {
      profile: { name: "To'xtatilgan", ownerUid: 'owner3', createdAt: 1 },
      license: { planId: 'm1', kind: 'subscription', startedAt: 1, expiresAt: 9e12, suspended: true },
      members: { owner3: true },
      employees: { e1: { firstName: 'S', lastName: '', phone: '998901112239', active: true } },
      counters: { orderId: 1 },
      orders: { 1: { id: 1, status: 'qabul', active: true, createdAt: 1 } },
    },
    // --- Obuna muddati (2026-12-14) ---
    t4: expiryTenant(4, { planId: 'trial', kind: 'trial', startedAt: 1, expiresAt: NOW - 2 * DAY }),
    t5: expiryTenant(5, { planId: 'm1', kind: 'subscription', startedAt: 1, expiresAt: NOW - HOUR }),
    t6: expiryTenant(6, { planId: 'life', kind: 'lifetime', startedAt: 1, nextAnnualFeeAt: NOW - 3 * DAY }),
    t7: expiryTenant(7, { planId: 'life', kind: 'lifetime', startedAt: 1, nextAnnualFeeAt: NOW + 30 * DAY }),
    t8: expiryTenant(8, null),
    t9: expiryTenant(9, { planId: 'm1', kind: 'subscription', startedAt: 1, expiresAt: 'buzilgan' }),
  },
  broadcasts: { b1: { title: 'Yangilik', body: 'x', createdAt: 1, createdBy: 'SUPER_ADMIN_UID' } },
  telegram: {
    admins: { 111: { name: 'Admin', linkedAt: 1, linkedBy: 'SUPER_ADMIN_UID' } },
    link_codes: { KOD: { by: 'SUPER_ADMIN_UID', expiresAt: 9999999999999 } },
    videos: { v1: { title: 'Qollanma', fileId: 'F', fileUniqueId: 'U', method: 'video' } },
    releases: { r1: { version: '1.1.0', build: 2, fileId: 'A', fileUniqueId: 'UA' } },
  },
  employee_secrets: { t1: { e1: { pinHash: 'YANGI_JOYDAGI_HASH' } } },
  tenant_archive: { t3: { archivedAt: 1, purgeAfter: 2, reason: 'x' } },
  admin_audit: { a1: { at: 1, action: 'tenant.update', tenantId: 't1', actor: { uid: 'admin', email: 'a@b.c' } } },
  admin_roles: { r1: { name: 'Operator', permissions: ['tenants.read'], createdAt: 1, createdBy: 'admin' } },
  admin_members: { panel1: { email: 'op@cscrm.uz', roleId: 'r1', addedAt: 1, addedBy: 'admin' } },
};

// --- Kim nomidan ---
const owner = (env, t = 't1', uid = 'owner1') =>
  env.authenticatedContext(uid, { tenantId: t, role: 'owner' }).database();
const staff = (env, e, t = 't1') =>
  env
    .authenticatedContext(`staff_${t}_${e}`, { tenantId: t, role: 'staff', employeeId: e })
    .database();
const anon = (env) => env.unauthenticatedContext().database();

const read = (db, path) => db.ref(path).once('value');

/** Tranzaksiya: birinchi chaqiruv mahalliy `null` bilan keladi — ilova kabi. */
const increment = (db, path) =>
  db.ref(path).transaction((cur) => {
    if (cur === null) return 1;
    if (typeof cur === 'string') return (Number.parseInt(cur, 10) || 0) + 1;
    return cur + 1;
  }).then((r) => {
    if (!r.committed) throw new Error('tranzaksiya bajarilmadi');
    return r;
  });

/**
 * [nom, bajariladigan amal, kutilma] — kutilma: 'ok' | 'rad'.
 */
const CASES = [
  // ================= QONUNIY: ilova qiladigan ishlar =================
  ['ilova: xodim faol buyurtmalarni so\'raydi (indeksli so\'rov)',
    (e) => staff(e, 'e1').ref('tenants/t1/orders').orderByChild('active').equalTo(true).once('value'), 'ok'],
  ['ilova: xodim yangi buyurtma yaratadi (buyurtma + tarix, bitta yozuvda)',
    (e) => staff(e, 'e1').ref('tenants/t1').update({
      'orders/3': { id: 3, status: 'qabul', active: true, createdAt: TS, createdBy: 'e1' },
      'order_history/hNew': { orderId: 3, type: 'created', at: TS, byEmployeeId: 'e1' },
    }), 'ok'],
  ['ilova: holatni o\'zgartirish (maydonlar + tarix, bitta yozuvda)',
    (e) => staff(e, 'e1').ref('tenants/t1').update({
      'orders/1/status': 'yuvishda',
      'orders/1/washStartedAt': TS,
      'order_history/hNew2': { orderId: 1, type: 'status_changed', at: TS },
    }), 'ok'],
  ['ilova: buyurtma raqami hisoblagichi (tranzaksiya)',
    (e) => increment(staff(e, 'e1'), 'tenants/t1/counters/orderId'), 'ok'],
  ['ilova: buyurtma tranzaksiyasi (o\'lchash, narx)',
    (e) => staff(e, 'e1').ref('tenants/t1/orders/1').transaction((cur) =>
      cur === null ? cur : { ...cur, totalPrice: 7000 }), 'ok'],
  ['ilova: tarixga alohida yozuv (yangi kalit)',
    (e) => staff(e, 'e1').ref('tenants/t1/order_history/hNew3').set({ orderId: 1, type: 'item_updated', at: TS }), 'ok'],
  ['ilova: buyurtmaga izoh',
    (e) => staff(e, 'e1').ref('tenants/t1/orders/1/comments').push({ text: 'salom', at: TS }), 'ok'],
  ['ilova: xizmatga izoh',
    (e) => staff(e, 'e1').ref('tenants/t1/orders/1/items/i1/comments').push({ text: 'dog\'', at: TS }), 'ok'],
  ['ilova: bitta buyurtmani o\'chirish',
    (e) => staff(e, 'e1').ref('tenants/t1/orders/2').remove(), 'ok'],
  ['ilova: chiqim qo\'shish',
    (e) => staff(e, 'e1').ref('tenants/t1/expenses').push({ amount: 100, spentAt: TS }), 'ok'],
  ['ilova: chiqimni tahrirlash',
    (e) => staff(e, 'e1').ref('tenants/t1/expenses/x1').update({ amount: 200 }), 'ok'],
  ['ilova: chiqimni o\'chirish',
    (e) => staff(e, 'e1').ref('tenants/t1/expenses/x1').remove(), 'ok'],
  ['ilova: ega xizmat turi qo\'shadi',
    (e) => owner(e).ref('tenants/t1/products').push({ name: 'Parda', price: 5000 }), 'ok'],
  ['ilova: ega xizmat turini tahrirlaydi va o\'chiradi',
    (e) => owner(e).ref('tenants/t1/products/p1').update({ price: 12000 })
      .then(() => owner(e).ref('tenants/t1/products/p1').remove()), 'ok'],

  // --- 2026-11: ilova qonuniyatlari, bo'lib topshirish, mijozni topish ---
  ['ilova: xodim "Ilova qonuniyatlari"ni o\'qiydi',
    (e) => read(staff(e, 'e1'), 'tenants/t1/settings/policies'), 'ok'],
  ['ilova: ega qonuniyatlarni saqlaydi',
    (e) => owner(e).ref('tenants/t1/settings/policies').set(POLICIES), 'ok'],
  ['ilova: mijozni telefon bo\'yicha topish (indeksli, bitta yozuv)',
    (e) => staff(e, 'e1').ref('tenants/t1/orders').orderByChild('customerPhone')
      .equalTo('998901234567').limitToLast(1).once('value'), 'ok'],
  ['ilova: "Yuvish" tugmasi — xizmat holati va vaqt (tranzaksiya)',
    (e) => staff(e, 'e1').ref('tenants/t1/orders/1').transaction((cur) =>
      cur === null ? cur : { ...cur, items: { i1: { price: 1000, status: 'yuvilmoqda', washStartedAt: Date.now() } } }), 'ok'],
  ['ilova: bo\'lib topshirish — handedAt va oldindan to\'lov (tranzaksiya)',
    (e) => staff(e, 'e1').ref('tenants/t1/orders/1').transaction((cur) =>
      cur === null ? cur : {
        ...cur,
        prepaidAmount: 1000,
        items: { i1: { price: 1000, status: 'tayyor', handedAt: Date.now(), handedBy: 'e1' } },
      }), 'ok'],
  ['hujum: xodim qonuniyatlarni o\'zgartira olmaydi',
    (e) => staff(e, 'e1').ref('tenants/t1/settings/policies').set(POLICIES), 'rad'],
  ['hujum: qonuniyatga chegaradan tashqari qiymat',
    (e) => owner(e).ref('tenants/t1/settings/policies').set({ ...POLICIES, warehouseDays: 1000 }), 'rad'],
  ['hujum: qonuniyatga noma\'lum kalit',
    (e) => owner(e).ref('tenants/t1/settings/policies').set({ ...POLICIES, admin: true }), 'rad'],
  ['hujum: sozlamalar ichida boshqa tugun',
    (e) => owner(e).ref('tenants/t1/settings/boshqa').set({ x: 1 }), 'rad'],
  ['hujum: boshqa biznes sozlamalarini o\'qish',
    (e) => read(owner(e, 't2', 'owner2'), 'tenants/t1/settings'), 'rad'],
  ['hujum: to\'xtatilgan biznes egasi qonuniyat yoza olmaydi',
    (e) => owner(e, 't3', 'owner3').ref('tenants/t3/settings/policies').set(POLICIES), 'rad'],
  ['ilova: ega xodimni bloklaydi',
    (e) => owner(e).ref('tenants/t1/employees/e1').update({ active: false }), 'ok'],
  ['ilova: ega xodim vakolatini o\'zgartiradi',
    (e) => owner(e).ref('tenants/t1/employees/e1').update({ 'sections/yuvish': true }), 'ok'],
  ['ilova: xodim xodimlar ro\'yxatini o\'qiydi',
    (e) => read(staff(e, 'e1'), 'tenants/t1/employees'), 'ok'],
  ['ilova: xodim litsenziya, profil, to\'lovlar, so\'rovlarni o\'qiydi',
    (e) => Promise.all(['license', 'profile', 'payments', 'payment_requests', 'members', 'counters', 'products']
      .map((n) => read(staff(e, 'e1'), `tenants/t1/${n}`))), 'ok'],
  ['ilova: ega biznes nomini o\'qiydi',
    (e) => read(owner(e), 'tenants/t1/profile/name'), 'ok'],
  ['ilova: eski yozuvli xodim (active maydoni yo\'q) ishlaydi',
    (e) => read(staff(e, 'e3'), 'tenants/t1/orders')
      .then(() => staff(e, 'e3').ref('tenants/t1/orders/1/status').set('yuvishda')), 'ok'],
  ['ilova: BLOKLANGAN xodim o\'z yozuvini o\'qiy oladi (toza chiqarish uchun)',
    (e) => read(staff(e, 'e2'), 'tenants/t1/employees/e2'), 'ok'],
  ['ilova: O\'CHIRILGAN xodim o\'z (yo\'q) yozuvini o\'qiy oladi — null ko\'radi',
    (e) => read(staff(e, 'gone'), 'tenants/t1/employees/gone'), 'ok'],
  ['ilova: eski matnli hisoblagichni tranzaksiya tuzatadi',
    async (e) => {
      await e.withSecurityRulesDisabled((c) => c.database().ref('tenants/t1/counters/orderId').set('7'));
      const r = await increment(staff(e, 'e1'), 'tenants/t1/counters/orderId');
      if (r.snapshot.val() !== 8) throw new Error(`kutilgan 8, keldi ${r.snapshot.val()}`);
    }, 'ok'],
  ['ilova: to\'xtatilgan biznes ma\'lumotini O\'QIY oladi',
    (e) => read(staff(e, 'e1', 't3'), 'tenants/t3/orders'), 'ok'],

  // --- 2026-11-20: MAOSH ---
  ['ilova: xodim ishbayi narxlarini o\'qiydi',
    (e) => read(staff(e, 'e1'), 'tenants/t1/payroll_rates'), 'ok'],
  ['ilova: ega narxlarni saqlaydi',
    (e) => owner(e).ref('tenants/t1/payroll_rates').set({
      products: { p1: { wash: 2000, pack: 700 }, p2: { washSmall: 5000, washLarge: 9000, packSmall: 1000, packLarge: 2000 } },
      courierPct: 5, dispatcherMode: 'fixed', dispatcherValue: 3000, updatedAt: TS,
    }), 'ok'],
  ['ilova: xodim ish hisobini yozadi (increment, bir necha xodim, bitta yozuvda)',
    (e) => staff(e, 'e1').ref('tenants/t1').update({
      'work_days/20261121/e1/washN': { '.sv': { increment: 1 } },
      'work_days/20261121/e1/wash/m2': { '.sv': { increment: 6.5 } },
      'work_days/20261121/e1/washPay': { '.sv': { increment: 9750 } },
      'work_days/20261121/e1/name': 'Ali',
      'work_days/20261121/e3/rewashN': { '.sv': { increment: 1 } },
      'work_days/20261121/e3/rewashPay': { '.sv': { increment: 9000 } },
    }), 'ok'],
  ['ilova: o\'chirilgan buyurtma ulushini qaytarish (manfiy increment)',
    (e) => staff(e, 'e1').ref('tenants/t1').update({
      'work_days/20261120/e1/createN': { '.sv': { increment: -1 } },
      'work_days/20261120/e1/createPay': { '.sv': { increment: -3000 } },
    }), 'ok'],
  ['ilova: ega oy ish hisobini o\'qiydi (kalit oralig\'i)',
    (e) => owner(e).ref('tenants/t1/work_days').orderByKey().startAt('20261101').endAt('20261130').once('value'), 'ok'],
  ['ilova: ega xodim maoshini sozlaydi',
    (e) => owner(e).ref('tenants/t1/payroll_staff/e1').set({
      type: 'mixed', monthly: 3000000, pieces: { wash: true, pack: false, courier: true, dispatch: false }, updatedAt: TS,
    }), 'ok'],
  ['ilova: ega avans yozadi va oy to\'lovlarini so\'raydi',
    (e) => owner(e).ref('tenants/t1/payroll_payments').push({
      employeeId: 'e1', amount: 200000, kind: 'advance', month: '2026-11', at: TS, note: 'Avans', byName: 'Boshqaruvchi',
    }).then(() => owner(e).ref('tenants/t1/payroll_payments').orderByChild('month').equalTo('2026-11').once('value')), 'ok'],
  ['ilova: ega to\'lovni o\'chiradi',
    (e) => owner(e).ref('tenants/t1/payroll_payments/pp1').remove(), 'ok'],
  ['ilova: qayta yuvishga qaytargan xodim yuvgan xodimga ogohlantirish yozadi',
    (e) => staff(e, 'e3').ref('tenants/t1/warnings/e1').push({
      at: TS, orderId: 1, itemKey: '1', productName: 'Gilam', reason: "Dog' qolgan", byId: 'e3', byName: 'Eski', deduction: 9000,
    }), 'ok'],
  ['ilova: xodim o\'z ogohlantirishlarini o\'qiydi (oxirgilari)',
    (e) => staff(e, 'e1').ref('tenants/t1/warnings/e1').orderByChild('at').limitToLast(30).once('value'), 'ok'],
  ['ilova: xodim ogohlantirishni "tanishdim" deb belgilaydi',
    (e) => staff(e, 'e1').ref('tenants/t1/warnings/e1/w1/seenAt').set(TS), 'ok'],
  ['ilova: ega ogohlantirishlarni o\'qiydi va o\'chiradi',
    (e) => read(owner(e), 'tenants/t1/warnings')
      .then(() => owner(e).ref('tenants/t1/warnings/e1/w1').remove()), 'ok'],
  ['ilova: xizmat va buyurtmadagi maosh kvitansiyalari (tranzaksiya)',
    (e) => staff(e, 'e1').ref('tenants/t1/orders/1').transaction((cur) =>
      cur === null ? cur : {
        ...cur,
        createCredit: { by: 'e1', day: '20261120', pay: 0, mode: 'percent' },
        items: { i1: { price: 1000, status: 'qadoqlashda', washCredit: { by: 'e1', name: 'Ali', day: '20261120', pay: 9000, unit: 'm2', qty: 6 } } },
      }), 'ok'],
  ['hujum: xodim ishbayi narxini o\'zgartiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/payroll_rates/products/p1/wash').set(999999), 'rad'],
  ['hujum: dastavchik ulushi 50% dan oshadi',
    (e) => owner(e).ref('tenants/t1/payroll_rates').set({ courierPct: 500 }), 'rad'],
  ['hujum: narxlarga noma\'lum kalit',
    (e) => owner(e).ref('tenants/t1/payroll_rates').set({ courierPct: 5, bonus: 1 }), 'rad'],
  ['hujum: xodim boshqalarning oyligini o\'qiydi',
    (e) => read(staff(e, 'e1'), 'tenants/t1/payroll_staff'), 'rad'],
  ['hujum: xodim o\'z oyligini o\'zgartiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/payroll_staff/e1/monthly').set(99000000), 'rad'],
  ['hujum: xodim to\'lovlar ro\'yxatini o\'qiydi',
    (e) => read(staff(e, 'e1'), 'tenants/t1/payroll_payments'), 'rad'],
  ['hujum: xodim o\'ziga to\'lov yozib qo\'yadi',
    (e) => staff(e, 'e1').ref('tenants/t1/payroll_payments').push({ employeeId: 'e1', amount: 1, kind: 'advance', month: '2026-11', at: 1 }), 'rad'],
  ['hujum: manfiy to\'lov',
    (e) => owner(e).ref('tenants/t1/payroll_payments').push({ employeeId: 'e1', amount: -5, kind: 'advance', month: '2026-11', at: 1 }), 'rad'],
  ['hujum: to\'lov oyi noto\'g\'ri ko\'rinishda',
    (e) => owner(e).ref('tenants/t1/payroll_payments').push({ employeeId: 'e1', amount: 5, kind: 'advance', month: 'noyabr', at: 1 }), 'rad'],
  ['hujum: xodim boshqalarning ish hisobini o\'qiydi',
    (e) => read(staff(e, 'e1'), 'tenants/t1/work_days'), 'rad'],
  ['hujum: ish hisobiga noma\'lum maydon',
    (e) => staff(e, 'e1').ref('tenants/t1/work_days/20261121/e1/bonus').set(1000000), 'rad'],
  ['hujum: ish hisobiga matn',
    (e) => staff(e, 'e1').ref('tenants/t1/work_days/20261121/e1/washPay').set('ko\'p'), 'rad'],
  ['hujum: ish hisobida noto\'g\'ri kun kaliti',
    (e) => staff(e, 'e1').ref('tenants/t1/work_days/bugun/e1/washN').set(1), 'rad'],
  ['hujum: ish hisobida noma\'lum o\'lchov birligi',
    (e) => staff(e, 'e1').ref('tenants/t1/work_days/20261121/e1/wash/tonna').set(1), 'rad'],
  ['hujum: BLOKLANGAN xodim ish hisobiga yozadi',
    (e) => staff(e, 'e2').ref('tenants/t1/work_days/20261121/e2/washN').set(5), 'rad'],
  ['hujum: to\'xtatilgan biznes xodimi ish hisobiga yozadi',
    (e) => staff(e, 'e1', 't3').ref('tenants/t3/work_days/20261121/e1/washN').set(5), 'rad'],
  ['hujum: boshqa biznes egasi ish hisobini o\'qiydi',
    (e) => read(owner(e, 't2', 'owner2'), 'tenants/t1/work_days'), 'rad'],
  ['hujum: xodim boshqa xodimning ogohlantirishlarini o\'qiydi',
    (e) => read(staff(e, 'e3'), 'tenants/t1/warnings/e1'), 'rad'],
  ['hujum: xodim ogohlantirish matnini o\'zgartiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/warnings/e1/w1/reason').set('yo\'q'), 'rad'],
  ['hujum: xodim o\'z ogohlantirishini o\'chiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/warnings/e1/w1').remove(), 'rad'],
  ['hujum: boshqa xodimning ogohlantirishini "tanishdim" qiladi',
    (e) => staff(e, 'e3').ref('tenants/t1/warnings/e1/w1/seenAt').set(TS), 'rad'],
  ['hujum: bo\'sh ogohlantirish (majburiy maydonlarsiz)',
    (e) => staff(e, 'e3').ref('tenants/t1/warnings/e1').push({ reason: 'x' }), 'rad'],

  // ================= HUJUMLAR =================
  ['X1: ega profilidagi ownerUid ni o\'zgartiradi',
    (e) => owner(e).ref('tenants/t1/profile/ownerUid').set('SUPER_ADMIN_UID'), 'rad'],
  ['X1: ega profilni butunlay qayta yozadi',
    (e) => owner(e).ref('tenants/t1/profile').set({ name: 'x', ownerUid: 'SUPER_ADMIN_UID', createdAt: 1 }), 'rad'],
  ['X1: ega ownerUid ni o\'chiradi',
    (e) => owner(e).ref('tenants/t1/profile/ownerUid').remove(), 'rad'],
  ['X1: xodim xabarlardan admin UID\'ini o\'qiydi',
    (e) => read(staff(e, 'e1'), 'broadcasts'), 'rad'],
  ['TG: ega bot bog\'lash kodlarini o\'qiydi (bot boshqaruvchisi bo\'lish uchun)',
    (e) => read(owner(e), 'telegram/link_codes'), 'rad'],
  ['TG: xodim o\'zini bot boshqaruvchisi qilib yozadi',
    (e) => staff(e, 'e1').ref('telegram/admins/222').set({ name: 'x', linkedAt: 1, linkedBy: 'x' }), 'rad'],
  ['TG: ega videolar va APK file_id larini o\'qiydi',
    (e) => read(owner(e), 'telegram'), 'rad'],
  ['TG: ega yangi versiya yozadi',
    (e) => owner(e).ref('telegram/releases/r9').set({ version: '9.9.9', build: 9, fileId: 'X', publishedAt: 1 }), 'rad'],
  ['X3: xodim BARCHA buyurtmalarni o\'chiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/orders').remove(), 'rad'],
  ['X3: xodim buyurtmalar ro\'yxatini bo\'sh obyekt bilan almashtiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/orders').set({ 1: { id: 1 } }), 'rad'],
  ['X3: xodim BUTUN tarixni o\'chiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/order_history').remove(), 'rad'],
  ['X3: xodim tarixdagi yozuvni o\'chiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/order_history/h1').remove(), 'rad'],
  ['X3: xodim tarixdagi yozuvni soxtalashtiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/order_history/h1/byEmployeeId').set('boshqasi'), 'rad'],
  ['X3: ega ham tarixni o\'chira olmaydi',
    (e) => owner(e).ref('tenants/t1/order_history/h1').remove(), 'rad'],
  ['X3: xodim BARCHA chiqimlarni o\'chiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/expenses').remove(), 'rad'],
  ['X3: hisoblagichni orqaga surish (mavjud buyurtma ustidan yozish uchun)',
    (e) => staff(e, 'e1').ref('tenants/t1/counters/orderId').set(1), 'rad'],
  ['X3: hisoblagichni o\'chirish',
    (e) => staff(e, 'e1').ref('tenants/t1/counters/orderId').remove(), 'rad'],
  ['X3: hisoblagichga matn yozish',
    (e) => staff(e, 'e1').ref('tenants/t1/counters/orderId').set('abc'), 'rad'],
  ['X3: butun hisoblagichlar tugunini o\'chirish',
    (e) => staff(e, 'e1').ref('tenants/t1/counters').remove(), 'rad'],
  ['X4: BLOKLANGAN xodim buyurtmalarni o\'qiydi',
    (e) => read(staff(e, 'e2'), 'tenants/t1/orders'), 'rad'],
  ['X4: BLOKLANGAN xodim buyurtmani o\'zgartiradi',
    (e) => staff(e, 'e2').ref('tenants/t1/orders/1/status').set('yetgazildi'), 'rad'],
  ['X4: O\'CHIRILGAN xodim mijozlar ma\'lumotini o\'qiydi',
    (e) => read(staff(e, 'gone'), 'tenants/t1/orders'), 'rad'],
  ['X6: to\'xtatilgan biznes xodimi buyurtma yozadi',
    (e) => staff(e, 'e1', 't3').ref('tenants/t3/orders/1/status').set('yuvishda'), 'rad'],
  ['X6: to\'xtatilgan biznes egasi xizmat qo\'shadi',
    (e) => owner(e, 't3', 'owner3').ref('tenants/t3/products').push({ name: 'x' }), 'rad'],
  ['X11 (qoldiq): xodim yozuvidagi ESKI hash o\'qiladi — .read:false ishlamaydi, yechim ko\'chirish',
    (e) => read(staff(e, 'e3'), 'tenants/t1/employees/e1/pinHash'), 'ok'],
  ['X11: yopiq tugundagi hashni xodim o\'qiy olmaydi',
    (e) => read(staff(e, 'e1'), 'employee_secrets/t1/e1'), 'rad'],
  ['X11: yopiq tugundagi hashni ega ham o\'qiy olmaydi',
    (e) => read(owner(e), 'employee_secrets/t1'), 'rad'],

  // --- 2026-12: KASSA, MAOSH QO'SHIMCHALARI, OGOHLANTIRISH ---
  ['ilova: buyurtmalar olib kelingan sana bo\'yicha (pickedUpAt indeksi)',
    (e) => owner(e).ref('tenants/t1/orders').orderByChild('pickedUpAt').startAt(1).endAt(9e12).once('value'), 'ok'],
  ['ilova: dispetcher dastavchik biriktiradi (buyurtma maydoni)',
    (e) => staff(e, 'e1').ref('tenants/t1/orders/1').update({ courierId: 'e3', courierName: 'Eski', courierAt: TS }), 'ok'],
  ['ilova: ish hisobi — kun + oy + xizmatlar bo\'yicha + olib kelish (bitta yozuvda)',
    (e) => staff(e, 'e1').ref('tenants/t1').update({
      'work_days/20261209/e1/washN': { '.sv': { increment: 1 } },
      'work_days/20261209/e1/wp/p1/m2/n': { '.sv': { increment: 1 } },
      'work_days/20261209/e1/wp/p1/m2/q': { '.sv': { increment: 6.5 } },
      'work_days/20261209/e1/wp/p1/m2/s': { '.sv': { increment: 65000 } },
      'work_days/20261209/e1/wp/p1/m2/p': { '.sv': { increment: 9750 } },
      'work_days/20261209/e1/rp/p1/none/n': { '.sv': { increment: 1 } },
      'work_days/20261209/e3/pickupN': { '.sv': { increment: 1 } },
      'work_days/20261209/e3/pickupPay': { '.sv': { increment: 5000 } },
      'work_months/202612/e1/washN': { '.sv': { increment: 1 } },
      'work_months/202612/e1/wp/p1/m2/q': { '.sv': { increment: 6.5 } },
      'work_months/202612/e3/pickupSum': { '.sv': { increment: 100000 } },
      'work_months/202612/e1/name': 'Ali',
    }), 'ok'],
  ['ilova: xodim o\'z kunlik va oylik ishini o\'qiydi (Faoliyatim)',
    (e) => read(staff(e, 'e1'), 'tenants/t1/work_days/20261120/e1')
      .then(() => read(staff(e, 'e1'), 'tenants/t1/work_months/202612/e1')), 'ok'],
  ['ilova: xodim o\'z maosh turini va oylik xulosasini o\'qiydi',
    (e) => read(staff(e, 'e1'), 'tenants/t1/payroll_staff/e1')
      .then(() => read(staff(e, 'e1'), 'tenants/t1/payroll_self/e1/2026-12')), 'ok'],
  ['ilova: ega oylik ishni bitta o\'qish bilan oladi',
    (e) => read(owner(e), 'tenants/t1/work_months/202612'), 'ok'],
  ['ilova: ega narxlarga qadoqlanmaydigan xizmat va olib kelish foizini yozadi',
    (e) => owner(e).ref('tenants/t1/payroll_rates').set({
      products: { p1: { wash: 2000, noPack: true } }, courierPct: 5, pickupPct: 3,
      dispatcherMode: 'fixed', dispatcherValue: 3000, updatedAt: TS,
    }), 'ok'],
  ['ilova: dastavchik to\'lov oldi — o\'z qo\'lidagi pul + jurnal (bitta yozuvda)',
    (e) => staff(e, 'e1').ref('tenants/t1').update({
      'cash_balance/hand/e1/naqd': { '.sv': { increment: 150000 } },
      'cash_balance/hand/e1/name': 'Ali',
      'cash_moves/m2': { at: TS, kind: 'collect', amount: 150000, method: 'naqd', employeeId: 'e1', employeeName: 'Ali', byId: 'e1', byName: 'Ali', orderId: 1 },
    }), 'ok'],
  ['ilova: dastavchik o\'z qo\'lidagi puldan chiqim qiladi',
    (e) => staff(e, 'e1').ref('tenants/t1').update({
      'expenses/x9': { title: 'Benzin', amount: 30000, spentAt: 1, categoryId: 'yoqilgi', categoryName: "Yoqilg'i", source: 'hand', method: 'naqd', employeeId: 'e1' },
      'cash_balance/hand/e1/naqd': { '.sv': { increment: -30000 } },
      'cash_moves/m3': { at: TS, kind: 'expense', source: 'hand', amount: 30000, method: 'naqd', employeeId: 'e1', byId: 'e1', byName: 'Ali', expenseId: 'x9', category: "Yoqilg'i" },
    }), 'ok'],
  // ================= 2026-12-10: Ishxonam qoidalari va vakolatlar =================
  ['ilova: ega yangi qoidalarni saqlaydi (oldindan to\'lov, chegara, ishbayi, jarima)',
    (e) => owner(e).ref('tenants/t1/settings/policies').set({
      ...POLICIES, prepaymentEnabled: true, handLimitEnabled: true, handLimit: 1000000,
      showPiecePay: false, rewashFineEnabled: true, rewashFine: 20000,
    }), 'ok'],
  ['hujum: chegara summasi manfiy',
    (e) => owner(e).ref('tenants/t1/settings/policies').set({ ...POLICIES, handLimit: -5 }), 'rad'],
  ['hujum: jarima summasi matn',
    (e) => owner(e).ref('tenants/t1/settings/policies').set({ ...POLICIES, rewashFine: '20000' }), 'rad'],
  ['hujum: xodim jarimani o\'chirib qo\'yadi',
    (e) => staff(e, 'e1').ref('tenants/t1/settings/policies/rewashFineEnabled').set(false), 'rad'],
  ['ilova: qayta yuvish jarimasi yuvgan xodimga yoziladi (kun + oy, bitta yozuvda)',
    (e) => staff(e, 'e3').ref('tenants/t1').update({
      'work_days/20261210/e1/rewashN': { '.sv': { increment: 1 } },
      'work_days/20261210/e1/rewashPay': { '.sv': { increment: 1500 } },
      'work_days/20261210/e1/rewashFine': { '.sv': { increment: 20000 } },
      'work_days/20261210/e1/name': 'Ali',
      'work_months/202612/e1/rewashFine': { '.sv': { increment: 20000 } },
    }), 'ok'],
  ['ilova: ogohlantirishda ushlanma va jarima',
    (e) => staff(e, 'e3').ref('tenants/t1/warnings/e1/w9').set({
      at: TS, orderId: 1, itemKey: 'i1', productName: 'Gilam', reason: "Dog'", byId: 'e3', byName: 'Eski',
      deduction: 1500, fine: 20000,
    }), 'ok'],
  ['hujum: ogohlantirishda manfiy jarima',
    (e) => staff(e, 'e3').ref('tenants/t1/warnings/e1/w9').set({
      at: TS, orderId: 1, byId: 'e3', byName: 'Eski', fine: -1,
    }), 'rad'],
  ['ilova: olib kelishda oldindan to\'lov — qabul qilish bilan birga',
    (e) => staff(e, 'e1').ref('tenants/t1').update({
      'orders/1/status': 'yuvishda',
      'orders/1/prepaidAmount': { '.sv': { increment: 50000 } },
      'order_history/hP': { orderId: 1, type: 'prepayment', at: TS, amount: 50000, method: 'Naqd pul', byEmployeeId: 'e1', byName: 'Ali' },
    }), 'ok'],
  ['ilova: kassir kassani va jurnalni o\'qiydi',
    (e) => read(staff(e, 'e4'), 'tenants/t1/cash_balance')
      .then(() => staff(e, 'e4').ref('tenants/t1/cash_moves').orderByChild('at').startAt(0).endAt(9e12).once('value')), 'ok'],
  ['ilova: kassir dastavchikdan pulni kassaga qabul qiladi (bitta yozuvda)',
    (e) => staff(e, 'e4').ref('tenants/t1').update({
      'cash_balance/hand/e1/naqd': { '.sv': { increment: -50000 } },
      'cash_balance/hand/e1/name': 'Ali',
      'cash_balance/kassa/naqd': { '.sv': { increment: 50000 } },
      'cash_moves/m7': { at: TS, kind: 'accept', amount: 50000, method: 'naqd', employeeId: 'e1', employeeName: 'Ali', byId: 'e4', byName: 'Kassir' },
    }), 'ok'],
  ['ilova: kassir o\'z qo\'lidagi pulni ham kassaga topshiradi',
    (e) => staff(e, 'e4').ref('tenants/t1').update({
      'cash_balance/hand/e4/naqd': { '.sv': { increment: -10 } },
      'cash_balance/kassa/naqd': { '.sv': { increment: 10 } },
      'cash_moves/m8': { at: TS, kind: 'accept', amount: 10, method: 'naqd', employeeId: 'e4', byId: 'e4', byName: 'Kassir' },
    }), 'ok'],
  ['hujum: kassir kassaga qo\'lda kirim yozadi (faqat ega)',
    (e) => staff(e, 'e4').ref('tenants/t1').update({
      'cash_balance/kassa/naqd': { '.sv': { increment: 5 } },
      'cash_moves/m9': { at: TS, kind: 'income', source: 'kassa', amount: 5, method: 'naqd', byId: 'e4', byName: 'Kassir' },
    }), 'rad'],
  ['hujum: kassir kassadan pul oladi (withdraw)',
    (e) => staff(e, 'e4').ref('tenants/t1/cash_moves/m9').set({ at: TS, kind: 'withdraw', source: 'kassa', amount: 5, method: 'naqd', byId: 'e4', byName: 'Kassir' }), 'rad'],
  ['hujum: kassir boshqa nomidan qabul qiladi (byId soxta)',
    (e) => staff(e, 'e4').ref('tenants/t1/cash_moves/m9').set({ at: TS, kind: 'accept', amount: 5, method: 'naqd', employeeId: 'e1', byId: 'owner1', byName: 'Boshqaruvchi' }), 'rad'],
  ['hujum: kassir kassadagi pulni kamaytiradi',
    (e) => staff(e, 'e4').ref('tenants/t1/cash_balance/kassa/naqd').set({ '.sv': { increment: -50000 } }), 'rad'],
  ['hujum: kassir kassani o\'chiradi',
    (e) => staff(e, 'e4').ref('tenants/t1/cash_balance/kassa').remove(), 'rad'],
  ['hujum: kassir kassa summasini o\'chiradi (barg)',
    (e) => staff(e, 'e4').ref('tenants/t1/cash_balance/kassa/naqd').remove(), 'rad'],
  ['hujum: kassir xodim qo\'lidagi pulni oshiradi',
    (e) => staff(e, 'e4').ref('tenants/t1/cash_balance/hand/e1/naqd').set(9999999), 'rad'],
  ['hujum: kassir xodim qo\'lidagi yozuvni o\'chiradi',
    (e) => staff(e, 'e4').ref('tenants/t1/cash_balance/hand/e1').remove(), 'rad'],
  ['hujum: kassir yangi xodim qo\'liga pul yozadi',
    (e) => staff(e, 'e4').ref('tenants/t1/cash_balance/hand/e2/naqd').set(5000), 'rad'],
  ['hujum: bloklangan kassir kassani o\'qiydi',
    (e) => read(staff(e, 'e5'), 'tenants/t1/cash_balance'), 'rad'],
  ['hujum: vakolatsiz xodim kassa jurnalini o\'qiydi',
    (e) => staff(e, 'e3').ref('tenants/t1/cash_moves').orderByChild('at').startAt(0).once('value'), 'rad'],
  ['hujum: vakolatsiz xodim qo\'ldagi puldan chiqim yozadi (o\'z pulidan chiqim vakolati yo\'q)',
    (e) => staff(e, 'e3').ref('tenants/t1').update({
      'expenses/x10': { title: 'Benzin', amount: 5000, spentAt: 1, source: 'hand', method: 'naqd', employeeId: 'e3' },
      'cash_balance/hand/e3/naqd': { '.sv': { increment: -5000 } },
      'cash_moves/m10': { at: TS, kind: 'expense', source: 'hand', amount: 5000, method: 'naqd', employeeId: 'e3', byId: 'e3', byName: 'Eski', expenseId: 'x10' },
    }), 'rad'],
  ['ilova: vakolatsiz xodim shaxsiy pulidan chiqim yozadi (kassaga tegmaydi)',
    (e) => staff(e, 'e3').ref('tenants/t1/expenses/x11').set({ title: 'Benzin', amount: 5000, spentAt: 1, source: 'personal', method: 'naqd', employeeId: 'e3' }), 'ok'],
  ['ilova: xodim o\'z qo\'lidagi pulni o\'qiydi',
    (e) => read(staff(e, 'e1'), 'tenants/t1/cash_balance/hand/e1'), 'ok'],
  ['ilova: ega dastavchikdan pulni kassaga qabul qiladi (bitta yozuvda)',
    (e) => owner(e).ref('tenants/t1').update({
      'cash_balance/hand/e1/naqd': { '.sv': { increment: -50000 } },
      'cash_balance/hand/e1/karta': { '.sv': { increment: -20000 } },
      'cash_balance/kassa/naqd': { '.sv': { increment: 50000 } },
      'cash_balance/kassa/karta': { '.sv': { increment: 20000 } },
      'cash_moves/m4': { at: TS, kind: 'accept', amount: 50000, method: 'naqd', employeeId: 'e1', employeeName: 'Ali', byId: 'owner1', byName: 'Boshqaruvchi' },
      'cash_moves/m5': { at: TS, kind: 'accept', amount: 20000, method: 'karta', employeeId: 'e1', employeeName: 'Ali', byId: 'owner1', byName: 'Boshqaruvchi' },
    }), 'ok'],
  ['ilova: ega kassani va jurnalni (sana bo\'yicha) o\'qiydi',
    (e) => read(owner(e), 'tenants/t1/cash_balance')
      .then(() => owner(e).ref('tenants/t1/cash_moves').orderByChild('at').startAt(0).endAt(9e12).once('value')), 'ok'],
  ['ilova: ega avans beradi — to\'lov + kassadan chiqim + xodim xulosasi (bitta yozuvda)',
    (e) => owner(e).ref('tenants/t1').update({
      'payroll_payments/pp9': { employeeId: 'e1', amount: 100000, kind: 'advance', month: '2026-12', at: TS, method: 'naqd', byName: 'Boshqaruvchi' },
      'cash_balance/kassa/naqd': { '.sv': { increment: -100000 } },
      'cash_moves/m6': { at: TS, kind: 'salary', amount: 100000, method: 'naqd', employeeId: 'e1', employeeName: 'Ali', byId: 'owner1', byName: 'Boshqaruvchi', paymentId: 'pp9' },
      'payroll_self/e1/2026-12/advance': { '.sv': { increment: 100000 } },
    }), 'ok'],
  ['ilova: ega bonus, mukofot, jarima yozadi',
    (e) => owner(e).ref('tenants/t1').update({
      'payroll_adjustments/ad2': { employeeId: 'e1', amount: 50000, kind: 'reward', month: '2026-12', at: TS, note: 'Yaxshi ish', byName: 'Boshqaruvchi' },
      'payroll_adjustments/ad3': { employeeId: 'e1', amount: 20000, kind: 'fine', month: '2026-12', at: TS },
      'payroll_self/e1/2026-12/reward': { '.sv': { increment: 50000 } },
      'payroll_self/e1/2026-12/fine': { '.sv': { increment: 20000 } },
    }), 'ok'],
  ['ilova: ega oyni yopadi',
    (e) => owner(e).ref('tenants/t1').update({
      'payroll_closed/2026-12/e1': { at: TS, accrued: 3500000, paid: 3500000, byName: 'Boshqaruvchi' },
      'payroll_self/e1/2026-12/closedAt': TS,
    }), 'ok'],
  ['ilova: ega chiqim turkumlarini saqlaydi',
    (e) => owner(e).ref('tenants/t1/settings/expense_categories').set({
      ijara: { name: 'Ijara', sort: 1 }, boshqa: { name: 'Boshqa', sort: 99 },
    }), 'ok'],
  ['ilova: dispetcher mijoz qo\'ng\'irog\'i haqida xodimni ogohlantiradi',
    (e) => staff(e, 'e3').ref('tenants/t1/alerts/e1').push({
      at: TS, type: 'call', orderId: 1, customerName: 'Mijoz', note: 'Qachon tayyor?', byId: 'e3', byName: 'Eski',
    }), 'ok'],
  ['ilova: xodim o\'z ogohlantirishlarini o\'qiydi, belgilaydi va o\'chiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/alerts/e1').orderByChild('at').limitToLast(30).once('value')
      .then(() => staff(e, 'e1').ref('tenants/t1/alerts/e1/a1/seenAt').set(TS))
      .then(() => staff(e, 'e1').ref('tenants/t1/alerts/e1/a1').remove()), 'ok'],
  ['hujum: xodim kassani o\'zgartiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/cash_balance/kassa/naqd').set(999999999), 'rad'],
  ['hujum: xodim kassani o\'qiydi',
    (e) => read(staff(e, 'e1'), 'tenants/t1/cash_balance'), 'rad'],
  ['hujum: xodim boshqa xodimning qo\'lidagi pulni o\'qiydi',
    (e) => read(staff(e, 'e1'), 'tenants/t1/cash_balance/hand/e3'), 'rad'],
  ['hujum: xodim boshqa xodimning qo\'lidagi pulni kamaytiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/cash_balance/hand/e3/naqd').set(0), 'rad'],
  ['hujum: xodim o\'zini kassaga topshirgan qilib yozadi (accept)',
    (e) => staff(e, 'e1').ref('tenants/t1/cash_moves/m9').set({ at: TS, kind: 'accept', amount: 50000, method: 'naqd', employeeId: 'e1', byId: 'e1', byName: 'Ali' }), 'rad'],
  ['hujum: xodim boshqa xodim nomidan to\'lov yozadi',
    (e) => staff(e, 'e1').ref('tenants/t1/cash_moves/m9').set({ at: TS, kind: 'collect', amount: 5, method: 'naqd', employeeId: 'e3', byId: 'e1', byName: 'Ali' }), 'rad'],
  ['hujum: xodim kassadan chiqim yozadi',
    (e) => staff(e, 'e1').ref('tenants/t1/cash_moves/m9').set({ at: TS, kind: 'expense', source: 'kassa', amount: 5, method: 'naqd', employeeId: 'e1', byId: 'e1', byName: 'Ali' }), 'rad'],
  ['hujum: kassa jurnalidagi yozuvni o\'zgartirish',
    (e) => owner(e).ref('tenants/t1/cash_moves/m1/amount').set(1), 'rad'],
  ['hujum: kassa jurnalidagi yozuvni o\'chirish',
    (e) => staff(e, 'e1').ref('tenants/t1/cash_moves/m1').remove(), 'rad'],
  ['hujum: kassa jurnalini xodim o\'qiydi',
    (e) => read(staff(e, 'e1'), 'tenants/t1/cash_moves'), 'rad'],
  ['hujum: noma\'lum to\'lov usuli',
    (e) => staff(e, 'e1').ref('tenants/t1/cash_moves/m9').set({ at: TS, kind: 'collect', amount: 5, method: 'bitcoin', employeeId: 'e1', byId: 'e1', byName: 'Ali' }), 'rad'],
  ['hujum: soxta muallif (byId boshqa odam)',
    (e) => staff(e, 'e1').ref('tenants/t1/cash_moves/m9').set({ at: TS, kind: 'collect', amount: 5, method: 'naqd', employeeId: 'e1', byId: 'owner1', byName: 'Boshqaruvchi' }), 'rad'],
  ['hujum: xodim o\'ziga bonus yozadi',
    (e) => staff(e, 'e1').ref('tenants/t1/payroll_adjustments').push({ employeeId: 'e1', amount: 1, kind: 'bonus', month: '2026-12', at: 1 }), 'rad'],
  ['hujum: xodim bonuslar ro\'yxatini o\'qiydi',
    (e) => read(staff(e, 'e1'), 'tenants/t1/payroll_adjustments'), 'rad'],
  ['hujum: xodim boshqa xodimning oylik xulosasini o\'qiydi',
    (e) => read(staff(e, 'e3'), 'tenants/t1/payroll_self/e1'), 'rad'],
  ['hujum: xodim o\'z oylik xulosasini o\'zgartiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/payroll_self/e1/2026-12/advance').set(0), 'rad'],
  ['hujum: xodim oyni yopadi',
    (e) => staff(e, 'e1').ref('tenants/t1/payroll_closed/2026-12/e1').set({ at: 1, accrued: 1, paid: 1 }), 'rad'],
  ['hujum: xodim boshqa xodimning oylik ishini o\'qiydi',
    (e) => read(staff(e, 'e3'), 'tenants/t1/work_months/202612/e1'), 'rad'],
  ['hujum: xodim barcha oylik ishni o\'qiydi',
    (e) => read(staff(e, 'e1'), 'tenants/t1/work_months/202612'), 'rad'],
  ['hujum: xizmat yig\'indisida noma\'lum birlik',
    (e) => staff(e, 'e1').ref('tenants/t1/work_days/20261209/e1/wp/p1/tonna/n').set(1), 'rad'],
  ['hujum: oylik ishda noto\'g\'ri oy kaliti',
    (e) => staff(e, 'e1').ref('tenants/t1/work_months/2026-12/e1/washN').set(1), 'rad'],
  ['hujum: xodim boshqa xodimning ogohlantirishini o\'chiradi',
    (e) => staff(e, 'e3').ref('tenants/t1/alerts/e1/a1').remove(), 'rad'],
  ['hujum: xodim boshqalarning ogohlantirishlarini o\'qiydi',
    (e) => read(staff(e, 'e3'), 'tenants/t1/alerts/e1'), 'rad'],
  ['hujum: noma\'lum ogohlantirish turi',
    (e) => staff(e, 'e3').ref('tenants/t1/alerts/e1').push({ at: TS, type: 'spam', orderId: 1, byName: 'Eski' }), 'rad'],
  ['hujum: xodim chiqim turkumlarini o\'zgartiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/settings/expense_categories/x').set({ name: 'X' }), 'rad'],

  // ================= AVVAL HAM YOPIQ BO'LGANLAR (regressiya) =================
  ['boshqa biznes egasi t1 buyurtmalarini o\'qiydi',
    (e) => read(owner(e, 't2', 'owner2'), 'tenants/t1/orders'), 'rad'],
  ['boshqa biznes egasi t1 ga buyurtma yozadi',
    (e) => owner(e, 't2', 'owner2').ref('tenants/t1/orders/9').set({ id: 9 }), 'rad'],
  ['ega amallar jurnalini o\'qiy olmaydi',
    (e) => read(owner(e), 'admin_audit'), 'rad'],
  ['ega o\'z biznesining jurnal yozuvini ham o\'qiy olmaydi',
    (e) => read(owner(e), 'admin_audit/a1'), 'rad'],
  ['ega jurnalga soxta yozuv qo\'sha olmaydi',
    (e) => owner(e).ref('admin_audit').push({ at: 1, action: 'x' }), 'rad'],
  ['arxiv ma\'lumotini hech kim o\'qiy olmaydi',
    (e) => read(owner(e, 't3', 'owner3'), 'tenant_archive/t3'), 'rad'],
  ['ega o\'z biznesini arxivdan chiqara olmaydi',
    (e) => owner(e, 't3', 'owner3').ref('tenant_archive/t3').remove(), 'rad'],
  ['ega o\'zini panel xodimi qilib yoza olmaydi',
    (e) => owner(e).ref('admin_members/owner1').set({ email: 'x@y.uz', roleId: 'r1', addedAt: 1, addedBy: 'owner1' }), 'rad'],
  ['ega rolga vakolat qo\'sha olmaydi',
    (e) => owner(e).ref('admin_roles/r1/permissions/1').set('tenants.delete'), 'rad'],
  ['panel xodimi ham rollar ro\'yxatini to\'g\'ridan-to\'g\'ri o\'qiy olmaydi',
    (e) => read(e.authenticatedContext('panel1').database(), 'admin_roles'), 'rad'],
  ['kirmagan foydalanuvchi buyurtmalarni o\'qiydi',
    (e) => read(anon(e), 'tenants/t1/orders'), 'rad'],
  ['xodim litsenziyani uzaytiradi',
    (e) => staff(e, 'e1').ref('tenants/t1/license/expiresAt').set(9e13), 'rad'],
  ['ega to\'lov yozuvini soxtalashtiradi',
    (e) => owner(e).ref('tenants/t1/payments/fake').set({ amount: 1 }), 'rad'],
  ['xodim xodim qo\'shadi (faqat ega)',
    (e) => staff(e, 'e1').ref('tenants/t1/employees/e9').set({ firstName: 'x', active: true }), 'rad'],
  ['xodim xizmat narxini o\'zgartiradi (faqat ega)',
    (e) => staff(e, 'e1').ref('tenants/t1/products/p1/price').set(1), 'rad'],
  ['noma\'lum tugunga yozish',
    (e) => owner(e).ref('tenants/t1/boshqa').set({ a: 1 }), 'rad'],

  // ================= OBUNA MUDDATI (2026-12-14) =================
  ['hujum: sinov 2 kun oldin tugagan — xodim buyurtma holatini o\'zgartira olmaydi',
    (e) => staff(e, 'e1', 't4').ref('tenants/t4/orders/1/status').set('yuvishda'), 'rad'],
  ['hujum: sinov tugagan — yangi buyurtma (hisoblagich tranzaksiyasi) yo\'q',
    (e) => increment(staff(e, 'e1', 't4'), 'tenants/t4/counters/orderId'), 'rad'],
  ['hujum: sinov tugagan — ega xizmat turi qo\'sha olmaydi',
    (e) => owner(e, 't4', 'owner4').ref('tenants/t4/products').push({ name: 'x', price: 1 }), 'rad'],
  ['muddati o\'tgan biznes ma\'lumotini o\'qiy oladi (hisobot, eksport)',
    (e) => read(staff(e, 'e1', 't4'), 'tenants/t4/orders'), 'ok'],
  ['oflayn zaxira: muddat 1 soat oldin tugagan — yozuv hali qabul qilinadi',
    (e) => staff(e, 'e1', 't5').ref('tenants/t5/orders/1/status').set('yuvishda'), 'ok'],
  ['hujum: bir umrlik — yillik to\'lov 3 kun o\'tgan',
    (e) => staff(e, 'e1', 't6').ref('tenants/t6/orders/1/status').set('yuvishda'), 'rad'],
  ['bir umrlik — yillik to\'lov sanasi hali kelmagan',
    (e) => staff(e, 'e1', 't7').ref('tenants/t7/orders/1/status').set('yuvishda'), 'ok'],
  ['litsenziya yozuvi yo\'q — to\'smaymiz',
    (e) => staff(e, 'e1', 't8').ref('tenants/t8/orders/1/status').set('yuvishda'), 'ok'],
  ['litsenziya sanasi buzilgan (matn) — to\'smaymiz',
    (e) => staff(e, 'e1', 't9').ref('tenants/t9/orders/1/status').set('yuvishda'), 'ok'],
  ['hujum: veb-push obunalarini o\'qish (boshqalarning manzil va kalitlari)',
    (e) => read(owner(e), 'web_push_subs'), 'rad'],
  ['hujum: veb-push obunasini to\'g\'ridan-to\'g\'ri yozish (faqat backend orqali)',
    (e) => owner(e).ref('web_push_subs/x').set({ endpoint: 'https://web.push.apple.com/x', tenantId: 't1' }), 'rad'],
  ['hujum: muddati o\'tgan biznes litsenziyani o\'zi uzaytira olmaydi',
    (e) => owner(e, 't4', 'owner4').ref('tenants/t4/license/expiresAt').set(NOW + 365 * DAY), 'rad'],
];

// ================= KABINET (cscrm.uz/kabinet, 2026-12-12) =================
// Ega veb-kabinetdan yozadigan HAQIQIY xaritalar: fayl kabinet kodidan
// hosil qilinadi (`admin/src/lib/cabinet/cash.test.ts`, kod o'zgarsa
// `UPDATE_FIXTURE=1 npx vitest run cash`). Ma'lumot SEED bilan bir xil:
// `t1`, `owner1`, xodim `e1` (Ali). `setup` — qoidalarsiz oldindan yoziladi.
const CABINET = JSON.parse(readFileSync(new URL('./cabinet-writes.json', import.meta.url), 'utf8'));
const withSetup = (env, t, setup) =>
  setup ? env.withSecurityRulesDisabled((c) => c.database().ref(`tenants/${t}`).update(setup)) : Promise.resolve();
for (const c of CABINET) {
  CASES.push([`kabinet: ega — ${c.name}`,
    (e) => withSetup(e, 't1', c.setup).then(() => owner(e).ref('tenants/t1').update(c.updates)), 'ok']);
  CASES.push([`hujum (kabinet): to'xtatilgan biznesda — ${c.name}`,
    (e) => withSetup(e, 't3', c.setup).then(() => owner(e, 't3', 'owner3').ref('tenants/t3').update(c.updates)), 'rad']);
  CASES.push([`hujum (kabinet): obuna muddati o'tgan biznesda — ${c.name}`,
    (e) => withSetup(e, 't4', c.setup).then(() => owner(e, 't4', 'owner4').ref('tenants/t4').update(c.updates)), 'rad']);
  // Pul, xodim va maosh yozuvlari (o'ziga vakolat, maosh, avans, bonus,
  // oyni yopish) — faqat ega.
  if (Object.keys(c.updates).some((k) => /^(cash_|employees\/|payroll_)/.test(k))) {
    CASES.push([`hujum (kabinet): xodim ega nomidan yozadi — ${c.name}`,
      (e) => withSetup(e, 't1', c.setup).then(() => staff(e, 'e1').ref('tenants/t1').update(c.updates)), 'rad']);
  }
}

describe('baza qoidalari', () => {
  let env;

  before(async () => {
    // `emulators:exec` emulator manzilini shu o'zgaruvchida beradi. Windows
    // ba'zan 9000-portni o'zi band qilib qo'yadi (Hyper-V) — shunda
    // emulator boshqa portda ishga tushiriladi va sinov o'sha portga ulanadi.
    const [host, port] = (process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? '127.0.0.1:9000').split(':');
    env = await initializeTestEnvironment({
      projectId: 'demo-cscrm',
      database: {
        host,
        port: Number(port),
        rules: JSON.stringify(stripComments(rules)),
      },
    });
  });

  after(async () => {
    await env?.cleanup();
  });

  for (const [name, run, expected] of CASES) {
    it(`[${expected === 'ok' ? 'o\'tadi' : 'rad'}] ${name}`, async () => {
      await env.clearDatabase();
      await env.withSecurityRulesDisabled((c) => c.database().ref().set(SEED));
      const p = Promise.resolve().then(() => run(env));
      if (expected === 'ok') await assertSucceeds(p);
      else await assertFails(p);
    });
  }
});
