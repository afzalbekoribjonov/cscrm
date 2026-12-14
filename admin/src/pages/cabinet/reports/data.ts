import { useCallback, useMemo } from 'react';

import { useMovesIn } from '@/lib/cabinet/data/queries';
import { useCabinetData } from '@/lib/cabinet/data/store';
import { type Dashboard, type DashboardOptions, useDashboard } from '@/lib/cabinet/data/useDashboard';
import {
  assembleReport,
  buildSection,
  payrollMonthOf,
  REPORT_IDS,
  REPORT_META,
  type ReportDoc,
  type ReportId,
  type ReportInput,
  type ReportSection,
} from '@/lib/cabinet/report';
import type { Period } from '@/lib/cabinet/time';

import { usePayrollMonth } from '../payroll/data';

/** Bo'lim holati: tayyor, yuklanmoqda, xato yoki bazada hali yoqilmagan. */
export type SectionState =
  | { kind: 'ready'; section: ReportSection }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'off'; message: string };

interface Part {
  loading: boolean;
  error: string | null;
  unavailable?: boolean;
}

const OFF: Record<ReportId, string> = {
  umumiy: 'Ma\'lumotni o\'qishga ruxsat berilmadi.',
  tushum: 'Ma\'lumotni o\'qishga ruxsat berilmadi.',
  chiqim: 'Chiqimlarni o\'qishga ruxsat berilmadi.',
  buyurtma: 'Buyurtmalarni o\'qishga ruxsat berilmadi.',
  xizmat: 'Buyurtmalarni o\'qishga ruxsat berilmadi.',
  xodim: 'Xodimlar ishi hisobi bazada hali ochilmagan — yangi qoidalar joylangach paydo bo\'ladi.',
  kassa: 'Kassa bazada hali ochilmagan — yangi qoidalar joylangach paydo bo\'ladi.',
  maosh: 'Maosh bo\'limi bazada hali ochilmagan — yangi qoidalar joylangach paydo bo\'ladi.',
  qarz: 'Qarzdorlarni o\'qishga ruxsat berilmadi.',
};

/**
 * Asosiy qism hali kelmagan — "yuklanmoqda"; asosiy qism bazada ochilmagan
 * — "yoqilmagan"; xato — xato. Qo'shimcha qism (masalan, hozirgi kassa
 * qoldig'i) yo'q bo'lsa ham bo'lim tuziladi — u qismsiz.
 */
function partsState(primary: Part[], optional: Part[]): 'ready' | 'loading' | { error: string } | 'off' {
  if (primary.some((p) => p.unavailable)) return 'off';
  const error = primary.find((p) => p.error)?.error;
  if (error) return { error };
  if ([...primary, ...optional].some((p) => p.loading && !p.unavailable)) return 'loading';
  return 'ready';
}

const REPORT_DASHBOARD: DashboardOptions = { compare: false, active: false };

export interface ReportData {
  d: Dashboard;
  input: ReportInput;
  states: Record<ReportId, SectionState>;
  /** Maosh hisoboti qaysi oy uchun ("2026-12"). */
  payrollMonth: string;
  /** Hamma bo'lim tayyor yoki aniq holatda (yuklanayotgani yo'q). */
  settled: boolean;
  /** Hujjat: tayyor bo'limlar; tayyor bo'lmaganlari sababi bilan izohda. */
  report: (ids: readonly ReportId[]) => ReportDoc;
}

/**
 * Hisobotlar sahifasi ma'lumoti — bosh sahifa (`useDashboard`), Kassa
 * (`useMovesIn`) va Maosh (`usePayrollMonth`) o'qiydigan AYNAN o'sha
 * so'rovlar va hisob-kitob. Shuning uchun hisobotdagi raqam ekrandagi
 * bilan bir xil.
 */
export function useReportData(period: Period, now: number, business: string): ReportData {
  const { ownerUid } = useCabinetData();
  // Hisobotga taqqoslash oynasi va hozirgi ish ro'yxati kerak emas —
  // ular bazadan umuman so'ralmaydi (oyda bu yuklanishni ~2 baravar kamaytiradi).
  const d = useDashboard(period, now, REPORT_DASHBOARD);
  const moves = useMovesIn(period);
  const payrollMonth = payrollMonthOf(period);
  const payroll = usePayrollMonth(payrollMonth);

  const payrollReady = !payroll.loading && !payroll.error && !payroll.unavailable;
  const payrollRows = payroll.rows;
  const payrollEmployees = payroll.employees;
  const payrollPayments = payroll.payments;
  const payrollAdjustments = payroll.adjustments;
  const payrollExtrasOff = payroll.extras.off || !!payroll.extras.error;

  const input = useMemo(
    (): ReportInput => ({
      business,
      period,
      now,
      ownerUid,
      employees: d.employees,
      finance: d.finance.data,
      kpis: d.kpis.data,
      payments: d.payments.data,
      trend: d.trend.data,
      expenses: d.expenses.data,
      delivered: d.lists.data?.delivered ?? null,
      created: d.lists.data?.created ?? null,
      sales: d.sales.data,
      workDays: d.lists.data?.workDays ?? null,
      piece: d.piece.data,
      moves: moves.data ?? null,
      kassa: d.kassa.data,
      payroll: payrollReady
        ? {
            month: payrollMonth,
            rows: payrollRows,
            employees: payrollEmployees,
            payments: payrollPayments,
            adjustments: payrollAdjustments,
            extrasOff: payrollExtrasOff,
          }
        : null,
      debts: d.debts.data,
    }),
    [
      business,
      period,
      now,
      ownerUid,
      d.employees,
      d.finance.data,
      d.kpis.data,
      d.payments.data,
      d.trend.data,
      d.expenses.data,
      d.lists.data,
      d.sales.data,
      d.piece.data,
      moves.data,
      d.kassa.data,
      payrollReady,
      payrollMonth,
      payrollRows,
      payrollEmployees,
      payrollPayments,
      payrollAdjustments,
      payrollExtrasOff,
      d.debts.data,
    ],
  );

  // `useMovesIn` har renderda yangi obyekt qaytaradi — bog'liqlik uning maydonlari.
  const movesPart = useMemo(
    (): Part => ({ loading: moves.loading, error: moves.error, unavailable: moves.unavailable }),
    [moves.loading, moves.error, moves.unavailable],
  );

  const need = useMemo((): Record<ReportId, ReturnType<typeof partsState>> => {
    const lists: Part = d.lists;
    return {
      umumiy: partsState([d.finance, d.payments, d.expenses, d.trend], [d.kpis, d.kassa, d.debts]),
      tushum: partsState([d.payments], []),
      chiqim: partsState([d.expenses], []),
      buyurtma: partsState([lists], [d.kpis]),
      xizmat: partsState([d.sales], []),
      // Ish hisobi bazada ochilmagan bo'lsa — ro'yxat bor, lekin ish yo'q.
      xodim: d.lists.data && d.lists.data.workDays === null ? 'off' : partsState([lists], [d.piece]),
      kassa: partsState([movesPart], [d.kassa]),
      maosh: partsState([payroll], []),
      qarz: partsState([d.debts], []),
    };
  }, [d.finance, d.payments, d.expenses, d.trend, d.kpis, d.kassa, d.debts, d.lists, d.sales, d.piece, movesPart, payroll]);

  const states = useMemo((): Record<ReportId, SectionState> => {
    const out = {} as Record<ReportId, SectionState>;
    for (const id of REPORT_IDS) {
      const s = need[id];
      if (s === 'loading') out[id] = { kind: 'loading' };
      else if (s === 'off') out[id] = { kind: 'off', message: OFF[id] };
      else if (typeof s === 'object') out[id] = { kind: 'error', message: s.error };
      else {
        const section = buildSection(id, input);
        out[id] = section ? { kind: 'ready', section } : { kind: 'loading' };
      }
    }
    return out;
  }, [need, input]);

  const settled = REPORT_IDS.every((id) => states[id].kind !== 'loading');

  const report = useCallback(
    (ids: readonly ReportId[]): ReportDoc => {
      const sections: ReportSection[] = [];
      const notes: string[] = [];
      for (const id of ids) {
        const s = states[id];
        if (s.kind === 'ready') sections.push(s.section);
        else if (s.kind === 'off') notes.push(`${REPORT_META[id].title} — kiritilmadi: ${s.message}`);
        else if (s.kind === 'error') notes.push(`${REPORT_META[id].title} — yuklanmadi: ${s.message}`);
      }
      return assembleReport(sections, input, notes, ids.length);
    },
    [states, input],
  );

  return { d, input, states, payrollMonth, settled, report };
}
