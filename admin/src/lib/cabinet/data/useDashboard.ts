import { useMemo } from 'react';

import {
  debtSummary,
  type DebtSummary,
  expenseSummary,
  type ExpenseSummary,
  financeSummary,
  type FinanceInput,
  type FinanceSummary,
  kassaSummary,
  type KassaSummary,
  pieceRows,
  type PieceRow,
  salesSummary,
  type SalesSummary,
  teamSummary,
  type TeamSummary,
  trendSeries,
  type TrendPoint,
  workSummary,
  type WorkSummary,
} from '../dashboard';
import { paymentRows, type PaymentRow, reportKpis, type ReportKpis } from '../finance';
import { DEFAULT_POLICIES, type Employee, type Order } from '../model';
import { tallyByEmployee } from '../tally';
import { comparisonPeriod, dayKeyOf, extraWindow, type Period, periodEnd, periodReachesNow } from '../time';
import {
  ACTIVE_LIMIT,
  combine,
  type Slot,
  useActiveOrders,
  useCash,
  useCategories,
  useDebtors,
  useEmployees,
  useExpensesIn,
  useHistoryIn,
  useMergedDays,
  useMergedList,
  useOrdersIn,
  usePolicies,
  useProducts,
  useStaff,
  useWorkDaysIn,
  type WorkDays,
} from './queries';
import { useCabinetData } from './store';

export interface Block<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  /** Baza qoidalari bu ma'lumotni hali ochmagan (xato emas). */
  unavailable?: boolean;
}

/** Hisobot uchun davrdagi xom ro'yxatlar. */
export interface PeriodLists {
  /** Davrda topshirilgan buyurtmalar. */
  delivered: Order[];
  /** Davrda qabul qilingan buyurtmalar. */
  created: Order[];
  /** Davr kunlaridagi ish; `null` — ish hisobi bazada hali ochilmagan. */
  workDays: WorkDays | null;
}

export interface Dashboard {
  period: Period;
  compare: Period;
  now: number;
  finance: Block<FinanceSummary> & { compareReady: boolean };
  trend: Block<TrendPoint[]>;
  payments: Block<PaymentRow[]>;
  kpis: Block<ReportKpis> & { previous: ReportKpis | null };
  sales: Block<SalesSummary>;
  work: Block<WorkSummary> & { workUnavailable: boolean };
  team: Block<TeamSummary> & { workUnavailable: boolean };
  /** Ishbayi xodimlar kesimida (maosh o'qilmasa — `unavailable`). */
  piece: Block<PieceRow[]>;
  expenses: Block<ExpenseSummary>;
  kassa: Block<KassaSummary>;
  debts: Block<DebtSummary>;
  /** Hisobot uchun xom ro'yxatlar (faqat davrniki). */
  lists: Block<PeriodLists>;
  employees: Employee[];
  /** Asosiy ma'lumotga umuman ruxsat yo'q — sahifa ogohlantiradi. */
  denied: boolean;
}

/**
 * Bosh sahifadan boshqa sahifalar (Hisobotlar) uchun — keraksiz so'rovlar
 * bazaga umuman yuborilmaydi (Firebase trafigi tejaladi).
 */
export interface DashboardOptions {
  /**
   * Taqqoslash oynasi — oldingi davr (o'sish/kamayish foizlari va bitta
   * kun tanlanganda 14 kunlik grafik uchun). Oyda bu yana bir oylik
   * buyurtmalar degani. Hisobotga kerak emas.
   */
  compare?: boolean;
  /** Hozir ishdagi buyurtmalar (500 tagacha) — "Ish holati" bloki uchun. */
  active?: boolean;
}

const orderId = (o: Order) => o.id;
const keyOf = (x: { key: string }) => x.key;
const idOf = (x: { id: string }) => x.id;

/**
 * `useMemo` bog'liqliklari — bo'laklarning O'ZI emas (ular har renderda
 * yangi obyekt), ichidagi barqaror qiymatlar. Bog'liqlik qo'lda
 * tanlanmaydi: biror maydonni unutib, eskirgan raqam ko'rsatish xavfi yo'q.
 */
function sig(...slots: Slot<unknown>[]): unknown[] {
  return slots.flatMap((s) => [s.data, s.loading, s.error, s.unavailable]);
}

const pending = <T,>(): Block<T> => ({ data: null, loading: true, error: null });
const failed = <T,>(error: string): Block<T> => ({ data: null, loading: false, error });

/**
 * Bosh sahifa ma'lumoti — davr uchun.
 *
 * Ikki oyna: davrning o'zi va undan oldingi qo'shimcha oyna (taqqoslash
 * va 14 kunlik grafik uchun). Ular kesishmaydi, shuning uchun joriy
 * raqamlar qo'shimcha oynani kutmaydi — o'sish/kamayish keyinroq
 * qo'shiladi.
 */
export function useDashboard(period: Period, now: number, options: DashboardOptions = {}): Dashboard {
  const { ownerUid } = useCabinetData();
  const withCompare = options.compare !== false;
  const withActive = options.active !== false;
  const extra = useMemo(() => (withCompare ? extraWindow(period, now) : null), [period, now, withCompare]);
  const compare = useMemo(() => comparisonPeriod(period, now), [period, now]);
  const live = periodReachesNow(period, now);

  const deliveredMain = useOrdersIn('deliveredAt', period);
  const deliveredExtra = useOrdersIn('deliveredAt', extra);
  const historyMain = useHistoryIn(period);
  const historyExtra = useHistoryIn(extra);
  const expensesMain = useExpensesIn(period);
  const expensesExtra = useExpensesIn(extra);
  const workMain = useWorkDaysIn(period);
  const workExtra = useWorkDaysIn(extra);
  const created = useOrdersIn('createdAt', period);
  const picked = useOrdersIn('pickedUpAt', period);
  const active = useActiveOrders(live && withActive);
  const debtors = useDebtors();
  const employees = useEmployees();
  const products = useProducts();
  const policies = usePolicies();
  const categories = useCategories();
  const staff = useStaff();
  const cash = useCash();

  const delivered = useMergedList(deliveredMain, deliveredExtra, orderId);
  const history = useMergedList(historyMain, historyExtra, keyOf);
  const expenses = useMergedList(expensesMain, expensesExtra, idOf);
  const workDays = useMergedDays(workMain, workExtra);

  const employeeList = useMemo(() => employees.data ?? [], [employees.data]);
  // Ish hisobi yoki maosh sozlamasi o'qilmasa — ishbayi hisoblanmaydi
  // (0 emas, "noma'lum": sahifa buni alohida aytadi).
  const workUnavailable = workMain.unavailable;
  const staffMap = staff.unavailable || workUnavailable ? null : (staff.data ?? null);
  const work = workUnavailable ? EMPTY_DAYS : workDays;

  const financeInput = useMemo(
    (): FinanceInput => ({
      period,
      now,
      delivered: delivered.all,
      history: history.all,
      expenses: expenses.all,
      workDays: work,
      staff: staffMap,
      employees: employeeList,
    }),
    [period, now, delivered.all, history.all, expenses.all, work, staffMap, employeeList],
  );

  const finance = useMemo((): Dashboard['finance'] => {
    const error = combine(deliveredMain, historyMain, expensesMain, employees).error;
    if (error) return { ...failed<FinanceSummary>(error), compareReady: false };
    if (combine(deliveredMain, historyMain, expensesMain, employees, staff, workMain).loading) {
      return { ...pending<FinanceSummary>(), compareReady: false };
    }
    const ex = combine(deliveredExtra, historyExtra, expensesExtra, workExtra);
    return { data: financeSummary(financeInput), loading: false, error: null, compareReady: withCompare && !ex.loading && !ex.error };
  }, [financeInput, withCompare, ...sig(deliveredMain, historyMain, expensesMain, employees, staff, workMain, deliveredExtra, historyExtra, expensesExtra, workExtra)]);

  const trend = useMemo((): Block<TrendPoint[]> => {
    // Bitta kun tanlanganda grafik 14 kunni ko'rsatadi — qo'shimcha oyna shart.
    const parts = period.kind === 'day'
      ? [deliveredMain, historyMain, expensesMain, deliveredExtra, historyExtra, expensesExtra]
      : [deliveredMain, historyMain, expensesMain];
    const s = combine(...parts);
    if (s.error) return failed(s.error);
    if (s.loading || combine(employees, staff, workMain, ...(period.kind === 'day' ? [workExtra] : [])).loading) return pending();
    return { data: trendSeries(financeInput), loading: false, error: null };
  }, [financeInput, ...sig(deliveredMain, historyMain, expensesMain, deliveredExtra, historyExtra, expensesExtra, employees, staff, workMain, workExtra)]);

  const orderNames = useMemo(() => {
    const m = new Map<number, string>();
    for (const o of [...delivered.all, ...(created.data ?? []), ...(debtors.data ?? [])]) m.set(o.id, o.customerName);
    return m;
  }, [delivered.all, created.data, debtors.data]);

  const payments = useMemo((): Block<PaymentRow[]> => {
    const s = combine(deliveredMain, historyMain);
    if (s.error) return failed(s.error);
    if (s.loading) return pending();
    return {
      data: paymentRows(delivered.current, history.current, period.from, periodEnd(period), (id) => orderNames.get(id) ?? ''),
      loading: false,
      error: null,
    };
  }, [delivered.current, history.current, period, orderNames, ...sig(deliveredMain, historyMain)]);

  const kpis = useMemo((): Dashboard['kpis'] => {
    const s = combine(deliveredMain, created);
    if (s.error) return { ...failed<ReportKpis>(s.error), previous: null };
    if (s.loading) return { ...pending<ReportKpis>(), previous: null };
    // Takrorsiz birlashma: davrda qabul qilinib, keyinroq topshirilgan
    // buyurtma ham "qabul qilindi" soniga kiradi.
    const byId = new Map<number, Order>();
    for (const o of [...delivered.all, ...(created.data ?? [])]) byId.set(o.id, o);
    const merged = [...byId.values()];
    return {
      data: reportKpis(merged, period.from, periodEnd(period)),
      loading: false,
      error: null,
      previous: !withCompare || deliveredExtra.loading || deliveredExtra.error ? null : reportKpis(delivered.all, compare.from, periodEnd(compare)),
    };
  }, [delivered.all, period, compare, withCompare, ...sig(deliveredMain, created, deliveredExtra)]);

  const sales = useMemo((): Block<SalesSummary> => {
    const s = combine(created, picked, products);
    if (s.error) return failed(s.error);
    if (s.loading) return pending();
    return {
      data: salesSummary({ period, created: created.data ?? [], picked: picked.data ?? [], products: products.data ?? new Map() }),
      loading: false,
      error: null,
    };
  }, [period, ...sig(created, picked, products)]);

  const workBlock = useMemo((): Dashboard['work'] => {
    const s = combine(deliveredMain, active, policies, workMain);
    if (s.error) return { ...failed<WorkSummary>(s.error), workUnavailable };
    if (s.loading) return { ...pending<WorkSummary>(), workUnavailable };
    return {
      data: workSummary({
        period,
        now,
        workDays: work,
        active: live && withActive ? (active.data ?? []) : null,
        activeLimit: ACTIVE_LIMIT,
        delivered: delivered.current,
        policies: policies.data ?? DEFAULT_POLICIES,
      }),
      loading: false,
      error: null,
      workUnavailable,
    };
  }, [period, now, work, live, withActive, delivered.current, workUnavailable, ...sig(deliveredMain, active, policies, workMain)]);

  const team = useMemo((): Dashboard['team'] => {
    const s = combine(deliveredMain, employees, workMain, picked, created);
    if (s.error) return { ...failed<TeamSummary>(s.error), workUnavailable };
    if (s.loading || cash.loading || staff.loading) return { ...pending<TeamSummary>(), workUnavailable };
    return {
      data: teamSummary({
        period,
        workDays: work,
        employees: employeeList,
        delivered: delivered.current,
        brought: sales.data?.brought ?? [],
        cash: cash.unavailable ? null : (cash.data ?? null),
        staff: staff.unavailable ? null : (staff.data ?? new Map()),
        ownerUid,
      }),
      loading: false,
      error: null,
      workUnavailable,
    };
  }, [period, work, employeeList, delivered.current, sales.data, ownerUid, workUnavailable, ...sig(deliveredMain, employees, workMain, picked, created, cash, staff)]);

  const piece = useMemo((): Block<PieceRow[]> => {
    if (workUnavailable || staff.unavailable) return { data: null, loading: false, error: null, unavailable: true };
    const s = combine(workMain, staff, employees);
    if (s.error) return failed(s.error);
    if (s.loading) return pending();
    return {
      data: pieceRows({
        team: tallyByEmployee(work, dayKeyOf(period.from), dayKeyOf(period.to)),
        staff: staff.data ?? new Map(),
        employees: employeeList,
        ownerUid,
      }),
      loading: false,
      error: null,
    };
  }, [work, period, employeeList, ownerUid, workUnavailable, ...sig(workMain, staff, employees)]);

  const expenseBlock = useMemo((): Block<ExpenseSummary> => {
    const s = combine(expensesMain, categories);
    if (s.error) return failed(s.error);
    if (s.loading) return pending();
    return { data: expenseSummary(period, expenses.current, categories.data ?? []), loading: false, error: null };
  }, [period, expenses.current, ...sig(expensesMain, categories)]);

  const kassa = useMemo((): Block<KassaSummary> => {
    if (cash.unavailable) return { data: null, loading: false, error: null, unavailable: true };
    const s = combine(cash, employees);
    if (s.error) return failed(s.error);
    if (s.loading || !cash.data) return pending();
    return { data: kassaSummary(cash.data, employeeList, ownerUid), loading: false, error: null };
  }, [employeeList, ownerUid, ...sig(cash, employees)]);

  const debts = useMemo((): Block<DebtSummary> => {
    if (debtors.error) return failed(debtors.error);
    if (debtors.loading) return pending();
    return { data: debtSummary(debtors.data ?? []), loading: false, error: null };
  }, [...sig(debtors)]);

  const lists = useMemo((): Block<PeriodLists> => {
    const s = combine(deliveredMain, created, workMain);
    if (s.error) return failed(s.error);
    if (s.loading) return pending();
    return {
      data: { delivered: delivered.current, created: created.data ?? [], workDays: workUnavailable ? null : (workMain.data ?? EMPTY_DAYS) },
      loading: false,
      error: null,
    };
  }, [delivered.current, workUnavailable, ...sig(deliveredMain, created, workMain)]);

  return {
    period,
    compare,
    now,
    finance,
    trend,
    payments,
    kpis,
    sales,
    work: workBlock,
    team,
    piece,
    expenses: expenseBlock,
    kassa,
    debts,
    lists,
    employees: employeeList,
    denied: deliveredMain.unavailable || created.unavailable || employees.unavailable,
  };
}

const EMPTY_DAYS: WorkDays = new Map();
