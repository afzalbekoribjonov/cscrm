import { useMemo } from 'react';

import {
  combine,
  type Employee,
  type StaffPay,
  useAdjustments,
  useCloses,
  useEmployees,
  usePayments,
  useRates,
  useStaff,
  useWorkDaysIn,
  type WorkDays,
} from '@/lib/cabinet/data/queries';
import {
  type Closes,
  closedMonths,
  monthPayroll,
  type MonthPayroll,
  parseMonthKey,
  type PayrollAdjustment,
  type PayrollPayment,
  ratesConfigured,
} from '@/lib/cabinet/payroll';
import { tallyByEmployee, type WorkTally } from '@/lib/cabinet/tally';
import { monthPeriod, type Period } from '@/lib/cabinet/time';

export interface PayrollMonth {
  period: Period;
  /** Asosiy ma'lumot (xodimlar, maosh turi, ish, to'lovlar) hali kelmagan. */
  loading: boolean;
  error: string | null;
  /** Maosh yo'llari bazada hali ochilmagan (qoidalar joylanmagan). */
  unavailable: boolean;
  employees: Employee[];
  staff: Map<string, StaffPay>;
  days: WorkDays;
  /** Oy bo'yicha har bir xodimning jami ishi. */
  work: Map<string, WorkTally>;
  payments: PayrollPayment[];
  adjustments: PayrollAdjustment[];
  closes: Closes;
  rows: MonthPayroll[];
  /** Biznes bo'yicha yashil oylar (faol, sozlangan xodimlarning hammasi yopilgan). */
  green: Set<string>;
  /**
   * Bonus/jarima yoki yopilgan oylar o'qilmadi — bo'sh deb olindi
   * (ilovadagidek). `true` — qoidalar joylanmagan; matn — boshqa xato.
   */
  extras: { off: boolean; error: string | null };
  /** Ishbayi narxlari kiritilmagan (bilinmasa — `false`). */
  ratesUnset: boolean;
}

/**
 * Bir oyning maosh ma'lumoti — ilovadagi Maosh sahifasi o'qiydigan
 * AYNAN o'sha yo'llar. Ish — `work_days` (oy kunlari): xodim sahifasi
 * ham shundan hisoblaydi, raqamlar ikkala joyda bir xil.
 */
export function usePayrollMonth(month: string): PayrollMonth {
  const ym = parseMonthKey(month)!;
  const period = useMemo(() => monthPeriod(ym.y, ym.m), [ym.y, ym.m]);
  const employees = useEmployees();
  const staff = useStaff();
  const work = useWorkDaysIn(period);
  const payments = usePayments(month);
  const adjustments = useAdjustments(month);
  const closes = useCloses();
  const rates = useRates();

  const base = combine(employees, staff, work, payments);
  const loading = base.loading || adjustments.loading || closes.loading;

  const list = employees.data;
  const staffMap = staff.data;
  const daysMap = work.data;
  const paymentList = payments.data;
  const adjustmentList = adjustments.data;
  const closesMap = closes.data;

  return useMemo<PayrollMonth>(() => {
    const emps = list ?? [];
    const s = staffMap ?? new Map<string, StaffPay>();
    const days: WorkDays = daysMap ?? new Map();
    const team = tallyByEmployee(days);
    const pays = paymentList ?? [];
    const adjs = adjustments.unavailable || adjustments.error ? [] : (adjustmentList ?? []);
    const cl: Closes = closes.unavailable || closes.error ? new Map() : (closesMap ?? new Map());
    const ready = !loading && !base.unavailable && !base.error;
    return {
      period,
      loading,
      error: base.error,
      unavailable: base.unavailable,
      employees: emps,
      staff: s,
      days,
      work: team,
      payments: pays,
      adjustments: adjs,
      closes: cl,
      rows: ready ? monthPayroll({ employees: emps, staff: s, work: team, payments: pays, adjustments: adjs, closes: cl.get(month) }) : [],
      green: closedMonths(cl, emps, s),
      extras: {
        off: adjustments.unavailable || closes.unavailable,
        error: adjustments.error ?? closes.error,
      },
      ratesUnset: rates.data !== undefined && !rates.unavailable && !rates.error && !ratesConfigured(rates.data),
    };
  }, [
    period,
    month,
    loading,
    base.error,
    base.unavailable,
    list,
    staffMap,
    daysMap,
    paymentList,
    adjustmentList,
    adjustments.unavailable,
    adjustments.error,
    closesMap,
    closes.unavailable,
    closes.error,
    rates.data,
    rates.unavailable,
    rates.error,
  ]);
}
