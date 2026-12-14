/**
 * Kabinet so'rovlari — ilovadagi `OrderService`, `ExpenseService`,
 * `PayrollService`, `CashService` dagi AYNAN o'sha so'rovlar (bir xil
 * indekslar, bir xil chegaralar).
 */
import { useMemo } from 'react';

import {
  type CashBalance,
  type Employee,
  type Expense,
  type ExpenseCategory,
  type HistoryEntry,
  listOf,
  type Order,
  parseCashBalance,
  parseCategories,
  parseEmployee,
  parseExpense,
  parseHistory,
  parseOrder,
  parsePolicies,
  parseStaffPay,
  type Policies,
  type StaffPay,
  asMap,
} from '../model';
import { type CashMove, parseMoves } from '../cash';
import { parseAdjustments, parseCloses, parsePayments, parseRates } from '../payroll';
import { parseWorkDays, type WorkTally } from '../tally';
import { dayKeyOf, type Period, periodEnd } from '../time';
import { describeError, type QuerySpec } from './source';
import { type Live, useLive } from './store';

/** Faol buyurtmalar chegarasi — ilovadagi `_activeLimit`. */
export const ACTIVE_LIMIT = 500;

export type WorkDays = Map<string, Map<string, WorkTally>>;

/* ------------------------------------------------------------------ */
/* O'quvchilar                                                         */
/* ------------------------------------------------------------------ */

export const parseOrders = (raw: unknown): Order[] => listOf(raw, parseOrder);
export const parseHistoryList = (raw: unknown): HistoryEntry[] => listOf(raw, parseHistory);
export const parseExpenses = (raw: unknown): Expense[] => listOf(raw, parseExpense);
export const parseEmployees = (raw: unknown): Employee[] => listOf(raw, parseEmployee);

export function parseProducts(raw: unknown): Map<string, string> {
  const out = new Map<string, string>();
  for (const [id, v] of Object.entries(asMap(raw))) {
    const name = asMap(v).name;
    if (typeof name === 'string' && name.trim()) out.set(id, name.trim());
  }
  return out;
}

export function parseStaff(raw: unknown): Map<string, StaffPay> {
  const out = new Map<string, StaffPay>();
  for (const [id, v] of Object.entries(asMap(raw))) {
    if (v && typeof v === 'object') out.set(id, parseStaffPay(v));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* So'rov shakllari                                                    */
/* ------------------------------------------------------------------ */

export function byChild(path: string, child: string, from: number, to: number): QuerySpec {
  return { path, orderByChild: child, startAt: from, endAt: to };
}

export function workDaysSpec(from: number, to: number): QuerySpec {
  return { path: 'work_days', orderByKey: true, startAt: dayKeyOf(from), endAt: dayKeyOf(to) };
}

export const SPEC = {
  employees: { path: 'employees' } as QuerySpec,
  products: { path: 'products' } as QuerySpec,
  policies: { path: 'settings/policies' } as QuerySpec,
  categories: { path: 'settings/expense_categories' } as QuerySpec,
  staff: { path: 'payroll_staff' } as QuerySpec,
  cash: { path: 'cash_balance' } as QuerySpec,
  active: { path: 'orders', orderByChild: 'active', equalTo: true, limitToLast: ACTIVE_LIMIT } as QuerySpec,
  debtors: { path: 'orders', orderByChild: 'debtAmount', startAt: 0.01 } as QuerySpec,
  closes: { path: 'payroll_closed' } as QuerySpec,
  rates: { path: 'payroll_rates' } as QuerySpec,
};

/* ------------------------------------------------------------------ */
/* Holat                                                               */
/* ------------------------------------------------------------------ */

/**
 * Ixtiyoriy ma'lumot holati. `unavailable` — baza qoidalari bu yo'lni
 * hali ochmagan (masalan, kassa qoidalari joylanmagan): bu XATO emas,
 * blok "hali yoqilmagan" deb ko'rsatiladi.
 */
export interface Slot<T> {
  data: T | undefined;
  loading: boolean;
  unavailable: boolean;
  error: string | null;
}

export function slot<T>(live: Live<T>): Slot<T> {
  if (live.error) {
    const d = describeError(live.error);
    return { data: live.data, loading: false, unavailable: d.permission, error: d.permission ? null : d.message };
  }
  return { data: live.data, loading: live.loading, unavailable: false, error: null };
}

/** Bir nechta bo'lak: hammasi kelguncha `loading`; birinchi xato. */
export function combine(...slots: Slot<unknown>[]): { loading: boolean; error: string | null; unavailable: boolean } {
  return {
    loading: slots.some((s) => s.loading),
    error: slots.find((s) => s.error)?.error ?? null,
    unavailable: slots.some((s) => s.unavailable),
  };
}

/* ------------------------------------------------------------------ */
/* Hooklar                                                             */
/* ------------------------------------------------------------------ */

export const useEmployees = () => slot(useLive(SPEC.employees, parseEmployees));
export const useProducts = () => slot(useLive(SPEC.products, parseProducts));
export const usePolicies = () => slot(useLive(SPEC.policies, parsePolicies));
export const useCategories = () => slot(useLive(SPEC.categories, parseCategories));
export const useStaff = () => slot(useLive(SPEC.staff, parseStaff));
export const useCash = () => slot(useLive(SPEC.cash, parseCashBalance));
export const useDebtors = (enabled = true) => slot(useLive(enabled ? SPEC.debtors : null, parseOrders));
export function useActiveOrders(enabled = true) {
  return slot(useLive(enabled ? SPEC.active : null, parseOrders));
}

/** Davr bo'yicha buyurtmalar — `createdAt`, `deliveredAt` yoki `pickedUpAt`. */
export function useOrdersIn(field: 'createdAt' | 'deliveredAt' | 'pickedUpAt', p: Period | null) {
  return slot(useLive(p ? byChild('orders', field, p.from, periodEnd(p)) : null, parseOrders));
}

export function useHistoryIn(p: Period | null) {
  return slot(useLive(p ? byChild('order_history', 'at', p.from, periodEnd(p)) : null, parseHistoryList));
}

export function useExpensesIn(p: Period | null) {
  return slot(useLive(p ? byChild('expenses', 'spentAt', p.from, periodEnd(p)) : null, parseExpenses));
}

export function useWorkDaysIn(p: Period | null) {
  return slot(useLive(p ? workDaysSpec(p.from, p.to) : null, parseWorkDays));
}

/** Davrdagi kassa harakatlari — `at` indeksi bilan (ilovadagi `streamMoves`). */
export function useMovesIn(p: Period | null) {
  return slot(useLive(p ? byChild('cash_moves', 'at', p.from, periodEnd(p)) : null, parseMoves));
}

/* ------------------------------------------------------------------ */
/* Buyurtmalar ro'yxati — faqat kerakli yozuvlar                        */
/* ------------------------------------------------------------------ */

/** Mijozning buyurtmalari — ilovadagi `ordersOfCustomer` chegarasi bilan. */
export const CUSTOMER_ORDERS_LIMIT = 50;

const parseOne = (id: number) => (raw: unknown): Order | null =>
  raw && typeof raw === 'object' ? parseOrder(String(id), raw as Record<string, unknown>) : null;

/** Bitta buyurtma raqami bo'yicha — bazadan faqat SHU yozuv o'qiladi. */
export function useOrder(id: number | null) {
  // `parse` id'ga bog'liq — kalit (yo'l) o'zgarganda yangisi olinadi.
  const parse = useMemo(() => parseOne(id ?? 0), [id]);
  return slot(useLive(id && id > 0 ? { path: `orders/${id}` } : null, parse));
}

/** To'liq telefon bo'yicha (`customerPhone` indeksi) — faqat shu mijozning buyurtmalari. */
export function useOrdersByPhone(phone: string | null) {
  return slot(
    useLive(
      phone ? { path: 'orders', orderByChild: 'customerPhone', equalTo: phone, limitToLast: CUSTOMER_ORDERS_LIMIT } : null,
      parseOrders,
    ),
  );
}

/** Bitta buyurtmaning tarixi — faqat karta ochilganda (`orderId` indeksi). */
export function useOrderHistory(id: number | null) {
  return slot(useLive(id && id > 0 ? { path: 'order_history', orderByChild: 'orderId', equalTo: id } : null, parseHistoryList));
}

/** Bir xodim bilan bog'liq oxirgi harakatlar (ilovadagi `streamEmployeeMoves`). */
export const EMPLOYEE_MOVES_LIMIT = 60;

export function useEmployeeMoves(employeeId: string | null) {
  return slot(
    useLive(
      employeeId ? { path: 'cash_moves', orderByChild: 'employeeId', equalTo: employeeId, limitToLast: EMPLOYEE_MOVES_LIMIT } : null,
      parseMoves,
    ),
  );
}

/* ------------------------------------------------------------------ */
/* Maosh (ilovadagi `PayrollService` so'rovlari)                       */
/* ------------------------------------------------------------------ */

/** Oy hisobidan berilgan avans va oyliklar — `month` indeksi bilan. */
export function usePayments(month: string | null) {
  return slot(useLive(month ? { path: 'payroll_payments', orderByChild: 'month', equalTo: month } : null, parsePayments));
}

/** Oyning bonus, mukofot va jarimalari. */
export function useAdjustments(month: string | null) {
  return slot(useLive(month ? { path: 'payroll_adjustments', orderByChild: 'month', equalTo: month } : null, parseAdjustments));
}

/** Barcha yopilgan oylar (oylar × xodimlar — kichik tugun). */
export const useCloses = () => slot(useLive(SPEC.closes, parseCloses));
export const useRates = () => slot(useLive(SPEC.rates, parseRates));

/* ------------------------------------------------------------------ */
/* Ikki oynani birlashtirish                                           */
/* ------------------------------------------------------------------ */

/** Davr + qo'shimcha oyna: ro'yxatlar birlashtiriladi (takror kalit bir marta). */
export function useMergedList<T>(
  main: Slot<T[]>,
  extra: Slot<T[]> | null,
  keyOf: (x: T) => string | number,
): { all: T[]; current: T[]; ready: boolean; extraReady: boolean } {
  return useMemo(() => {
    const current = main.data ?? [];
    if (!extra?.data) return { all: current, current, ready: main.data !== undefined, extraReady: extra === null };
    const seen = new Set(current.map(keyOf));
    const all = [...current, ...extra.data.filter((x) => !seen.has(keyOf(x)))];
    return { all, current, ready: main.data !== undefined, extraReady: true };
    // `keyOf` — modul darajasidagi o'zgarmas funksiya, bog'liqlik emas.
  }, [main.data, extra?.data, extra === null]);
}

export function useMergedDays(main: Slot<WorkDays>, extra: Slot<WorkDays> | null): WorkDays {
  return useMemo(() => {
    const out: WorkDays = new Map(main.data ?? []);
    for (const [k, v] of extra?.data ?? []) if (!out.has(k)) out.set(k, v);
    return out;
  }, [main.data, extra?.data]);
}

export type { CashBalance, CashMove, Employee, Expense, ExpenseCategory, HistoryEntry, Order, Policies, StaffPay };
