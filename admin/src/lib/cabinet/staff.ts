/**
 * Xodimlar: bo'limlar, vakolatlar, andozalar, PIN va telefon qoidalari,
 * bazaga yozuvlar. Ilovadagi `work_section.dart`, `staff_permission.dart`,
 * `access_preset.dart`, `pin_rules.dart`, `phone.dart` va
 * `employee_service.dart` / `PayrollService.saveStaff` ning aynan nusxasi —
 * kabinet va ilova bir xil yozuv qoldiradi.
 *
 * Yaratish, PIN va o'chirish — SERVER orqali (PIN bcrypt bilan
 * hash'lanadi, telefon indeksi mijozga berk). Ism, faollik, vakolatlar va
 * maosh turi — ilovadagidek bazaga to'g'ridan-to'g'ri, BITTA yozuvda.
 */
import { SERVER_TIME, type Updates } from './cash';
import {
  activePieces,
  type CashBalance,
  type CashPair,
  type Employee,
  fullName,
  overHandLimit,
  type PieceKind,
  PIECE_KINDS,
  type Policies,
  type SalaryType,
  type Section,
  SECTIONS,
  type StaffPay,
  ZERO_PAIR,
} from './model';
import type { WorkTally } from './tally';

/* ------------------------------------------------------------------ */
/* Bo'limlar                                                           */
/* ------------------------------------------------------------------ */

export const SECTION_META: Record<Section, { label: string; short: string; hint: string }> = {
  yangi: { label: 'Yangi buyurtma', short: 'Yangi', hint: 'Yangi buyurtma yaratish, bugungi buyurtmalar' },
  yuvish: { label: 'Yuvish', short: 'Yuvish', hint: 'Xizmat qo\'shish, o\'lchash, yuvish, qadoqlashga o\'tkazish' },
  qadoqlash: { label: 'Qadoqlash', short: 'Qadoqlash', hint: 'Qadoqlandi belgilash, qayta yuvishga qaytarish' },
  yetgazma: { label: 'Yetgazma', short: 'Yetgazma', hint: 'Olib kelish, qabul qilish, topshirish va to\'lov' },
  ombor: { label: 'Omborxona', short: 'Ombor', hint: 'Uzoq olib ketilmagan buyurtmalar va ularni topshirish' },
};

/* ------------------------------------------------------------------ */
/* Qo'shimcha vakolatlar                                               */
/* ------------------------------------------------------------------ */

export const PERMISSION_KEYS = [
  'discount',
  'measure',
  'reports',
  'delete_order',
  'edit_order',
  'rewash',
  'view_phone',
  'comment',
  'assign_courier',
  'expenses',
  'hand_expense',
  'debtors',
  'kassa',
  'customers',
  'manage_items',
] as const;
export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const PERMISSION_META: Record<PermissionKey, { label: string; hint: string; sensitive: boolean }> = {
  discount: { label: 'Skidka berish', hint: 'To\'lov summasini buyurtma narxidan kam kiritish', sensitive: true },
  measure: { label: 'O\'lchash va narx', hint: 'Xizmat hajmini o\'lchash va narxini o\'zgartirish', sensitive: false },
  reports: { label: 'Hisobotlarni ko\'rish', hint: 'Daromad va faollik bo\'limini ochish', sensitive: true },
  delete_order: { label: 'Buyurtmani o\'chirish', hint: 'Buyurtmani butunlay o\'chirib yuborish', sensitive: true },
  edit_order: { label: 'Ma\'lumotlarni tahrirlash', hint: 'Mijoz ismi, telefoni, manzili va topshirish sanasi', sensitive: false },
  rewash: { label: 'Qayta yuvishga qaytarish', hint: 'Qadoqlashdagi xizmatni yuvishga qaytarish', sensitive: false },
  view_phone: { label: 'Mijoz telefon raqami', hint: 'Raqamni to\'liq ko\'rish va unga qo\'ng\'iroq qilish', sensitive: false },
  comment: { label: 'Izoh qoldirish', hint: 'Buyurtma va xizmatlarga izoh yozish (o\'qish hammaga ochiq)', sensitive: false },
  assign_courier: { label: 'Dastavchik biriktirish', hint: 'Buyurtmaga dastavchik biriktirish va almashtirish', sensitive: false },
  expenses: { label: 'Chiqimlar', hint: 'Chiqimlarni ko\'rish, qo\'shish, tahrirlash va o\'chirish', sensitive: true },
  hand_expense: { label: 'O\'z pulidan chiqim', hint: 'Qo\'lidagi naqd yoki kartadagi puldan chiqim yozish (benzin va h.k.)', sensitive: false },
  debtors: { label: 'Qarzdorlar', hint: 'Qarzdorlar ro\'yxatini ko\'rish va qarzni yopish', sensitive: false },
  kassa: { label: 'Kassa', hint: 'Kassani ko\'rish va xodimlardan pulni kassaga qabul qilish', sensitive: true },
  customers: { label: 'Mijozlar bazasi', hint: 'Mijozlar ro\'yxati: buyurtmalar soni, summasi, qarzi', sensitive: false },
  manage_items: { label: 'Xizmatlarni boshqarish', hint: 'Buyurtmadagi xizmat turini almashtirish va o\'chirish', sensitive: false },
};

/** Vakolat berish oynasidagi guruhlar — ilovadagi `PermissionGroup` tartibi. */
export const PERMISSION_GROUPS: readonly { key: string; label: string; hint: string; members: readonly PermissionKey[] }[] = [
  {
    key: 'orders',
    label: 'Buyurtmalar',
    hint: 'Buyurtma va xizmatlar ustidagi amallar',
    members: ['edit_order', 'measure', 'manage_items', 'rewash', 'comment', 'assign_courier', 'discount', 'delete_order'],
  },
  { key: 'customers', label: 'Mijozlar', hint: 'Mijozlarning shaxsiy ma\'lumotlari', members: ['view_phone', 'customers'] },
  {
    key: 'money',
    label: 'Pul va hisobot',
    hint: 'Kassa, chiqim, qarz va daromad',
    members: ['hand_expense', 'debtors', 'expenses', 'kassa', 'reports'],
  },
];

export const isPermissionKey = (k: string): k is PermissionKey => (PERMISSION_KEYS as readonly string[]).includes(k);

/** Ilovaga ma'lum vakolatlar (yangi versiyadagi noma'lum kalitlar tashlanadi — ular yozuvda ham tegilmaydi). */
export function knownPermissions(e: Pick<Employee, 'permissions'>): Set<PermissionKey> {
  const out = new Set<PermissionKey>();
  for (const k of e.permissions) if (isPermissionKey(k)) out.add(k);
  return out;
}

/* ------------------------------------------------------------------ */
/* Andozalar ("Tez tanlash")                                           */
/* ------------------------------------------------------------------ */

export interface AccessPreset {
  key: string;
  label: string;
  hint: string;
  sections: readonly Section[];
  permissions: readonly PermissionKey[];
}

/** Ilovadagi `AccessPreset.all` — tarkibi foydalanuvchi aytmaguncha o'zgarmaydi. */
export const ACCESS_PRESETS: readonly AccessPreset[] = [
  { key: 'washer', label: 'Yuvuvchi', hint: 'Yuvish va o\'lchash', sections: ['yuvish'], permissions: ['measure', 'comment'] },
  { key: 'packer', label: 'Qadoqlovchi', hint: 'Qadoqlash va qayta yuvishga qaytarish', sections: ['qadoqlash'], permissions: ['rewash', 'comment'] },
  {
    key: 'courier',
    label: 'Dastavchik',
    hint: 'Olib kelish, topshirish va ombor',
    sections: ['yetgazma', 'ombor'],
    permissions: ['view_phone', 'hand_expense', 'comment'],
  },
  {
    key: 'dispatcher',
    label: 'Dispetcher',
    hint: 'Buyurtma qabul qilish, dastavchik biriktirish',
    sections: ['yangi'],
    permissions: ['view_phone', 'edit_order', 'assign_courier', 'comment', 'customers'],
  },
  { key: 'cashier', label: 'Kassir', hint: 'Kassa, qarzdorlar va chiqimlar', sections: [], permissions: ['kassa', 'debtors', 'expenses'] },
  { key: 'manager', label: 'Menejer', hint: 'Barcha bo\'lim va vakolatlar', sections: [...SECTIONS], permissions: [...PERMISSION_KEYS] },
];

const sameSet = <T>(a: ReadonlySet<T>, b: readonly T[]) => a.size === b.length && b.every((x) => a.has(x));

/** Tanlov aynan qaysi andozaga teng (ortiq ham, kam ham emas). */
export function presetOf(sections: ReadonlySet<Section>, permissions: ReadonlySet<PermissionKey>): AccessPreset | null {
  return ACCESS_PRESETS.find((p) => sameSet(sections, p.sections) && sameSet(permissions, p.permissions)) ?? null;
}

/** Ro'yxatdagi "lavozim": andoza nomi, bo'lmasa bo'limlar. */
export function roleLabel(e: Pick<Employee, 'sections' | 'permissions'>): { label: string; empty: boolean } {
  const perms = knownPermissions(e);
  const preset = presetOf(e.sections, perms);
  if (preset) return { label: preset.label, empty: false };
  const sections = SECTIONS.filter((s) => e.sections.has(s)).map((s) => SECTION_META[s].short);
  if (sections.length > 0) return { label: sections.join(' · '), empty: false };
  if (perms.size > 0) return { label: `${perms.size} ta qo'shimcha vakolat`, empty: false };
  return { label: 'Bo\'lim vakolati yo\'q', empty: true };
}

/* ------------------------------------------------------------------ */
/* PIN-kod (ilovadagi `pin_rules.dart`, serverdagi `pin.ts`)            */
/* ------------------------------------------------------------------ */

export const PIN_MIN = 8;
export const PIN_MAX = 12;

/** Bir xil, ketma-ket (aylanib ham) yoki takrorlanuvchi qismli PIN. */
export function isTrivialPin(pin: string): boolean {
  if (pin.length < 2 || !/^\d+$/.test(pin)) return false;
  const d = [...pin].map(Number);
  const steps = new Set(d.slice(1).map((x, i) => (x - d[i]! + 10) % 10));
  if (steps.size === 1 && [0, 1, 9].includes([...steps][0]!)) return true;
  for (let size = 1; size <= pin.length / 2; size++) {
    if (pin.length % size !== 0) continue;
    if (pin.slice(0, size).repeat(pin.length / size) === pin) return true;
  }
  return false;
}

/** Yangi PIN tekshiruvi: `null` — to'g'ri, aks holda tushunarli xato. */
export function newPinProblem(pin: string): string | null {
  if (pin.length === 0) return 'PIN-kodni kiriting';
  if (!/^\d+$/.test(pin)) return 'Faqat raqamlar';
  if (pin.length < PIN_MIN) return `Kamida ${PIN_MIN} ta raqam (hozir ${pin.length} ta)`;
  if (pin.length > PIN_MAX) return `Ko'pi bilan ${PIN_MAX} ta raqam`;
  if (isTrivialPin(pin)) return 'Juda oson PIN: bir xil yoki ketma-ket raqamlar bo\'lmasin';
  return null;
}

/** 0–9 tasodifiy raqam; standart manba — `crypto.getRandomValues` (taxmin qilib bo'lmaydi). */
export type DigitSource = () => number;

function secureDigit(): number {
  const buf = new Uint8Array(1);
  // 250 dan katta qiymat tashlanadi — har bir raqam teng ehtimolda.
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0]! < 250) return buf[0]! % 10;
  }
}

/** Tasodifiy, oson bo'lmagan PIN — egasi xodimga beradi. */
export function generatePin(length = PIN_MIN, digit: DigitSource = secureDigit): string {
  for (;;) {
    const pin = Array.from({ length }, () => digit()).join('');
    if (!isTrivialPin(pin)) return pin;
  }
}

/** "4821 7395" — o'qib berish oson bo'lsin. */
export function groupPin(pin: string): string {
  return pin.replace(/(\d{4})(?=\d)/g, '$1 ');
}

/* ------------------------------------------------------------------ */
/* Telefon (ilovadagi `phone.dart`)                                    */
/* ------------------------------------------------------------------ */

/** "+998 90 123-45-67", "901234567" → "998901234567"; bo'sh — "". */
export function normalizePhone(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (!digits) return '';
  return `998${digits.slice(-9)}`;
}

/** Mahalliy qism 9 xonaga yetganmi. */
export function isCompletePhone(input: string): boolean {
  const local = localDigits(input);
  return local.length === 9;
}

/**
 * Kiritish maydonidagi mahalliy raqamlar (ko'pi 9 ta). "+998" ni ham
 * yozib yuborsa, boshidagi 998 tashlanadi.
 */
export function localDigits(input: string): string {
  let d = input.replace(/\D/g, '');
  if (d.length > 9 && d.startsWith('998')) d = d.slice(3);
  return d.slice(0, 9);
}

/** Mahalliy raqamlar → "90 123 45 67" (kiritish maydoni uchun). */
export function formatLocal(digits: string): string {
  const d = digits.slice(0, 9);
  const parts = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean);
  return parts.join(' ');
}

/* ------------------------------------------------------------------ */
/* Bazaga yozuvlar (biznes ildiziga nisbatan yo'llar)                  */
/* ------------------------------------------------------------------ */

const EMP = (id: string) => `employees/${id}`;

/** Ism (familiya 2026-12-11 dan saqlanmaydi — eski yozuvdagisi o'chadi). */
export function nameUpdate(id: string, name: string): Updates {
  return { [`${EMP(id)}/firstName`]: name.trim(), [`${EMP(id)}/lastName`]: null };
}

/** Bloklash / faollashtirish. */
export function activeUpdate(id: string, active: boolean): Updates {
  return { [`${EMP(id)}/active`]: active };
}

/**
 * Bo'lim va qo'shimcha vakolatlar BIRDANIGA (ilovadagi `accessUpdate`):
 * faqat ma'lum kalitlar yoziladi — berilgani `true`, olingani o'chadi.
 * Yangi versiyadagi noma'lum vakolat bu yozuvda o'chib ketmaydi.
 */
export function accessUpdate(id: string, sections: ReadonlySet<Section>, permissions: ReadonlySet<PermissionKey>): Updates {
  const out: Updates = {};
  for (const s of SECTIONS) out[`${EMP(id)}/sections/${s}`] = sections.has(s) ? true : null;
  for (const p of PERMISSION_KEYS) out[`${EMP(id)}/permissions/${p}`] = permissions.has(p) ? true : null;
  return out;
}

/* ------------------------------------------------------------------ */
/* Maosh turi (`payroll_staff/{e}`)                                     */
/* ------------------------------------------------------------------ */

export interface PayInput {
  type: SalaryType;
  monthly: number;
  pieces: ReadonlySet<PieceKind>;
}

export const SALARY_META: Record<SalaryType, { label: string; hint: string }> = {
  piece: { label: 'Ishbayi', hint: 'Faqat bajargan ishiga qarab' },
  fixed: { label: 'Qat\'iy oylik', hint: 'Har oy belgilangan summa' },
  mixed: { label: 'Qat\'iy + ishbayi', hint: 'Oylik ustiga bajargan ishi' },
};

export const PIECE_LABEL: Record<PieceKind, string> = {
  wash: 'Yuvish',
  pack: 'Qadoqlash',
  courier: 'Yetkazish',
  dispatch: 'Dispetcherlik',
};

/** RTDB qoidasidagi `MONEY` chegarasi. */
export const MAX_MONEY = 1_000_000_000;

/** Ilovadagi "Maosh turi" oynasi va serverdagi `staffPayProblem` bilan bir xil. */
export function payProblem(pay: PayInput): string | null {
  if (pay.type !== 'piece') {
    if (!(pay.monthly > 0)) return 'Oylik summani kiriting';
    if (pay.monthly > MAX_MONEY) return 'Summa juda katta';
  }
  if (pay.type !== 'fixed' && pay.pieces.size === 0) return 'Ishbayi uchun kamida bitta ish turini tanlang';
  return null;
}

/** Bo'limlardan taklif: yuvuvchiga "Yuvish" va h.k. (faqat boshlang'ich tanlov). */
export function suggestedPieces(sections: ReadonlySet<Section>): Set<PieceKind> {
  const out = new Set<PieceKind>();
  if (sections.has('yuvish')) out.add('wash');
  if (sections.has('qadoqlash')) out.add('pack');
  if (sections.has('yetgazma')) out.add('courier');
  if (sections.has('yangi')) out.add('dispatch');
  return out;
}

/** Bazadagi ko'rinish (serverdagi `staffPayRecord`; `updatedAt` — server vaqti, ilovadagidek). */
export function payRecord(pay: PayInput): Record<string, unknown> {
  return {
    type: pay.type,
    monthly: pay.type === 'piece' ? 0 : Math.round(pay.monthly),
    pieces: Object.fromEntries(PIECE_KINDS.map((k) => [k, pay.type !== 'fixed' && pay.pieces.has(k)])),
    updatedAt: SERVER_TIME,
  };
}

/** Ilovadagi `saveStaff` — tugun butunlay almashadi (`set`). */
export function payUpdate(id: string, pay: PayInput): Updates {
  return { [`payroll_staff/${id}`]: payRecord(pay) };
}

/** Serverga yuboriladigan ko'rinish (`POST /employees` → `pay`). */
export function payBody(pay: PayInput): { type: SalaryType; monthly: number; pieces: PieceKind[] } {
  return {
    type: pay.type,
    monthly: pay.type === 'piece' ? 0 : Math.round(pay.monthly),
    pieces: pay.type === 'fixed' ? [] : PIECE_KINDS.filter((k) => pay.pieces.has(k)),
  };
}

/** "Ishbayi · Yuvish", "Oylik 3 000 000 so'm", "Oylik 2 000 000 so'm + ishbayi". */
export function payLabel(pay: StaffPay | undefined, som: (n: number) => string): string {
  if (!pay) return 'Belgilanmagan';
  const pieces = PIECE_KINDS.filter((k) => activePieces(pay).has(k)).map((k) => PIECE_LABEL[k]);
  if (pay.type === 'fixed') return `Oylik ${som(pay.monthly)}`;
  if (pay.type === 'mixed') return `Oylik ${som(pay.monthly)} + ishbayi`;
  return pieces.length > 0 ? `Ishbayi · ${pieces.join(', ')}` : 'Ishbayi';
}

/* ------------------------------------------------------------------ */
/* Ro'yxat qatorlari                                                   */
/* ------------------------------------------------------------------ */

export interface TeamMember {
  id: string;
  name: string;
  phone: string;
  active: boolean;
  createdAt: number;
  role: string;
  /** Hech qanday vakolat berilmagan — ilovada hech narsa ocholmaydi. */
  noAccess: boolean;
  /** "Eski PIN" — 8 xonadan qisqa (server belgisi). */
  weakPin: boolean;
  /** `undefined` — hali yuklanmagan, `null` — hech kirmagan. */
  lastActiveAt: number | null | undefined;
  pay: StaffPay | undefined;
  hand: CashPair;
  handTotal: number;
  overLimit: boolean;
  /** Tanlangan davrdagi ishi (bo'lmasa — `undefined`). */
  work: WorkTally | undefined;
}

export function teamMembers(input: {
  employees: Employee[];
  cash: CashBalance | null;
  staff: Map<string, StaffPay> | null;
  policies: Policies;
  work: Map<string, WorkTally>;
  weak: ReadonlySet<string>;
  lastActive: ReadonlyMap<string, number | null> | null;
}): TeamMember[] {
  return input.employees
    .map((e) => {
      const role = roleLabel(e);
      const hand = input.cash?.hands.get(e.id)?.money ?? ZERO_PAIR;
      const handTotal = hand.naqd + hand.karta;
      const work = input.work.get(e.id);
      return {
        id: e.id,
        name: fullName(e),
        phone: e.phone,
        active: e.active,
        createdAt: e.createdAt,
        role: role.label,
        noAccess: role.empty,
        weakPin: input.weak.has(e.id),
        lastActiveAt: input.lastActive ? (input.lastActive.has(e.id) ? input.lastActive.get(e.id)! : null) : undefined,
        pay: input.staff?.get(e.id),
        hand,
        handTotal,
        overLimit: overHandLimit(input.policies, handTotal),
        work: work && !work.isEmpty ? work : undefined,
      } satisfies TeamMember;
    })
    .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'uz'));
}

const fold = (s: string) => s.toLocaleLowerCase('uz').replace(/[ʻʼ'`‘’]/g, '');

/** Ism, telefon (istalgan qismi) yoki lavozim bo'yicha. */
export function matchesMember(m: Pick<TeamMember, 'name' | 'phone' | 'role'>, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  const digits = q.replace(/\D/g, '');
  const hay = fold(`${m.name} ${m.role}`);
  return q.split(/\s+/).every((w) => hay.includes(w)) || (digits.length >= 3 && m.phone.includes(digits));
}

/* ------------------------------------------------------------------ */
/* Ishbayi (bosh sahifadagi "Ishbayi" kartasi bilan bir xil qoida)       */
/* ------------------------------------------------------------------ */

export interface EarnedPiece {
  /** Hisobga kirgan ishbayi: belgilangan ish turlari − qayta yuvish jarimasi. */
  amount: number;
  /** Jarimadan oldingi ishbayi. */
  gross: number;
  /** Qayta yuvish jarimasi ("Ishxonam qoidalari"). */
  fine: number;
  /** Maosh hisobiga kiradimi (faol va maosh turi belgilangan). */
  counted: boolean;
  note?: string;
}

/**
 * Xodimning davrdagi ishbayisi — bosh sahifadagi "Ishbayi" kartasi
 * (`salaryCost` / `pieceRows`) bilan AYNAN bir xil: faol va maosh turi
 * belgilangan xodim; faqat unga belgilangan ish turlari; jarima ayiriladi
 * (qat'iy oylikda ham — ilovadagidek). Aks holda 0 va sababi.
 */
export function earnedPiece(
  e: Pick<Employee, 'active'>,
  pay: StaffPay | undefined | null,
  w: WorkTally | undefined,
): EarnedPiece {
  const none = (note: string): EarnedPiece => ({ amount: 0, gross: 0, fine: 0, counted: false, note });
  if (pay === null) return none('maosh ma\'lumoti hali ochilmagan');
  if (!pay) return none('maosh turi belgilanmagan');
  if (!e.active) return none('bloklangan — hisobga kirmaydi');
  const gross = w ? w.piecePay(activePieces(pay)) : 0;
  const fine = w?.rewashFine ?? 0;
  return { amount: gross - fine, gross, fine, counted: true, ...(pay.type === 'fixed' ? { note: 'qat\'iy oylik — ishbayi yo\'q' } : {}) };
}

/* ------------------------------------------------------------------ */
/* Ish turlari bo'yicha soni (grafiklar)                               */
/* ------------------------------------------------------------------ */

/**
 * Ish turi — grafikdagi rangi bilan. Rang TURGA biriktirilgan (tartibga
 * emas): filtr o'zgarsa ham "Yuvish" doim bir xil rangda.
 */
export const WORK_KIND_META: Record<PieceKind, { label: string; unit: string; color: string }> = {
  wash: { label: 'Yuvish', unit: 'ta xizmat yuvdi', color: 'var(--chart-1)' },
  pack: { label: 'Qadoqlash', unit: 'ta xizmat qadoqladi', color: 'var(--chart-2)' },
  courier: { label: 'Yetkazish', unit: 'marta olib keldi / topshirdi', color: 'var(--chart-3)' },
  dispatch: { label: 'Qabul', unit: 'ta buyurtma qabul qildi', color: 'var(--chart-4)' },
};

export type KindCounts = Record<PieceKind, number>;

/**
 * Bajarilgan ish soni tur bo'yicha: yuvgan va qadoqlagan xizmatlar,
 * olib kelish + topshirish, qabul qilingan buyurtmalar. "Buyurtmasi
 * topshirildi" (dispetcher ulushi) va qayta yuvish — ish emas, sanalmaydi.
 */
export function kindCounts(w: WorkTally | undefined): KindCounts {
  return {
    wash: w?.washN ?? 0,
    pack: w?.packN ?? 0,
    courier: (w?.deliverN ?? 0) + (w?.pickupN ?? 0),
    dispatch: w?.createN ?? 0,
  };
}

/** Kunlik grafik uchun bir kunlik "ishlar soni". */
export function workCount(w: WorkTally | undefined): number {
  const c = kindCounts(w);
  return c.wash + c.pack + c.courier + c.dispatch;
}

export interface WorkPoint {
  day: number;
  counts: KindCounts;
  total: number;
  /** Shu kungi hisobga kirgan ishbayi (`earnedPiece`). */
  earned: number;
  future: boolean;
}

/** Bitta xodimning kunlar bo'yicha ishi — `days` (work_days) dan. */
export function workSeries(input: {
  days: Map<string, Map<string, WorkTally>>;
  employeeId: string;
  dayStarts: readonly number[];
  today: number;
  earned: (w: WorkTally | undefined) => number;
  dayKey: (ms: number) => string;
}): WorkPoint[] {
  return input.dayStarts.map((day) => {
    const w = input.days.get(input.dayKey(day))?.get(input.employeeId);
    const counts = kindCounts(w);
    return {
      day,
      counts,
      total: counts.wash + counts.pack + counts.courier + counts.dispatch,
      earned: w ? input.earned(w) : 0,
      future: day > input.today,
    };
  });
}

/* ------------------------------------------------------------------ */
/* Bo'limlar qamrovi                                                   */
/* ------------------------------------------------------------------ */

export interface SectionCover {
  section: Section;
  /** Shu bo'limni ochadigan FAOL xodimlar (ism bo'yicha). */
  people: { id: string; name: string }[];
}

/** Har bir bo'limda kim ishlay oladi. Bo'sh bo'lim — faqat egasida qoladi. */
export function sectionCoverage(employees: readonly Employee[]): SectionCover[] {
  return SECTIONS.map((section) => ({
    section,
    people: employees
      .filter((e) => e.active && e.sections.has(section))
      .map((e) => ({ id: e.id, name: fullName(e) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'uz')),
  }));
}

/* ------------------------------------------------------------------ */
/* Ishbayi tafsiloti (xodim kartasi)                                   */
/* ------------------------------------------------------------------ */

export interface PayLine {
  key: PieceKind | 'fine';
  label: string;
  detail: string;
  /** Shu ish turining qiymati (jarimada — manfiy). */
  value: number;
  /** Xodimning ishbayisiga kiradimi (jarima — kirsa, doim). */
  included: boolean;
}

/**
 * Davrdagi ish → ishbayi qatorlari. Faqat ish bo'lgan turlar; hisobga
 * kirmaydigan tur ham ko'rsatiladi (nega shuncha ekanini tushunish uchun).
 * `included` qatorlar yig'indisi `earnedPiece(...).amount` ga teng.
 */
export function payLines(w: WorkTally | undefined, pay: StaffPay | undefined | null, counted: boolean, formatSom: (n: number) => string): PayLine[] {
  if (!w) return [];
  const kinds = counted && pay ? activePieces(pay) : new Set<PieceKind>();
  const lines: PayLine[] = [];
  const push = (key: PieceKind, show: boolean, detail: string, value: number) => {
    if (show) lines.push({ key, label: PIECE_LABEL[key], detail, value, included: kinds.has(key) });
  };
  push(
    'wash',
    w.washN > 0 || w.rewashN > 0,
    [w.washN > 0 ? w.wash.label(' · ', `${w.washN} ta xizmat`) : '', w.rewashN > 0 ? `qayta yuvishga qaytdi: ${w.rewashN} ta (−${formatSom(w.rewashPay)})` : '']
      .filter(Boolean)
      .join(' · '),
    w.washNet,
  );
  push('pack', w.packN > 0, w.pack.label(' · ', `${w.packN} ta xizmat`), w.packPay);
  push(
    'courier',
    w.deliverN > 0 || w.pickupN > 0,
    [w.pickupN > 0 ? `${w.pickupN} ta olib keldi` : '', w.deliverN > 0 ? `${w.deliverN} marta topshirdi` : ''].filter(Boolean).join(' · '),
    w.courierPay,
  );
  push(
    'dispatch',
    w.createN > 0 || w.dispatchN > 0,
    [w.createN > 0 ? `${w.createN} ta qabul qildi` : '', w.dispatchN > 0 ? `${w.dispatchN} tasi topshirildi` : ''].filter(Boolean).join(' · '),
    w.dispatcherPay,
  );
  if (w.rewashFine > 0) {
    lines.push({ key: 'fine', label: 'Qayta yuvish jarimasi', detail: '«Ishxonam qoidalari» bo\'yicha', value: -w.rewashFine, included: counted });
  }
  return lines;
}
