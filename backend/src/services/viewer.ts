import { db } from '../lib/firebase.js';
import type { AppClaims } from '../types/tenant.js';
import { viewerGroups, type AudienceGroup } from './audience.js';

/**
 * So'rov yuborgan foydalanuvchi qaysi guruhlarga kiradi.
 *
 * Ega — tokendagi `role` dan (bazaga bormaydi). Xodim — bazadagi
 * bo'limlaridan: bitta kichik o'qish (`employees/{e}/sections`).
 */
export async function loadViewerGroups(
  tenantId: string,
  claims: AppClaims,
): Promise<AudienceGroup[]> {
  if (claims.role === 'owner') return viewerGroups('owner');
  if (!claims.employeeId) return [];
  const snap = await db()
    .ref(`tenants/${tenantId}/employees/${claims.employeeId}/sections`)
    .get();
  return viewerGroups('staff', snap.val() as Record<string, unknown> | null);
}

/**
 * Ilova build raqami (`x-app-build` sarlavhasi). Eski ilovalar uni
 * yubormaydi — `null`.
 */
export function parseAppBuild(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{1,10}$/.test(value.trim())) return null;
  const n = Number(value.trim());
  return n > 0 && n <= 2_100_000_000 ? n : null;
}
