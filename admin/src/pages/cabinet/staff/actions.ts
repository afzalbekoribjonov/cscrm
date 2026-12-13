import { useCallback, useMemo } from 'react';

import { api } from '@/lib/api';
import type { Updates } from '@/lib/cabinet/cash';
import { describeWriteError } from '@/lib/cabinet/data/source';
import { useCabinetData, useOnline } from '@/lib/cabinet/data/store';
import type { PieceKind, SalaryType } from '@/lib/cabinet/model';
import { useOwnerAuth } from '@/lib/owner-auth';
import { useApi } from '@/lib/use-api';

/** `POST /api/v1/employees` tanasi — ilovadagi `EmployeeService.createEmployee` bilan bir xil. */
export interface CreateBody {
  firstName: string;
  /** "998901234567" */
  phone: string;
  pin: string;
  sections: string[];
  permissions: string[];
  pay?: { type: SalaryType; monthly: number; pieces: PieceKind[] };
}

export interface StaffActions {
  /** O'zgartirish mumkin emasligi sababi; `null` — mumkin. */
  lock: string | null;
  /** Bazaga bitta atomar yozuv (ism, faollik, vakolatlar, maosh turi). */
  commit: (updates: Updates) => Promise<void>;
  /** Yangi xodim — server orqali (PIN hash'lanadi, telefon indeksi yoziladi). */
  create: (body: CreateBody) => Promise<string>;
  resetPin: (employeeId: string, pin: string) => Promise<void>;
  remove: (employeeId: string) => Promise<void>;
}

/**
 * Xodimlarni boshqarish amallari. Obuna to'xtagan bo'lsa (ilovada ham
 * hech narsa ochilmaydi) yoki internet yo'q bo'lsa — yopiq: yarim
 * yo'lda qolgan o'zgarish sahifa bilan birga yo'qolishi mumkin.
 */
export function useStaffActions(): StaffActions {
  const { store, ownerUid } = useCabinetData();
  const { profile } = useOwnerAuth();
  const online = useOnline();
  const blocked = profile?.status.blocked ?? false;

  const lock = blocked
    ? 'Obuna to\'xtagan — xodimlarni boshqarish to\'lovdan keyin ochiladi.'
    : online === false
      ? 'Internet yo\'q — aloqa tiklangach o\'zgartirish mumkin bo\'ladi.'
      : !ownerUid
        ? 'Hisob aniqlanmadi — sahifani yangilang.'
        : null;

  const guard = useCallback(() => {
    if (lock) throw new Error(lock);
  }, [lock]);

  const commit = useCallback(
    async (updates: Updates) => {
      guard();
      try {
        await store.write(updates);
      } catch (e) {
        throw new Error(describeWriteError(e));
      }
    },
    [store, guard],
  );

  const create = useCallback(
    async (body: CreateBody) => {
      guard();
      const res = await api.post<{ ok: true; employeeId: string }>('/api/v1/employees', body);
      return res.employeeId;
    },
    [guard],
  );

  const resetPin = useCallback(
    async (employeeId: string, pin: string) => {
      guard();
      await api.post(`/api/v1/employees/${encodeURIComponent(employeeId)}/pin`, { pin });
    },
    [guard],
  );

  const remove = useCallback(
    async (employeeId: string) => {
      guard();
      await api.del(`/api/v1/employees/${encodeURIComponent(employeeId)}`);
    },
    [guard],
  );

  return useMemo(() => ({ lock, commit, create, resetPin, remove }), [lock, commit, create, resetPin, remove]);
}

/* ------------------------------------------------------------------ */
/* Server ma'lumoti: oxirgi faollik va "Eski PIN"                      */
/* ------------------------------------------------------------------ */

export interface StaffMeta {
  /** Xodim id → oxirgi kirish/faollik (null — hech kirmagan). `null` — hali yuklanmagan yoki xato. */
  lastActive: Map<string, number | null> | null;
  /** 8 xonadan qisqa PIN bilan qolganlar. `null` — hali yuklanmagan yoki xato. */
  weak: Set<string> | null;
  error: string | null;
  reload: () => void;
}

/**
 * Bazada YO'Q, faqat serverda bor ma'lumot: Firebase Auth'dagi oxirgi
 * faollik va yopiq tugundagi PIN belgisi. Xato bo'lsa sahifa ishlayveradi —
 * faqat shu ikki belgi ko'rinmaydi.
 */
export function useStaffMeta(): StaffMeta {
  const active = useApi('/api/v1/cabinet/employees', (j) => {
    const list = (j as { employees?: { id: string; lastActiveAt: number | null }[] }).employees ?? [];
    return new Map(list.map((e) => [e.id, typeof e.lastActiveAt === 'number' ? e.lastActiveAt : null]));
  });
  const pins = useApi('/api/v1/employees/pin-status', (j) => new Set((j as { weak?: string[] }).weak ?? []));
  const reloadActive = active.reload;
  const reloadPins = pins.reload;
  const reload = useCallback(() => {
    reloadActive();
    reloadPins();
  }, [reloadActive, reloadPins]);
  return { lastActive: active.data, weak: pins.data, error: active.error ?? pins.error, reload };
}
