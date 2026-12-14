import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

import { type Actor, type NewKey, OWNER_HISTORY_NAME, type Updates } from '@/lib/cabinet/cash';
import { useNow } from '@/lib/cabinet/data/provider';
import { useCash } from '@/lib/cabinet/data/queries';
import { describeWriteError } from '@/lib/cabinet/data/source';
import { useCabinetData, useOnline } from '@/lib/cabinet/data/store';
import { parseMonthKey } from '@/lib/cabinet/payroll';
import { monthKeyOf } from '@/lib/cabinet/time';
import { useOwnerAuth } from '@/lib/owner-auth';

/**
 * Kassa holati — to'lov qanday yozilishini belgilaydi (ilovadagi
 * `CashService.enabled` / `CashCenter.ready`):
 *
 *  * `ready` — kassa ochiq: avans va oylik kassadan chiqim bo'lib yoziladi,
 *    bonus/jarima va oyni yopish mumkin;
 *  * `off` — kassa qoidalari joylanmagan: to'lov kassasiz yoziladi (ilovadagidek);
 *  * `unknown` — hali o'qilmagan yoki o'qishda xato. Bu holatda pul
 *    yozilMAYDI: kassa aslida ochiq bo'lsa, kassasiz yozilgan to'lov kassa
 *    qoldig'ini buzardi.
 */
export type CashState = 'ready' | 'off' | 'unknown';

export interface PayrollActions {
  actor: Actor;
  /** Yozish mumkin emasligi sababi; `null` — mumkin. */
  lock: string | null;
  cash: CashState;
  newKey: NewKey;
  commit: (updates: Updates) => Promise<void>;
}

export function usePayrollActions(): PayrollActions {
  const { store, ownerUid } = useCabinetData();
  const { profile } = useOwnerAuth();
  const online = useOnline();
  const cashSlot = useCash();
  const blocked = profile?.status.blocked ?? false;

  const lock = blocked
    ? 'Obuna to\'xtagan — maosh amallari to\'lovdan keyin ochiladi.'
    : online === false
      ? 'Internet yo\'q — aloqa tiklangach yozish mumkin bo\'ladi.'
      : !ownerUid
        ? 'Hisob aniqlanmadi — sahifani yangilang.'
        : null;
  const cash: CashState = cashSlot.unavailable ? 'off' : cashSlot.loading || cashSlot.error || !cashSlot.data ? 'unknown' : 'ready';

  const actor = useMemo<Actor>(() => ({ id: ownerUid, name: OWNER_HISTORY_NAME }), [ownerUid]);
  const newKey = useCallback<NewKey>((path) => store.newKey(path), [store]);
  const commit = useCallback(
    async (updates: Updates) => {
      if (lock) throw new Error(lock);
      try {
        await store.write(updates);
      } catch (e) {
        throw new Error(describeWriteError(e));
      }
    },
    [store, lock],
  );
  return { actor, lock, cash, newKey, commit };
}

/** Kassa noma'lum bo'lsa — to'lov tugmasi yonidagi izoh. */
export const CASH_UNKNOWN = 'Kassa holati hali aniqlanmadi — to\'lovni birozdan keyin yozing.';

/**
 * Tanlangan oy URL'da (`?oy=2026-12`) — xodim sahifasiga o'tib qaytganda
 * ham, havola ulashilganda ham o'sha oy. Kelajak yoki buzuq qiymat —
 * joriy oy.
 */
export function useMonthParam() {
  const { now: nowSource } = useCabinetData();
  const now = useNow(nowSource);
  const [params, setParams] = useSearchParams();
  const current = monthKeyOf(now);
  const raw = params.get('oy');
  const month = raw && parseMonthKey(raw) && raw <= current ? raw : current;

  const setMonth = useCallback(
    (m: string) => {
      const next = new URLSearchParams(params);
      if (m === current) next.delete('oy');
      else next.set('oy', m);
      setParams(next);
    },
    [params, setParams, current],
  );
  const monthSearch = month === current ? '' : `?oy=${month}`;
  return { now, month, current, setMonth, params, setParams, monthSearch };
}
