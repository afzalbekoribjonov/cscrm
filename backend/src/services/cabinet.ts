import { auth, db } from '../lib/firebase.js';
import { staffUid } from '../lib/staff.js';
import { ApiError } from '../middleware/error.js';
import type { LicenseStatusPayload } from '../types/license.js';
import type { EmployeeRecord } from '../types/tenant.js';
import { lastActiveOf } from './activity.js';
import { evaluate, findPlan, loadLicense } from './license.js';

/**
 * Biznes egasining veb-kabineti — server tomoni.
 *
 * Faqat Admin SDK talab qiladigan narsalar: profil va obuna holati,
 * xodimlarning oxirgi faolligi (Auth metama'lumoti) va to'lovlar.
 *
 * Hisobotlar (tushum, chiqim, ish, kassa) 2026-12-11 dan BRAUZERDA,
 * Realtime Database'dan jonli o'qiladi (admin/src/lib/cabinet) — ilova
 * bilan bir xil so'rovlar va bir xil baza qoidalari. Ilgarigi
 * `/cabinet/summary` hisobi shu sababli olib tashlandi.
 */

/* ------------------------------------------------------------------ */
/* Profil, xodimlar, to'lovlar                                         */
/* ------------------------------------------------------------------ */

/** `{id: {...}}` → ro'yxat; obyekt bo'lmagan yozuvlar tashlanadi. */
function rows<T>(val: unknown, map: (id: string, v: Record<string, unknown>) => T): T[] {
  if (!val || typeof val !== 'object') return [];
  return Object.entries(val as Record<string, unknown>)
    .filter(([, v]) => v && typeof v === 'object')
    .map(([id, v]) => map(id, v as Record<string, unknown>));
}

export interface CabinetProfile {
  tenantId: string;
  name: string;
  phone: string | null;
  address: string | null;
  createdAt: number | null;
  login: string | null;
  status: LicenseStatusPayload;
  planName: string;
}

export async function loadCabinetProfile(params: {
  tenantId: string;
  email: string | undefined;
  now: number;
}): Promise<CabinetProfile> {
  const [profileSnap, license] = await Promise.all([
    db().ref(`tenants/${params.tenantId}/profile`).get(),
    loadLicense(params.tenantId),
  ]);
  if (!profileSnap.exists() || !license) throw ApiError.notFound('Biznes topilmadi.');
  const profile = profileSnap.val() as { name?: string; phone?: string; address?: string; createdAt?: number };
  const email = params.email ?? '';
  return {
    tenantId: params.tenantId,
    name: profile.name ?? '',
    phone: profile.phone ?? null,
    address: profile.address ?? null,
    createdAt: profile.createdAt ?? null,
    login: email.endsWith('@cscrm.local') ? email.slice(0, -'@cscrm.local'.length) : null,
    status: evaluate(license, params.now),
    planName: findPlan(license.planId)?.name ?? license.planId,
  };
}

export interface CabinetEmployee {
  id: string;
  name: string;
  phone: string;
  active: boolean;
  createdAt: number | null;
  lastActiveAt: number | null;
}

/** Xodimlar — faqat ko'rsatiladigan maydonlar; PIN va urinishlar soni yo'q. */
export async function loadCabinetEmployees(tenantId: string): Promise<CabinetEmployee[]> {
  const snap = await db().ref(`tenants/${tenantId}/employees`).get();
  const raw = (snap.val() ?? {}) as Record<string, EmployeeRecord>;
  const ids = Object.keys(raw);

  const lastActive = new Map<string, number | null>();
  for (let i = 0; i < ids.length; i += 100) {
    const res = await auth().getUsers(ids.slice(i, i + 100).map((id) => ({ uid: staffUid(tenantId, id) })));
    for (const u of res.users) lastActive.set(u.uid, lastActiveOf(u.metadata));
  }

  return ids
    .map((id) => {
      const e = raw[id]!;
      return {
        id,
        name: [e.firstName, e.lastName].filter(Boolean).join(' ').trim() || 'Xodim',
        phone: e.phone ?? '',
        active: e.active !== false,
        createdAt: typeof e.createdAt === 'number' ? e.createdAt : null,
        lastActiveAt: lastActive.get(staffUid(tenantId, id)) ?? null,
      };
    })
    .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'uz'));
}

export interface CabinetPayment {
  id: string;
  planName: string;
  amount: number;
  confirmedAt: number;
  newExpiresAt: number | null;
}

export async function loadCabinetPayments(tenantId: string): Promise<CabinetPayment[]> {
  const snap = await db().ref(`tenants/${tenantId}/payments`).get();
  return rows(snap.val(), (id, v) => ({
    id,
    planName: typeof v.planName === 'string' ? v.planName : String(v.planId ?? ''),
    amount: typeof v.amount === 'number' ? v.amount : 0,
    confirmedAt: typeof v.confirmedAt === 'number' ? v.confirmedAt : 0,
    newExpiresAt: typeof v.newExpiresAt === 'number' ? v.newExpiresAt : null,
  })).sort((a, b) => b.confirmedAt - a.confirmedAt);
}
