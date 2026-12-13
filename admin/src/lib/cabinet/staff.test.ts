import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { isServerTime } from './cash';
import { DEFAULT_POLICIES, parseCashBalance, parseEmployee, parseStaffPay, type Section } from './model';
import {
  ACCESS_PRESETS,
  accessUpdate,
  activeUpdate,
  earnedPiece,
  formatLocal,
  generatePin,
  groupPin,
  isCompletePhone,
  isTrivialPin,
  kindCounts,
  localDigits,
  matchesMember,
  nameUpdate,
  newPinProblem,
  normalizePhone,
  payBody,
  payLabel,
  payLines,
  payProblem,
  payRecord,
  PERMISSION_GROUPS,
  PERMISSION_KEYS,
  PERMISSION_META,
  type PermissionKey,
  presetOf,
  roleLabel,
  SECTION_META,
  sectionCoverage,
  suggestedPieces,
  teamMembers,
  workCount,
  workSeries,
} from './staff';
import { WorkTally } from './tally';

const som = (n: number) => `${n} so'm`;
const dart = (file: string) => readFileSync(new URL(`../../../../app/lib/models/${file}`, import.meta.url), 'utf8');
const unescape = (s: string) => s.replace(/\\'/g, '\'');

describe('ilova bilan bir xil nomlar (Dart manbasidan)', () => {
  const src = dart('staff_permission.dart');
  const entries = [...src.matchAll(/\n {2}(\w+)\(\s*'([a-z_]+)',\s*'((?:[^'\\]|\\.)*)',\s*'((?:[^'\\]|\\.)*)',/g)].map((m) => ({
    name: m[1]!,
    key: m[2]!,
    label: unescape(m[3]!),
    hint: unescape(m[4]!),
  }));
  const keyOf = new Map(entries.map((e) => [e.name, e.key as PermissionKey]));

  it('vakolatlar: kalit, tartib, nom va izoh', () => {
    expect(entries.map((e) => e.key)).toEqual([...PERMISSION_KEYS]);
    for (const e of entries) {
      expect(PERMISSION_META[e.key as PermissionKey]).toMatchObject({ label: e.label, hint: e.hint });
    }
  });

  it('"Muhim" vakolatlar', () => {
    const body = src.match(/bool get sensitive => switch \(this\) \{\s*([\w\s|]+)=> true/)![1]!;
    const sensitive = body.split('||').map((s) => keyOf.get(s.trim())!).sort();
    expect(PERMISSION_KEYS.filter((k) => PERMISSION_META[k].sensitive).sort()).toEqual(sensitive);
  });

  it('guruhlar va ulardagi tartib', () => {
    const groups = [...src.matchAll(/\n {2}(\w+)\(\s*'([^']+(?:\\'[^']*)*)',\s*'((?:[^'\\]|\\.)*)',\s*Icons\.\w+,\s*\[([^\]]*)\]/g)].map((m) => ({
      label: unescape(m[2]!),
      hint: unescape(m[3]!),
      members: [...m[4]!.matchAll(/StaffPermission\.(\w+)/g)].map((x) => keyOf.get(x[1]!)),
    }));
    expect(groups).toEqual(PERMISSION_GROUPS.map((g) => ({ label: g.label, hint: g.hint, members: [...g.members] })));
    // Har bir vakolat aynan bitta guruhda.
    expect(PERMISSION_GROUPS.flatMap((g) => g.members).sort()).toEqual([...PERMISSION_KEYS].sort());
  });

  it("bo'limlar: nom va izoh", () => {
    const ws = dart('work_section.dart');
    for (const m of ws.matchAll(/\n {2}(\w+)\('(\w+)', '([^']+)', '([^']+)',/g)) {
      const meta = SECTION_META[m[2] as Section];
      expect(meta).toMatchObject({ short: m[3], label: m[4] });
    }
    for (const m of ws.matchAll(/case WorkSection\.(\w+):\s*return '((?:[^'\\]|\\.)*)';/g)) {
      expect(SECTION_META[m[1] as Section].hint).toBe(unescape(m[2]!));
    }
  });

  it('andozalar: nom, izoh, bo\'lim va vakolatlar', () => {
    const ap = dart('access_preset.dart');
    const presets = [...ap.matchAll(/key: '(\w+)',\s*label: '((?:[^'\\]|\\.)*)',\s*hint: '((?:[^'\\]|\\.)*)',[\s\S]*?sections: ([^\n]*)\n\s*permissions: ([\s\S]*?)\n {2}\);/g)].map((m) => ({
      key: m[1]!,
      label: unescape(m[2]!),
      hint: unescape(m[3]!),
      sections: m[4]!.includes('values') ? 'ALL' : [...m[4]!.matchAll(/WorkSection\.(\w+)/g)].map((x) => x[1]).sort(),
      permissions: m[5]!.includes('values') ? 'ALL' : [...m[5]!.matchAll(/StaffPermission\.(\w+)/g)].map((x) => keyOf.get(x[1]!)).sort(),
    }));
    expect(presets.map((p) => p.key)).toEqual(ACCESS_PRESETS.map((p) => p.key));
    for (const p of presets) {
      const ours = ACCESS_PRESETS.find((x) => x.key === p.key)!;
      expect({ label: ours.label, hint: ours.hint }).toEqual({ label: p.label, hint: p.hint });
      if (p.sections !== 'ALL') expect([...ours.sections].sort()).toEqual(p.sections);
      else expect(ours.sections.length).toBe(5);
      if (p.permissions !== 'ALL') expect([...ours.permissions].sort()).toEqual(p.permissions);
      else expect(ours.permissions.length).toBe(PERMISSION_KEYS.length);
    }
  });
});

describe('PIN-kod', () => {
  it('oson PINlar (server va ilova bilan bir xil)', () => {
    for (const p of ['11111111', '12345678', '98765432', '90123456', '12121212', '12341234', '000000000000']) {
      expect(isTrivialPin(p), p).toBe(true);
    }
    for (const p of ['48217395', '10293847', '55512378']) expect(isTrivialPin(p), p).toBe(false);
  });

  it('tushunarli xatolar', () => {
    expect(newPinProblem('')).toBe('PIN-kodni kiriting');
    expect(newPinProblem('12ab5678')).toBe('Faqat raqamlar');
    expect(newPinProblem('4821')).toBe('Kamida 8 ta raqam (hozir 4 ta)');
    expect(newPinProblem('4821739548217')).toBe('Ko\'pi bilan 12 ta raqam');
    expect(newPinProblem('12345678')).toMatch(/Juda oson/);
    expect(newPinProblem('48217395')).toBeNull();
  });

  it('yaratilgan PIN oson bo\'lmaydi, 8 xonali', () => {
    // Avval "11111111" chiqadi (rad), keyin aralash raqamlar.
    const seq = [...'11111111', ...'48217395'].map(Number);
    let i = 0;
    expect(generatePin(8, () => seq[i++]!)).toBe('48217395');
    for (let n = 0; n < 50; n++) {
      const pin = generatePin();
      expect(pin).toMatch(/^\d{8}$/);
      expect(newPinProblem(pin)).toBeNull();
    }
    expect(groupPin('48217395')).toBe('4821 7395');
    expect(groupPin('482173950123')).toBe('4821 7395 0123');
  });
});

describe('telefon', () => {
  it('saqlash ko\'rinishi va tekshiruv', () => {
    expect(normalizePhone('+998 90 123-45-67')).toBe('998901234567');
    expect(normalizePhone('90 123 45 67')).toBe('998901234567');
    expect(normalizePhone('')).toBe('');
    expect(isCompletePhone('90 123 45 6')).toBe(false);
    expect(isCompletePhone('90 123 45 67')).toBe(true);
  });

  it('kiritish maydoni: +998 tashlanadi, 9 xonadan oshmaydi', () => {
    expect(localDigits('+998 90 123 45 67')).toBe('901234567');
    expect(localDigits('9012345678')).toBe('901234567');
    expect(formatLocal('901234567')).toBe('90 123 45 67');
    expect(formatLocal('9012')).toBe('90 12');
    expect(formatLocal('')).toBe('');
  });
});

describe('vakolatlar', () => {
  it('andozani taniydi, aks holda bo\'limlar', () => {
    const washer = parseEmployee('a', { sections: { yuvish: true }, permissions: { measure: true, comment: true } });
    expect(roleLabel(washer)).toEqual({ label: 'Yuvuvchi', empty: false });
    const all = parseEmployee('b', {
      sections: Object.fromEntries(['yangi', 'yuvish', 'qadoqlash', 'yetgazma', 'ombor'].map((s) => [s, true])),
      permissions: Object.fromEntries(PERMISSION_KEYS.map((p) => [p, true])),
    });
    expect(roleLabel(all).label).toBe('Menejer');
    const custom = parseEmployee('c', { sections: { yetgazma: true, yuvish: true }, permissions: { comment: true } });
    expect(roleLabel(custom).label).toBe('Yuvish · Yetgazma');
    expect(roleLabel(parseEmployee('d', { permissions: { kassa: true } })).label).toBe('1 ta qo\'shimcha vakolat');
    expect(roleLabel(parseEmployee('e', {}))).toEqual({ label: 'Bo\'lim vakolati yo\'q', empty: true });
    // Ilovaga noma'lum (yangi versiyadagi) vakolat andozani buzmaydi.
    const future = parseEmployee('f', { sections: { yuvish: true }, permissions: { measure: true, comment: true, robot: true } });
    expect(roleLabel(future).label).toBe('Yuvuvchi');
  });

  it('bitta yozuv: hamma ma\'lum kalit, olingani o\'chadi', () => {
    const u = accessUpdate('e1', new Set<Section>(['yuvish']), new Set<PermissionKey>(['measure']));
    expect(Object.keys(u)).toHaveLength(5 + PERMISSION_KEYS.length);
    expect(u['employees/e1/sections/yuvish']).toBe(true);
    expect(u['employees/e1/sections/yangi']).toBeNull();
    expect(u['employees/e1/permissions/measure']).toBe(true);
    expect(u['employees/e1/permissions/kassa']).toBeNull();
    expect(Object.keys(u).some((k) => k.includes('robot'))).toBe(false);
  });

  it('presetOf — aniq moslik', () => {
    expect(presetOf(new Set<Section>(['yuvish']), new Set<PermissionKey>(['measure']))).toBeNull();
    expect(presetOf(new Set<Section>(), new Set<PermissionKey>(['kassa', 'debtors', 'expenses']))?.key).toBe('cashier');
  });

  it('ism va faollik', () => {
    expect(nameUpdate('e1', '  Ali  ')).toEqual({ 'employees/e1/firstName': 'Ali', 'employees/e1/lastName': null });
    expect(activeUpdate('e1', false)).toEqual({ 'employees/e1/active': false });
  });
});

describe('maosh turi', () => {
  it('tekshiruv — server bilan bir xil', () => {
    expect(payProblem({ type: 'fixed', monthly: 0, pieces: new Set() })).toBe('Oylik summani kiriting');
    expect(payProblem({ type: 'mixed', monthly: 2e9, pieces: new Set(['wash']) })).toBe('Summa juda katta');
    expect(payProblem({ type: 'piece', monthly: 0, pieces: new Set() })).toBe('Ishbayi uchun kamida bitta ish turini tanlang');
    expect(payProblem({ type: 'mixed', monthly: 100, pieces: new Set(['pack']) })).toBeNull();
  });

  it('yozuv: ishbayida oylik 0, qat\'iyda ish turlari yo\'q, vaqt — serverniki', () => {
    const r = payRecord({ type: 'piece', monthly: 5_000, pieces: new Set(['wash', 'courier']) });
    expect(r).toMatchObject({ type: 'piece', monthly: 0, pieces: { wash: true, pack: false, courier: true, dispatch: false } });
    expect(isServerTime(r.updatedAt)).toBe(true);
    const f = payRecord({ type: 'fixed', monthly: 2_500_000.4, pieces: new Set(['wash']) });
    expect(f).toMatchObject({ monthly: 2_500_000, pieces: { wash: false, pack: false, courier: false, dispatch: false } });
    expect(payBody({ type: 'fixed', monthly: 3e6, pieces: new Set(['wash']) })).toEqual({ type: 'fixed', monthly: 3e6, pieces: [] });
    expect(payBody({ type: 'mixed', monthly: 1e6, pieces: new Set(['dispatch', 'wash']) })).toEqual({ type: 'mixed', monthly: 1e6, pieces: ['wash', 'dispatch'] });
  });

  it("ko'rinish va taklif", () => {
    expect(payLabel(undefined, som)).toBe('Belgilanmagan');
    expect(payLabel(parseStaffPay({ type: 'piece', pieces: { wash: true, pack: true } }), som)).toBe('Ishbayi · Yuvish, Qadoqlash');
    expect(payLabel(parseStaffPay({ type: 'fixed', monthly: 3e6 }), som)).toBe('Oylik 3000000 so\'m');
    expect(payLabel(parseStaffPay({ type: 'mixed', monthly: 2e6, pieces: { courier: true } }), som)).toBe('Oylik 2000000 so\'m + ishbayi');
    expect([...suggestedPieces(new Set<Section>(['yetgazma', 'ombor', 'yuvish']))].sort()).toEqual(['courier', 'wash']);
  });

  it('hisobga kirgan ishbayi — bosh sahifadagi qoida (salaryCost bilan teng)', () => {
    const w = WorkTally.fromMap({ washN: 3, washPay: 30_000, deliverN: 2, deliverPay: 10_000, rewashFine: 4_000 });
    const piece = parseStaffPay({ type: 'piece', pieces: { wash: true } });
    expect(earnedPiece({ active: true }, piece, w)).toEqual({ amount: 26_000, gross: 30_000, fine: 4_000, counted: true });
    expect(earnedPiece({ active: false }, piece, w)).toMatchObject({ amount: 0, counted: false, note: 'bloklangan — hisobga kirmaydi' });
    // Qat'iy oylikda ishbayi yo'q, lekin jarima baribir ayiriladi (ilovadagidek).
    expect(earnedPiece({ active: true }, parseStaffPay({ type: 'fixed', monthly: 1 }), w)).toMatchObject({ amount: -4_000, counted: true });
    expect(earnedPiece({ active: true }, undefined, w).note).toBe('maosh turi belgilanmagan');
    expect(earnedPiece({ active: true }, null, w).note).toMatch(/ochilmagan/);
    expect(earnedPiece({ active: true }, piece, undefined)).toEqual({ amount: 0, gross: 0, fine: 0, counted: true });
    expect(workCount(w)).toBe(5);
    expect(workCount(undefined)).toBe(0);
  });

  it("jamoa yig'indisi bosh sahifadagi salaryCost.piece ga teng", async () => {
    const { salaryCost } = await import('./finance');
    const employees = [
      parseEmployee('a', { firstName: 'A', active: true }),
      parseEmployee('b', { firstName: 'B', active: false }),
      parseEmployee('c', { firstName: 'C', active: true }),
      parseEmployee('d', { firstName: 'D', active: true }),
    ];
    const staff = new Map([
      ['a', parseStaffPay({ type: 'mixed', monthly: 1e6, pieces: { wash: true, pack: true } })],
      ['b', parseStaffPay({ type: 'piece', pieces: { wash: true } })],
      ['c', parseStaffPay({ type: 'fixed', monthly: 2e6 })],
    ]);
    const team = new Map([
      ['a', WorkTally.fromMap({ washN: 2, washPay: 20_000, packN: 1, packPay: 5_000, rewashN: 1, rewashPay: 3_000, rewashFine: 1_000 })],
      ['b', WorkTally.fromMap({ washN: 9, washPay: 90_000 })],
      ['c', WorkTally.fromMap({ rewashFine: 2_000 })],
      ['d', WorkTally.fromMap({ deliverN: 3, deliverPay: 15_000 })],
      ['owner', WorkTally.fromMap({ createN: 4, createPay: 8_000 })],
    ]);
    const ours = employees.reduce((s, e) => s + earnedPiece(e, staff.get(e.id), team.get(e.id)).amount, 0);
    const home = salaryCost({ fromDay: 0, toDay: 0, staff, team, employees, now: 0 }).piece;
    expect(ours).toBe(home);
    expect(ours).toBe(20_000 - 3_000 + 5_000 - 1_000 - 2_000);
  });
});

describe('grafik va tafsilot', () => {
  it('tur bo\'yicha soni: dastavka = olib keldi + topshirdi; dispetcher ulushi va qayta yuvish sanalmaydi', () => {
    const w = WorkTally.fromMap({ washN: 2, packN: 1, deliverN: 3, pickupN: 4, createN: 5, dispatchN: 9, rewashN: 7 });
    expect(kindCounts(w)).toEqual({ wash: 2, pack: 1, courier: 7, dispatch: 5 });
    expect(workCount(w)).toBe(15);
    expect(kindCounts(undefined)).toEqual({ wash: 0, pack: 0, courier: 0, dispatch: 0 });
  });

  it('kunlik qator: yo\'q kun — nol, kelajak belgilanadi', () => {
    const days = new Map([
      ['20261210', new Map([['e1', WorkTally.fromMap({ washN: 3, washPay: 9_000 })]])],
      ['20261211', new Map([['e2', WorkTally.fromMap({ washN: 1 })]])],
    ]);
    const pts = workSeries({
      days,
      employeeId: 'e1',
      dayStarts: [10, 11, 12],
      today: 11,
      earned: (w) => (w ? w.washPay : 0),
      dayKey: (d) => `202612${d}`,
    });
    expect(pts.map((p) => [p.total, p.earned, p.future])).toEqual([
      [3, 9_000, false],
      [0, 0, false],
      [0, 0, true],
    ]);
  });

  it("bo'limlar qamrovi — faqat faollar, ism bo'yicha", () => {
    const cover = sectionCoverage([
      parseEmployee('a', { firstName: 'Zafar', active: true, sections: { yuvish: true } }),
      parseEmployee('b', { firstName: 'Anvar', active: true, sections: { yuvish: true, yetgazma: true } }),
      parseEmployee('c', { firstName: 'Bobur', active: false, sections: { yangi: true } }),
    ]);
    expect(cover.map((c) => [c.section, c.people.map((p) => p.name)])).toEqual([
      ['yangi', []],
      ['yuvish', ['Anvar', 'Zafar']],
      ['qadoqlash', []],
      ['yetgazma', ['Anvar']],
      ['ombor', []],
    ]);
  });

  it('ishbayi qatorlari: kiradiganlar yig\'indisi earnedPiece ga teng', () => {
    const w = WorkTally.fromMap({
      washN: 4, washPay: 40_000, rewashN: 1, rewashPay: 5_000,
      deliverN: 2, deliverPay: 6_000, pickupN: 1, pickupPay: 2_000,
      rewashFine: 3_000,
    });
    const pay = parseStaffPay({ type: 'piece', pieces: { wash: true } });
    const lines = payLines(w, pay, true, som);
    expect(lines.map((l) => [l.key, l.value, l.included])).toEqual([
      ['wash', 35_000, true],
      ['courier', 8_000, false],
      ['fine', -3_000, true],
    ]);
    expect(lines[0]!.detail).toContain('qayta yuvishga qaytdi: 1 ta');
    expect(lines[1]!.detail).toBe('1 ta olib keldi · 2 marta topshirdi');
    const sum = lines.filter((l) => l.included).reduce((s, l) => s + l.value, 0);
    expect(sum).toBe(earnedPiece({ active: true }, pay, w).amount);
    // Hisobga kirmasa — hech bir qator "kiradi" emas.
    expect(payLines(w, undefined, false, som).some((l) => l.included)).toBe(false);
    expect(payLines(undefined, pay, true, som)).toEqual([]);
  });
});

describe('ro\'yxat qatorlari', () => {
  const employees = [
    parseEmployee('e2', { firstName: 'Bekzod', phone: '998901112233', active: false }),
    parseEmployee('e1', { firstName: 'Akmal', phone: '998907654321', active: true, sections: { yuvish: true }, permissions: { measure: true, comment: true } }),
    parseEmployee('e3', { firstName: 'Dilshod', phone: '998931234567', active: true }),
  ];
  const cash = parseCashBalance({ hand: { e1: { naqd: 1_200_000, karta: 300_000 } } });
  const work = new Map([['e1', WorkTally.fromMap({ washN: 4 })], ['e3', new WorkTally()]]);

  it('faollar oldin, ism bo\'yicha; pul, chegara, ish, PIN va faollik', () => {
    const rows = teamMembers({
      employees,
      cash,
      staff: new Map([['e1', parseStaffPay({ type: 'piece', pieces: { wash: true } })]]),
      policies: { ...DEFAULT_POLICIES, handLimitEnabled: true, handLimit: 1_000_000 },
      work,
      weak: new Set(['e3']),
      lastActive: new Map([['e1', 1_000]]),
    });
    expect(rows.map((r) => r.id)).toEqual(['e1', 'e3', 'e2']);
    const [e1, e3, e2] = rows;
    expect(e1).toMatchObject({ role: 'Yuvuvchi', handTotal: 1_500_000, overLimit: true, lastActiveAt: 1_000, weakPin: false });
    expect(e1!.work?.washN).toBe(4);
    expect(e3).toMatchObject({ noAccess: true, weakPin: true, lastActiveAt: null, work: undefined, pay: undefined });
    expect(e2!.active).toBe(false);
  });

  it('faollik ma\'lumoti yuklanmagan — undefined', () => {
    const rows = teamMembers({ employees, cash: null, staff: null, policies: DEFAULT_POLICIES, work: new Map(), weak: new Set(), lastActive: null });
    expect(rows.every((r) => r.lastActiveAt === undefined && r.handTotal === 0)).toBe(true);
  });

  it('qidiruv: ism (tutuq belgisiz), lavozim, telefonning istalgan qismi', () => {
    const m = { name: 'O\'tkir Saidov', phone: '998901234567', role: 'Dastavchik' };
    expect(matchesMember(m, 'otkir')).toBe(true);
    expect(matchesMember(m, 'dastav')).toBe(true);
    expect(matchesMember(m, '4567')).toBe(true);
    expect(matchesMember(m, '90 123')).toBe(true);
    expect(matchesMember(m, '12')).toBe(false);
    expect(matchesMember(m, 'akmal')).toBe(false);
    expect(matchesMember(m, '  ')).toBe(true);
  });
});
