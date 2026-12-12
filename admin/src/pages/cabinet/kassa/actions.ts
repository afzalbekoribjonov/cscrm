import { useCallback, useMemo } from 'react';

import { type Actor, type NewKey, OWNER_HISTORY_NAME, type Updates } from '@/lib/cabinet/cash';
import { describeWriteError } from '@/lib/cabinet/data/source';
import { useCabinetData, useOnline } from '@/lib/cabinet/data/store';
import { useOwnerAuth } from '@/lib/owner-auth';

export interface KassaActions {
  /** Ega — `{ id: uid, name: 'Boshqaruvchi' }` (ilovadagi tarix nomi). */
  actor: Actor;
  /** Yozish mumkin emasligi sababi; `null` — mumkin. */
  lock: string | null;
  newKey: NewKey;
  /** Atomar yozuv — server tasdiqlaganda bajariladi, rad etilsa tushunarli xato. */
  commit: (updates: Updates) => Promise<void>;
}

/**
 * Kassa yozuvlari. Obuna to'xtagan bo'lsa (baza qoidalari ham rad
 * etadi) yoki internet yo'q bo'lsa — yozish yopiq: veb-ilovada yuborilmagan
 * pul yozuvi sahifa bilan birga yo'qolishi mumkin.
 */
export function useKassaActions(): KassaActions {
  const { store, ownerUid } = useCabinetData();
  const { profile } = useOwnerAuth();
  const online = useOnline();
  const blocked = profile?.status.blocked ?? false;

  const lock = blocked
    ? 'Obuna to\'xtagan — kassa amallari to\'lovdan keyin ochiladi.'
    : online === false
      ? 'Internet yo\'q — aloqa tiklangach yozish mumkin bo\'ladi.'
      : !ownerUid
        ? 'Hisob aniqlanmadi — sahifani yangilang.'
        : null;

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

  return { actor, lock, newKey, commit };
}

/** Oyna ichida — aloqa sekin bo'lsa ko'rsatiladi. */
export const SLOW_HINT = 'Aloqa sekin — yozuv yuborilmoqda. Sahifani yopmang, tasdiq kelishi bilan oyna o\'zi yopiladi.';
