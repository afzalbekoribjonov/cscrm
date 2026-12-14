/**
 * Ega kabinetini ko'rib chiqish — FAQAT ISHLAB CHIQISH UCHUN.
 *
 * `npm run dev` → http://localhost:5173/cabinet-preview.html
 *
 * Haqiqiy server va bazaga ULANMAYDI: javoblar shu fayldagi NAMUNAVIY
 * ma'lumot. Prod yig'ilishiga kirmaydi.
 *
 * Holatlar (URL): ?holat=bosh | xato | bloklangan | kutilmoqda | qoidasiz | kassasiz | oflayn
 *   qoidasiz — kassa va maosh yo'llari bazada hali ochilmagan holat;
 *   kassasiz — eski qoidalar: maosh bor, kassa/bonus/yopish yo'q;
 *   oflayn — bazaga aloqa yo'q.
 * Sahifa: ?yol=/kabinet/obuna  (kun hisoboti: ?yol=/kabinet?kun=2026-12-01)
 *
 * Biznes ma'lumoti — XOTIRADAGI namunaviy baza (lib/cabinet/data/sample):
 * kabinet Firebase so'rovlarini aynan shu bazada bajaradi. "oddiy"
 * holatda har 20 soniyada bitta tayyor buyurtma topshiriladi — jonli
 * yangilanishni ko'rish uchun.
 */
// Uslublar ENG AVVAL — prod tartibi bilan bir xil: asosiy sahifa uslublari
// (global, marketing) oldin, kabinet bo'lagi (ui, cabinet) keyin yuklanadi.
// Aks holda `.btn` ning katta o'lchami `.btn--sm` ustidan yozilardi.
import '@/styles/global.css';
import '@/styles/marketing.css';
import { StrictMode, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { User } from 'firebase/auth';

import { ToastProvider } from '@/components/ui';
import type { LicenseStatus } from '@/lib/admin-types';
import { ApiError, setDevTransport } from '@/lib/api';
import type { CabinetProfile, OwnerPaymentRequest } from '@/lib/cabinet-types';
import { CashBatch } from '@/lib/cabinet/cash';
import { memorySource } from '@/lib/cabinet/data/memory-source';
import { CabinetSourceOverride } from '@/lib/cabinet/data/provider';
import { SAMPLE_OWNER_UID, sampleTree } from '@/lib/cabinet/data/sample';
import type { PieceKind, SalaryType } from '@/lib/cabinet/model';
import { newPinProblem, normalizePhone, payProblem } from '@/lib/cabinet/staff';
import { OwnerAuthContext, type OwnerAuthState } from '@/lib/owner-auth';
import { plans } from '@/lib/plans';
import { cabinetRoutes } from '@/pages/cabinet/CabinetArea';

const q = new URLSearchParams(location.search);
const scenario = q.get('holat') ?? 'oddiy';
const startPath = q.get('yol') ?? '/kabinet';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const now = Date.now();

const status: LicenseStatus =
  scenario === 'bloklangan'
    ? { tenantId: 't1', state: 'expired', planId: 'm1', kind: 'subscription', expiresAt: now - 2 * DAY, daysLeft: -2, checkedAt: now, message: 'Obuna muddati tugagan. To\'lov qiling.', blocked: true }
    : { tenantId: 't1', state: 'expiring', planId: 'm1', kind: 'subscription', expiresAt: now + 3 * DAY, daysLeft: 3, checkedAt: now, message: 'Obuna 3 kundan keyin tugaydi.', blocked: false };

const profile: CabinetProfile = {
  tenantId: 't1',
  name: 'Toza Gilam',
  phone: '998901112233',
  address: 'Toshkent, Chilonzor',
  createdAt: now - 120 * DAY,
  login: 'tozagilam',
  status,
  planName: '1 oylik',
};

let request: OwnerPaymentRequest | null =
  scenario === 'kutilmoqda'
    ? { id: 'r1', planId: 'm3', planName: '3 oylik', amount: 537_000, reference: '8600 **** 4412', createdAt: now - 3 * HOUR, status: 'pending' }
    : { id: 'r0', planId: 'm1', planName: '1 oylik', amount: 199_000, createdAt: now - 33 * DAY, status: 'approved', resolvedAt: now - 32 * DAY };

/* ------------------------------------------------------------------ */
/* Xodimlar (serverdagi employees.ts kabi)                             */
/* ------------------------------------------------------------------ */

/** Oxirgi faollik (Firebase Auth o'rniga). Yangi xodim — hali kirmagan. */
const lastSeen: Record<string, number | null> = {
  e1: now - 20 * 60_000,
  e2: now - 5 * HOUR,
  e3: now - 26 * HOUR,
  e4: now - 35 * 60_000,
  e5: now - 3 * HOUR,
  e6: now - 2 * DAY,
  e7: now - 20 * DAY,
  e8: null,
};
/** 8 xonadan qisqa PIN bilan qolganlar (yopiq tugundagi belgi o'rniga). */
const weakPins = new Set(scenario === 'bosh' ? [] : ['e6']);

type CreateBody = { firstName?: string; phone?: string; pin?: string; sections?: string[]; permissions?: string[]; pay?: { type: SalaryType; monthly: number; pieces: PieceKind[] } };

function staffEndpoint(pathname: string, method: string, init: RequestInit): unknown {
  const emps = (db.tree().employees ?? {}) as Record<string, Record<string, unknown>>;
  if (pathname === '/api/v1/employees/pin-status') return { ok: true, weak: [...weakPins].filter((id) => id in emps) };
  if (pathname === '/api/v1/employees' && method === 'POST') {
    const body = JSON.parse(String(init.body)) as CreateBody;
    const firstName = (body.firstName ?? '').trim();
    if (!firstName) throw new ApiError('Xodimning ismini kiriting.', 400, 'invalid_name');
    const pinProblem = newPinProblem(body.pin ?? '');
    if (pinProblem) throw new ApiError(`${pinProblem}.`, 400, 'weak_pin');
    if (body.pay) {
      const problem = payProblem({ type: body.pay.type, monthly: body.pay.monthly, pieces: new Set(body.pay.pieces) });
      if (problem) throw new ApiError(`${problem}.`, 400, 'invalid_pay');
    }
    const phone = normalizePhone(body.phone ?? '');
    if (phone.length !== 12) throw new ApiError('Telefon raqamini to\'liq kiriting.', 400, 'invalid_phone');
    if (Object.values(emps).some((e) => e.phone === phone)) throw new ApiError('Bu telefon raqamli xodim allaqachon mavjud.', 400, 'phone_taken');
    const id = db.newKey('employees');
    const at = Date.now();
    const flags = (keys: string[] = []) => (keys.length > 0 ? Object.fromEntries(keys.map((k) => [k, true])) : undefined);
    db.set(`employees/${id}`, {
      firstName,
      phone,
      active: true,
      createdAt: at,
      createdBy: SAMPLE_OWNER_UID,
      ...(flags(body.sections) ? { sections: flags(body.sections) } : {}),
      ...(flags(body.permissions) ? { permissions: flags(body.permissions) } : {}),
    });
    if (body.pay) {
      db.set(`payroll_staff/${id}`, {
        type: body.pay.type,
        monthly: body.pay.type === 'piece' ? 0 : Math.round(body.pay.monthly),
        pieces: { wash: body.pay.pieces.includes('wash'), pack: body.pay.pieces.includes('pack'), courier: body.pay.pieces.includes('courier'), dispatch: body.pay.pieces.includes('dispatch') },
        updatedAt: at,
      });
    }
    lastSeen[id] = null;
    return { ok: true, employeeId: id, pay: Boolean(body.pay) };
  }
  const m = /^\/api\/v1\/employees\/([^/]+)(\/pin)?$/.exec(pathname);
  if (!m) return undefined;
  const id = decodeURIComponent(m[1]!);
  if (m[2] && method === 'POST') {
    const { pin } = JSON.parse(String(init.body)) as { pin?: string };
    const problem = newPinProblem(pin ?? '');
    if (problem) throw new ApiError(`${problem}.`, 400, 'weak_pin');
    if (!emps[id]) throw new ApiError('Xodim topilmadi.', 404, 'not_found');
    weakPins.delete(id);
    db.set(`employees/${id}/failedAttempts`, 0);
    db.set(`employees/${id}/lockedUntil`, null);
    return { ok: true };
  }
  if (!m[2] && method === 'DELETE') {
    db.set(`employees/${id}`, null);
    weakPins.delete(id);
    return { ok: true };
  }
  return undefined;
}

setDevTransport(async (path, init) => {
  await new Promise((r) => setTimeout(r, 250));
  if (scenario === 'xato') throw new ApiError('Aloqa o\'rnatilmadi. Internetni tekshirib, qayta urinib ko\'ring.');
  const url = new URL(path, location.origin);
  const method = init.method ?? 'GET';
  const staffReply = staffEndpoint(url.pathname, method, init);
  if (staffReply !== undefined) return staffReply;
  switch (url.pathname) {
    case '/api/v1/cabinet/employees': {
      const emps = (db.tree().employees ?? {}) as Record<string, Record<string, unknown>>;
      return {
        ok: true,
        employees: Object.entries(emps).map(([id, e]) => ({
          id,
          name: `${String(e.firstName ?? '')} ${String(e.lastName ?? '')}`.trim(),
          phone: String(e.phone ?? ''),
          active: e.active !== false,
          createdAt: Number(e.createdAt) || 0,
          lastActiveAt: lastSeen[id] ?? null,
        })),
      };
    }
    case '/api/v1/cabinet/payments':
      return {
        ok: true,
        payments: scenario === 'bosh' ? [] : [0, 1, 2].map((i) => ({ id: `p${i}`, planName: '1 oylik', amount: 199_000, confirmedAt: now - (i * 30 + 32) * DAY, newExpiresAt: now - (i * 30 - 3) * DAY })),
      };
    case '/api/v1/license/plans':
      return {
        ok: true,
        plans,
        payment: { method: 'card_transfer', cards: [{ number: '9860 1234 5678 9012', type: 'Humo' }, { number: '5614 1234 5678 9012', type: 'Uzcard' }], cardHolder: 'NAMUNA EGASI', configured: true },
      };
    case '/api/v1/license/payment-request':
      if (method === 'POST') {
        const body = JSON.parse(String(init.body)) as { planId: string; amount?: number; reference?: string };
        const plan = plans.find((p) => p.id === body.planId)!;
        request = { id: `r${Date.now()}`, planId: plan.id, planName: plan.name, amount: body.amount ?? plan.price, ...(body.reference ? { reference: body.reference } : {}), createdAt: Date.now(), status: 'pending' };
        return { ok: true, request };
      }
      return { ok: true, request };
    case '/api/v1/license/messages':
      return {
        ok: true,
        messages: scenario === 'bosh' ? [] : [{ id: 'b1', title: 'Yangi imkoniyat: qarzdorlar hisoboti', body: 'Endi qarzdor mijozlar ro\'yxatini bir bosishda ko\'rasiz.', kind: 'yangilik', createdAt: now - 2 * DAY, expiresAt: null }],
      };
  }
  throw new ApiError('Bu sahifa uchun namunaviy ma\'lumot yo\'q.');
});

const auth: OwnerAuthState = {
  user: { uid: SAMPLE_OWNER_UID, email: 'tozagilam@cscrm.local' } as User,
  profile,
  notOwner: false,
  ready: true,
  signIn: async () => undefined,
  signOutNow: async () => undefined,
  refresh: async () => undefined,
};

/* ------------------------------------------------------------------ */
/* Namunaviy baza                                                      */
/* ------------------------------------------------------------------ */

const tree = scenario === 'bosh' ? {} : sampleTree(now);
// Ko'p xato PIN — kirish 12 daqiqaga yopiq (serverdagi employee-auth kabi).
if (scenario === 'oddiy') {
  const e3 = (tree as { employees?: Record<string, Record<string, unknown>> }).employees?.e3;
  if (e3) e3.lockedUntil = now + 12 * 60_000;
}
const db = memorySource(tree, {
  delayMs: 450,
  denied:
    scenario === 'qoidasiz'
      ? ['cash_balance', 'payroll_staff', 'work_days', 'payroll_payments', 'payroll_adjustments', 'payroll_closed']
      : scenario === 'kassasiz'
        ? ['cash_balance', 'payroll_adjustments', 'payroll_closed']
        : [],
});
if (scenario === 'oflayn') setTimeout(() => db.setOnline(false), 1200);

// Jonli yangilanish: tayyor buyurtmalardan biri "topshiriladi".
if (scenario === 'oddiy') {
  setInterval(() => {
    const orders = (db.tree().orders ?? {}) as Record<string, Record<string, unknown>>;
    const ready = Object.entries(orders).find(([, o]) => o.status === 'yetgazishga_tayyor' && typeof o.readyAt === 'number' && Date.now() - (o.readyAt as number) < 10 * DAY);
    if (!ready) return;
    const [id, o] = ready;
    const at = Date.now();
    const paid = Math.round(Number(o.totalPrice) || 0);
    db.set(`orders/${id}`, {
      ...o,
      status: 'yetgazildi',
      active: false,
      deliveredAt: at,
      deliveredBy: 'e4',
      deliveredByName: 'Sardor',
      paymentMethod: 'Naqd pul',
      paymentAmount: paid,
      deliveryPaidAmount: paid,
    });
    // Ilovadagi `CashService.collect`: olingan pul xodim qo'liga va
    // jurnalga — bitta yozuvda.
    if (paid <= 0) return;
    const batch = new CashBatch();
    batch.move({
      key: db.newKey('cash_moves'),
      kind: 'collect',
      amount: paid,
      method: 'naqd',
      employeeId: 'e4',
      employeeName: 'Sardor',
      byId: 'e4',
      byName: 'Sardor',
      orderId: Number(o.id) || Number(id),
    });
    void db.update(batch.toUpdate());
  }, 20_000);
}

function PreviewData({ children }: { children: React.ReactNode }) {
  const factory = useCallback(() => db, []);
  return <CabinetSourceOverride factory={factory}>{children}</CabinetSourceOverride>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <OwnerAuthContext.Provider value={auth}>
      <PreviewData>
      <MemoryRouter initialEntries={[startPath]}>
        <ToastProvider>
          <Routes>
            <Route path="/kabinet/*" element={<Routes>{cabinetRoutes()}</Routes>} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
      </PreviewData>
    </OwnerAuthContext.Provider>
  </StrictMode>,
);
