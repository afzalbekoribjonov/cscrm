import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { firebaseSource } from './firebase-source';
import type { CabinetSource } from './source';
import { CabinetDataProvider, LiveStore } from './store';

type SourceFactory = (tenantId: string) => CabinetSource;

/** Ko'rib chiqish sahifasi va sinovlar shu orqali namunaviy manba beradi. */
const SourceOverride = createContext<{ factory: SourceFactory; now?: () => number } | null>(null);

export function CabinetSourceOverride({
  factory,
  now,
  children,
}: {
  factory: SourceFactory;
  now?: () => number;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ factory, ...(now ? { now } : {}) }), [factory, now]);
  return <SourceOverride.Provider value={value}>{children}</SourceOverride.Provider>;
}

/**
 * Kabinet ma'lumot ildizi — biznes va ega aniq bo'lgach bir marta
 * yaratiladi. Ega chiqib, boshqa hisob bilan kirsa — yangi ombor
 * (eski tinglovchilar yopiladi, ma'lumot aralashmaydi).
 */
export function CabinetDataRoot({ tenantId, ownerUid, children }: { tenantId: string; ownerUid: string; children: ReactNode }) {
  const override = useContext(SourceOverride);
  const value = useMemo(
    () => ({
      store: new LiveStore(override ? override.factory(tenantId) : firebaseSource(tenantId)),
      tenantId,
      ownerUid,
      ...(override?.now ? { now: override.now } : {}),
    }),
    [override, tenantId, ownerUid],
  );
  return <CabinetDataProvider value={value}>{children}</CabinetDataProvider>;
}

/**
 * "Hozir" — har daqiqada yangilanadi: yarim tunda "Bugun" o'zi keyingi
 * kunga o'tadi, "ombordagi" muddatlar ham sahifani yangilamasdan
 * to'g'rilanadi. Oynaga qaytilganda darhol.
 */
export function useNow(source?: () => number, everyMs = 60_000): number {
  const read = source ?? Date.now;
  const [now, setNow] = useState(read);
  useEffect(() => {
    const tick = () => setNow(read());
    const id = setInterval(tick, everyMs);
    const onVisible = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [read, everyMs]);
  return now;
}
