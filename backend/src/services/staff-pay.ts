import { z } from 'zod';

/**
 * Xodimning maosh turi (`tenants/{t}/payroll_staff/{e}`).
 *
 * Odatda uni ilovaning o'zi yozadi (egasi, "Maosh" bo'limi). 2026-12-11
 * dan xodimni YARATISHDA ham belgilash mumkin — shunda u xodim yozuvi
 * bilan BITTA atomik yozuvda saqlanadi: xodim maoshsiz "yarim yaratilgan"
 * bo'lib qolmaydi.
 *
 * Shakl ilovadagi `StaffPay.toMap()` va RTDB qoidasidagi `payroll_staff`
 * tekshiruvi bilan AYNAN bir xil bo'lishi shart: Admin SDK qoidalarni
 * chetlab o'tadi, keyingi tahrir esa ilovadan (qoidalar orqali) keladi.
 */

export const SALARY_TYPES = ['piece', 'fixed', 'mixed'] as const;
export const PIECE_KINDS = ['wash', 'pack', 'courier', 'dispatch'] as const;

export type SalaryType = (typeof SALARY_TYPES)[number];
export type PieceKind = (typeof PIECE_KINDS)[number];

/** RTDB qoidasidagi `MONEY` chegarasi bilan bir xil. */
export const MAX_MONEY = 1_000_000_000;

export interface StaffPayInput {
  type: SalaryType;
  monthly: number;
  pieces: PieceKind[];
}

export const staffPaySchema = z
  .object({
    type: z.enum(SALARY_TYPES),
    monthly: z.number().finite().min(0).max(MAX_MONEY).default(0),
    pieces: z.array(z.enum(PIECE_KINDS)).max(PIECE_KINDS.length).default([]),
  })
  .superRefine((pay, ctx) => {
    const problem = staffPayProblem(pay);
    if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
  });

/** Ilovadagi "Maosh turi" oynasidagi tekshiruv bilan bir xil. */
export function staffPayProblem(pay: StaffPayInput): string | null {
  if (pay.type !== 'piece' && !(pay.monthly > 0)) {
    return 'Oylik summani kiriting.';
  }
  if (pay.type !== 'fixed' && pay.pieces.length === 0) {
    return 'Ishbayi uchun kamida bitta ish turini tanlang.';
  }
  return null;
}

/** Bazaga yoziladigan ko'rinish (`StaffPay.toMap()` + `updatedAt`). */
export function staffPayRecord(pay: StaffPayInput, now: number) {
  return {
    type: pay.type,
    monthly: pay.type === 'piece' ? 0 : Math.round(pay.monthly),
    pieces: Object.fromEntries(
      PIECE_KINDS.map((k) => [k, pay.type !== 'fixed' && pay.pieces.includes(k)]),
    ) as Record<PieceKind, boolean>,
    updatedAt: now,
  };
}
