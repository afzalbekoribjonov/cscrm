/**
 * KASSA — jurnal, xulosa va YOZUVLAR (ilovadagi `cash.dart`,
 * `cash_service.dart`, `expense_service.dart` ning aniq nusxasi).
 *
 *  * `cash_balance` — JORIY qoldiq: kassa (naqd/karta) va har bir xodim
 *    qo'lidagi pul. Faqat `increment` bilan o'zgaradi — bir vaqtda
 *    ilovada ham pul qabul qilinsa, hech narsa ustidan yozilmaydi.
 *  * `cash_moves` — jurnal: kim, qachon, qancha, nima uchun. Faqat
 *    qo'shiladi.
 *
 * Qoldiq va jurnal HAR DOIM bitta `update` da yoziladi: yo ikkalasi, yo
 * hech biri. Bu yerdagi funksiyalar sof — faqat yozuv xaritasini
 * qaytaradi (Firebase'siz sinovdan o'tadi, xarita esa baza qoidalari
 * emulatorida ham tekshiriladi: `firebase/test/cabinet-writes.json`).
 */
import {
  type CashPair,
  type Expense,
  type ExpenseCategory,
  type ExpenseSource,
  type PayMethod,
  ZERO_PAIR,
} from './model';

/* ------------------------------------------------------------------ */
/* Server qiymatlari                                                   */
/* ------------------------------------------------------------------ */

/**
 * Firebase SDK'dagi `serverTimestamp()` va `increment()` aynan shu
 * shaklni qaytaradi — xarita SDK'ga o'zgarishsiz beriladi, xotiradagi
 * manba esa ularni o'zi hisoblaydi.
 */
export const SERVER_TIME = Object.freeze({ '.sv': 'timestamp' as const });

export function increment(by: number): { '.sv': { increment: number } } {
  return { '.sv': { increment: by } };
}

export type ServerTime = typeof SERVER_TIME;
export type Increment = ReturnType<typeof increment>;

export function isServerTime(v: unknown): v is ServerTime {
  return !!v && typeof v === 'object' && (v as Record<string, unknown>)['.sv'] === 'timestamp';
}

export function incrementOf(v: unknown): number | null {
  if (!v || typeof v !== 'object') return null;
  const sv = (v as Record<string, unknown>)['.sv'];
  if (!sv || typeof sv !== 'object') return null;
  const by = (sv as Record<string, unknown>).increment;
  return typeof by === 'number' && Number.isFinite(by) ? by : null;
}

/** Biznes ildiziga (`tenants/{id}`) nisbatan bitta `update` xaritasi. */
export type Updates = Record<string, unknown>;

/* ------------------------------------------------------------------ */
/* Jurnal                                                              */
/* ------------------------------------------------------------------ */

export const MOVE_KINDS = ['collect', 'accept', 'income', 'withdraw', 'expense', 'expense_back', 'salary', 'salary_back'] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];

/** Ilovadagi `CashMoveKind.label` bilan bir xil. */
export const MOVE_KIND_LABEL: Record<MoveKind, string> = {
  collect: 'To\'lov olindi',
  accept: 'Kassaga qabul qilindi',
  income: 'Kirim',
  withdraw: 'Pul olindi',
  expense: 'Chiqim',
  expense_back: 'Chiqim bekor qilindi',
  salary: 'Maosh berildi',
  salary_back: 'Maosh to\'lovi bekor qilindi',
};

export type CashSource = 'kassa' | 'hand';

export interface CashMove {
  id: string;
  at: number;
  kind: MoveKind;
  amount: number;
  method: PayMethod;
  source?: CashSource;
  employeeId: string;
  employeeName: string;
  byId: string;
  byName: string;
  orderId?: number;
  expenseId?: string;
  paymentId?: string;
  category: string;
  note: string;
}

const isKind = (v: unknown): v is MoveKind => typeof v === 'string' && (MOVE_KINDS as readonly string[]).includes(v);
const text = (v: unknown) => (typeof v === 'string' ? v : '');
const money = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function parseMove(id: string, raw: unknown): CashMove | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (!isKind(m.kind)) return null;
  const source = m.source === 'kassa' || m.source === 'hand' ? m.source : undefined;
  const orderId = typeof m.orderId === 'number' && Number.isFinite(m.orderId) ? Math.trunc(m.orderId) : undefined;
  return {
    id,
    at: Math.trunc(money(m.at)),
    kind: m.kind,
    amount: money(m.amount),
    method: m.method === 'karta' ? 'karta' : 'naqd',
    ...(source ? { source } : {}),
    employeeId: text(m.employeeId),
    employeeName: text(m.employeeName),
    byId: text(m.byId),
    byName: text(m.byName),
    ...(orderId !== undefined ? { orderId } : {}),
    ...(text(m.expenseId) ? { expenseId: text(m.expenseId) } : {}),
    ...(text(m.paymentId) ? { paymentId: text(m.paymentId) } : {}),
    category: text(m.category),
    note: text(m.note),
  };
}

/** `cash_moves` snapshot'i → harakatlar, eng yangisi birinchi. */
export function parseMoves(raw: unknown): CashMove[] {
  const out: CashMove[] = [];
  if (raw && typeof raw === 'object') {
    for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
      const m = parseMove(id, v);
      if (m) out.push(m);
    }
  }
  return out.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

/** Kassa qoldig'iga ta'siri: + kirdi, − chiqdi, 0 — kassaga tegmaydi. */
export function kassaDelta(m: Pick<CashMove, 'kind' | 'amount' | 'source'>): number {
  switch (m.kind) {
    case 'accept':
    case 'income':
    case 'salary_back':
      return m.amount;
    case 'withdraw':
    case 'salary':
      return -m.amount;
    case 'expense':
      return m.source === 'hand' ? 0 : -m.amount;
    case 'expense_back':
      return m.source === 'hand' ? 0 : m.amount;
    case 'collect':
      return 0;
  }
}

/** Xodim qo'lidagi pulga ta'siri. */
export function handDelta(m: Pick<CashMove, 'kind' | 'amount' | 'source'>): number {
  switch (m.kind) {
    case 'collect':
      return m.amount;
    case 'accept':
      return -m.amount;
    case 'expense':
      return m.source === 'hand' ? -m.amount : 0;
    case 'expense_back':
      return m.source === 'hand' ? m.amount : 0;
    default:
      return 0;
  }
}

const addTo = (p: CashPair, method: PayMethod, v: number): CashPair =>
  method === 'naqd' ? { naqd: p.naqd + v, karta: p.karta } : { naqd: p.naqd, karta: p.karta + v };

export interface CashSummary {
  /** Kassaga kirgan (qabul qilingan + qo'lda kirim + qaytgan). */
  inflow: CashPair;
  /** Kassadan chiqqan (chiqim, maosh, olingan). */
  outflow: CashPair;
  /** Xodimlar mijozlardan olgan (hali kassaga kirmagan bo'lishi mumkin). */
  collected: CashPair;
  /** Xodimlar qo'lidagi puldan qilgan chiqim (topshiriladigan puldan). */
  handSpent: CashPair;
}

/** Ilovadagi `CashSummary.of` + qo'ldagi puldan chiqim. */
export function cashSummary(moves: readonly CashMove[]): CashSummary {
  let inflow = ZERO_PAIR;
  let outflow = ZERO_PAIR;
  let collected = ZERO_PAIR;
  let handSpent = ZERO_PAIR;
  for (const m of moves) {
    const d = kassaDelta(m);
    if (d > 0) inflow = addTo(inflow, m.method, d);
    if (d < 0) outflow = addTo(outflow, m.method, -d);
    if (m.kind === 'collect') collected = addTo(collected, m.method, m.amount);
    if (m.source === 'hand') {
      if (m.kind === 'expense') handSpent = addTo(handSpent, m.method, m.amount);
      if (m.kind === 'expense_back') handSpent = addTo(handSpent, m.method, -m.amount);
    }
  }
  return { inflow, outflow, collected, handSpent };
}

/* ------------------------------------------------------------------ */
/* Yozuv yig'uvchi                                                     */
/* ------------------------------------------------------------------ */

const clip = (s: string, max: number) => {
  const t = s.trim();
  return t.length <= max ? t : t.slice(0, max);
};

/** Kim yozmoqda: ega — `{ id: ownerUid, name: 'Boshqaruvchi' }` (ilovadagi `historyName`). */
export interface Actor {
  id: string;
  name: string;
}

export const OWNER_HISTORY_NAME = 'Boshqaruvchi';

export interface MoveInput {
  key: string;
  kind: MoveKind;
  amount: number;
  method: PayMethod;
  source?: CashSource;
  employeeId?: string;
  employeeName?: string;
  byId: string;
  byName: string;
  orderId?: number;
  expenseId?: string;
  paymentId?: string;
  category?: string;
  note?: string;
}

/**
 * Bir nechta kassa harakatini BITTA yozuvga yig'adi (ilovadagi
 * `CashBatch`). Bir qoldiq yo'liga bir necha harakat tegsa — masalan
 * chiqim tahririda eskisi qaytib, yangisi yozilsa — o'zgarishlar
 * jamlanadi: bitta `update` da bir kalit ikki marta bo'la olmaydi.
 */
export class CashBatch {
  private readonly movesMap = new Map<string, Record<string, unknown>>();
  private readonly deltaMap = new Map<string, number>();
  private readonly names = new Map<string, string>();

  move(input: MoveInput): void {
    if (!Number.isFinite(input.amount) || input.amount <= 0) return;
    const value = Math.round(input.amount);
    if (value <= 0) return;
    const employeeId = input.employeeId ?? '';
    const employeeName = input.employeeName ?? '';
    const record: Record<string, unknown> = {
      at: SERVER_TIME,
      kind: input.kind,
      amount: value,
      method: input.method,
    };
    if (input.source) record.source = input.source;
    if (employeeId) record.employeeId = employeeId;
    if (employeeName.trim()) record.employeeName = clip(employeeName, 120);
    record.byId = input.byId;
    record.byName = clip(input.byName ? input.byName : 'Xodim', 120);
    if (input.orderId !== undefined) record.orderId = input.orderId;
    if (input.expenseId) record.expenseId = clip(input.expenseId, 64);
    if (input.paymentId) record.paymentId = clip(input.paymentId, 64);
    if (input.category?.trim()) record.category = clip(input.category, 60);
    if (input.note?.trim()) record.note = clip(input.note, 300);
    this.movesMap.set(input.key, record);

    const shape = { kind: input.kind, amount: value, ...(input.source ? { source: input.source } : {}) };
    this.add(`cash_balance/kassa/${input.method}`, kassaDelta(shape));
    if (employeeId) {
      const hand = handDelta(shape);
      this.add(`cash_balance/hand/${employeeId}/${input.method}`, hand);
      if (hand !== 0 && employeeName.trim()) {
        this.names.set(`cash_balance/hand/${employeeId}/name`, clip(employeeName, 120));
      }
    }
  }

  private add(path: string, delta: number): void {
    if (delta === 0) return;
    const next = (this.deltaMap.get(path) ?? 0) + delta;
    if (next === 0) this.deltaMap.delete(path);
    else this.deltaMap.set(path, next);
  }

  get isEmpty(): boolean {
    return this.movesMap.size === 0;
  }

  /** Sinov uchun: qoldiq yo'li → o'zgarish. */
  get deltas(): ReadonlyMap<string, number> {
    return this.deltaMap;
  }

  toUpdate(): Updates {
    const out: Updates = {};
    for (const [key, record] of this.movesMap) out[`cash_moves/${key}`] = record;
    for (const [path, delta] of this.deltaMap) out[path] = increment(delta);
    for (const [path, name] of this.names) out[path] = name;
    return out;
  }
}

/** Yangi (push) kalit: `path` — biznes ildiziga nisbatan to'plam. */
export type NewKey = (path: 'cash_moves' | 'expenses' | 'payroll_payments' | 'payroll_adjustments') => string;

/* ------------------------------------------------------------------ */
/* Amallar                                                             */
/* ------------------------------------------------------------------ */

/**
 * Xodim qo'lidagi pulni kassaga qabul qilish — naqd va karta alohida
 * (kassada ham ular alohida turadi). Qisman qabul qilish mumkin: qolgani
 * xodim qo'lida qoladi.
 */
export function acceptUpdate(input: {
  employeeId: string;
  employeeName: string;
  amount: CashPair;
  actor: Actor;
  newKey: NewKey;
}): Updates {
  const batch = new CashBatch();
  for (const method of ['naqd', 'karta'] as const) {
    const value = input.amount[method];
    if (!(value > 0)) continue;
    batch.move({
      key: input.newKey('cash_moves'),
      kind: 'accept',
      amount: value,
      method,
      employeeId: input.employeeId,
      employeeName: input.employeeName,
      byId: input.actor.id,
      byName: input.actor.name,
    });
  }
  return batch.toUpdate();
}

/** Qo'lda kirim yoki kassadan pul olish (xarajat emas). */
export function manualUpdate(input: {
  income: boolean;
  amount: number;
  method: PayMethod;
  note: string;
  actor: Actor;
  newKey: NewKey;
}): Updates {
  const batch = new CashBatch();
  batch.move({
    key: input.newKey('cash_moves'),
    kind: input.income ? 'income' : 'withdraw',
    amount: input.amount,
    method: input.method,
    source: 'kassa',
    byId: input.actor.id,
    byName: input.actor.name,
    note: input.note,
  });
  return batch.toUpdate();
}

/** Chiqim pulining manbai va kimniki (ilovadagi `ExpenseMoney`). */
export interface ExpenseMoney {
  source: ExpenseSource;
  method: PayMethod;
  /** `hand` da — kimning qo'lidagi pul. */
  employeeId?: string;
  employeeName?: string;
}

export interface ExpenseInput {
  title: string;
  amount: number;
  spentAt: number;
  note: string;
  category?: ExpenseCategory;
}

function spend(
  batch: CashBatch,
  o: {
    back: boolean;
    expenseId: string;
    amount: number;
    money: ExpenseMoney;
    category: string;
    actor: Actor;
    note: string;
    newKey: NewKey;
  },
): void {
  const source: CashSource | null = o.money.source === 'kassa' ? 'kassa' : o.money.source === 'hand' ? 'hand' : null;
  if (!source) return;
  batch.move({
    key: o.newKey('cash_moves'),
    kind: o.back ? 'expense_back' : 'expense',
    amount: o.amount,
    method: o.money.method,
    source,
    employeeId: source === 'hand' ? (o.money.employeeId ?? '') : '',
    employeeName: source === 'hand' ? (o.money.employeeName ?? '') : '',
    byId: o.actor.id,
    byName: o.actor.name,
    expenseId: o.expenseId,
    category: o.category,
    note: o.note,
  });
}

/**
 * Yangi chiqim. Kassa yoqilgan bo'lsa (`cashEnabled` — qoidalar
 * joylangan) va pul shaxsiy bo'lmasa — kassa jurnali va qoldiq ham shu
 * yozuvda.
 */
export function expenseAddUpdate(input: {
  key: string;
  expense: ExpenseInput;
  money?: ExpenseMoney;
  cashEnabled: boolean;
  actor: Actor;
  newKey: NewKey;
}): Updates {
  const { expense: e, money: m } = input;
  const batch = new CashBatch();
  const cashOn = input.cashEnabled && !!m && m.source !== 'personal';
  if (cashOn && m) {
    spend(batch, {
      back: false,
      expenseId: input.key,
      amount: e.amount,
      money: m,
      category: e.category?.name ?? '',
      actor: input.actor,
      note: e.title,
      newKey: input.newKey,
    });
  }
  const record: Record<string, unknown> = {
    title: e.title.trim(),
    amount: e.amount,
    spentAt: e.spentAt,
    note: e.note.trim(),
    createdBy: input.actor.id,
    createdByName: input.actor.name,
    createdAt: SERVER_TIME,
  };
  if (e.category) {
    record.categoryId = e.category.id;
    record.categoryName = e.category.name;
  }
  if (m) {
    record.source = m.source;
    record.method = m.method;
    if (m.source === 'hand') {
      record.employeeId = m.employeeId ?? '';
      record.employeeName = m.employeeName ?? '';
    }
  }
  if (cashOn && !batch.isEmpty) record.cash = true;
  return { [`expenses/${input.key}`]: record, ...batch.toUpdate() };
}

/**
 * Tahrirda pul manbai O'ZGARMAYDI — farq o'sha joyning o'zida tuzatiladi
 * (ilovadagi `_editMoney`). Kassa joriy etilishidan oldingi chiqim pulga
 * umuman ta'sir qilmaydi.
 */
export function editMoneyOf(before: Expense, cashEnabled: boolean): ExpenseMoney | undefined {
  if (!cashEnabled || !before.source || !before.method) return undefined;
  return {
    source: before.source,
    method: before.method,
    employeeId: before.employeeId,
    employeeName: before.employeeName,
  };
}

/**
 * Chiqimni tahrirlash: pul harakati bo'lgan bo'lsa — eskisi joyiga
 * qaytadi, yangisi yoziladi (bitta yozuvda; bir qoldiq yo'liga tushgan
 * o'zgarishlar jamlanadi).
 */
export function expenseEditUpdate(input: {
  before: Expense;
  expense: ExpenseInput;
  cashEnabled: boolean;
  actor: Actor;
  newKey: NewKey;
}): Updates {
  const { before, expense: e } = input;
  const money = editMoneyOf(before, input.cashEnabled);
  const batch = new CashBatch();
  if (before.cash && before.source && before.method) {
    spend(batch, {
      back: true,
      expenseId: before.id,
      amount: before.amount,
      money: { source: before.source, method: before.method, employeeId: before.employeeId, employeeName: before.employeeName },
      category: before.categoryName,
      actor: input.actor,
      note: `Tahrir: ${before.title}`,
      newKey: input.newKey,
    });
  }
  const cashOn = input.cashEnabled && !!money && money.source !== 'personal' && e.amount > 0;
  if (cashOn && money) {
    spend(batch, {
      back: false,
      expenseId: before.id,
      amount: e.amount,
      money,
      category: e.category?.name ?? before.categoryName,
      actor: input.actor,
      note: e.title,
      newKey: input.newKey,
    });
  }
  const id = before.id;
  const out: Updates = {
    [`expenses/${id}/title`]: e.title.trim(),
    [`expenses/${id}/amount`]: e.amount,
    [`expenses/${id}/spentAt`]: e.spentAt,
    [`expenses/${id}/note`]: e.note.trim(),
  };
  if (e.category) {
    out[`expenses/${id}/categoryId`] = e.category.id;
    out[`expenses/${id}/categoryName`] = e.category.name;
  }
  if (money) {
    out[`expenses/${id}/source`] = money.source;
    out[`expenses/${id}/method`] = money.method;
    out[`expenses/${id}/employeeId`] = money.source === 'hand' ? (money.employeeId ?? '') : null;
    out[`expenses/${id}/employeeName`] = money.source === 'hand' ? (money.employeeName ?? '') : null;
  }
  out[`expenses/${id}/cash`] = cashOn ? true : null;
  return { ...out, ...batch.toUpdate() };
}

/** Chiqimni o'chirish: pul harakati bo'lgan bo'lsa — pul joyiga qaytadi. */
export function expenseDeleteUpdate(input: { expense: Expense; actor: Actor; newKey: NewKey }): Updates {
  const e = input.expense;
  const batch = new CashBatch();
  if (e.cash && e.source && e.method) {
    spend(batch, {
      back: true,
      expenseId: e.id,
      amount: e.amount,
      money: { source: e.source, method: e.method, employeeId: e.employeeId, employeeName: e.employeeName },
      category: e.categoryName,
      actor: input.actor,
      note: `O'chirildi: ${e.title}`,
      newKey: input.newKey,
    });
  }
  return { [`expenses/${e.id}`]: null, ...batch.toUpdate() };
}

/**
 * Chiqimni kabinetdan tahrirlash/o'chirish mumkinmi. Pulga ta'sir
 * qilgan chiqim (kassa jurnalida bor) kassa ochilmagan bo'lsa
 * o'zgartirilmaydi — aks holda pul joyiga qaytmay qolardi.
 */
export function canChangeExpense(e: Expense, cashEnabled: boolean): boolean {
  return cashEnabled || !e.cash;
}

/* ------------------------------------------------------------------ */
/* Push kalit                                                          */
/* ------------------------------------------------------------------ */

const PUSH_CHARS = '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';

/**
 * Firebase push kaliti (20 belgi: 8 — vaqt, 12 — tasodif). Vaqt bo'yicha
 * tartiblanadi. Haqiqiy manbada SDK o'zinikini beradi — bu xotiradagi
 * manba va sinov uchun.
 */
export function makePushIdGenerator(random: () => number = Math.random): (now: number) => string {
  let lastTime = 0;
  let lastRand: number[] = [];
  return (now: number) => {
    const duplicate = now === lastTime;
    lastTime = now;
    const ts: string[] = [];
    let t = now;
    for (let i = 7; i >= 0; i--) {
      ts[i] = PUSH_CHARS.charAt(t % 64);
      t = Math.floor(t / 64);
    }
    if (!duplicate) {
      lastRand = Array.from({ length: 12 }, () => Math.floor(random() * 64));
    } else {
      let i = 11;
      for (; i >= 0 && lastRand[i] === 63; i--) lastRand[i] = 0;
      if (i >= 0) lastRand[i] = (lastRand[i] ?? 0) + 1;
    }
    return ts.join('') + lastRand.map((n) => PUSH_CHARS.charAt(n)).join('');
  };
}
