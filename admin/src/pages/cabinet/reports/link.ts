import type { ReportId } from '@/lib/cabinet/report';

/** Boshqa sahifadan hujjat ochilganda — yopilsa o'sha sahifaga qaytiladi. */
export const DOC_BACK_STATE = { docBack: true } as const;

/** Hisobotlar sahifasiga havola: davr parametrlari va (ixtiyoriy) ochiladigan hujjat. */
export function reportsHref(period: Record<string, string>, doc?: ReportId | 'toliq'): string {
  const q = new URLSearchParams(period);
  if (doc) q.set('hujjat', doc);
  const s = q.toString();
  return `/kabinet/hisobotlar${s ? `?${s}` : ''}`;
}
