import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

import { Badge } from '@/components/ui';
import { useNow } from '@/lib/cabinet/data/provider';
import { useCabinetData } from '@/lib/cabinet/data/store';
import { dayStartOf, type Period, periodFromParams, periodToParams } from '@/lib/cabinet/time';
import { formatRelative } from '@/lib/dates';

/** Sahifa davrdan boshqa URL parametrlari (filtr, qidiruv) — davr almashganda saqlanadi. */
const KEEP = ['filtr', 'q', 'korinish', 'holat', 'sana'] as const;
const PERIOD_KEYS = ['kun', 'oy', 'dan', 'gacha'] as const;

/**
 * Davr URL'da (`?kun=…`, `?oy=…`, `?dan=…&gacha=…`) — ro'yxatdan xodim
 * kartasiga o'tib qaytganda ham, havola ulashilganda ham o'sha davr.
 */
export function usePeriodParams() {
  const { now: nowSource } = useCabinetData();
  const now = useNow(nowSource);
  const [params, setParams] = useSearchParams();
  const today = dayStartOf(now);
  const search = params.toString();
  const period = useMemo(() => periodFromParams(new URLSearchParams(search), today), [search, today]);

  const setPeriod = useCallback(
    (p: Period) => {
      const next = new URLSearchParams(periodToParams(p, now));
      for (const k of KEEP) {
        const v = params.get(k);
        if (v) next.set(k, v);
      }
      setParams(next);
    },
    [now, params, setParams],
  );

  /** Faqat davr qismi — boshqa sahifaga havola uchun ("?kun=2026-12-01"). */
  const periodSearch = useMemo(() => {
    const out = new URLSearchParams();
    const cur = new URLSearchParams(search);
    for (const k of PERIOD_KEYS) {
      const v = cur.get(k);
      if (v) out.set(k, v);
    }
    const s = out.toString();
    return s ? `?${s}` : '';
  }, [search]);

  return { now, today, period, setPeriod, params, setParams, periodSearch };
}

/** Holat belgilari: bloklangan, kirish yopiq, eski PIN, vakolatsiz. */
export function MemberBadges({
  active,
  weakPin,
  noAccess,
  lockedUntil,
  now,
}: {
  active: boolean;
  weakPin: boolean;
  noAccess: boolean;
  lockedUntil?: number | undefined;
  now: number;
}) {
  return (
    <>
      {!active && (
        <Badge tone="danger" icon="ban">
          Bloklangan
        </Badge>
      )}
      {active && (lockedUntil ?? 0) > now && (
        <Badge tone="danger" icon="lock">
          Kirish yopiq
        </Badge>
      )}
      {weakPin && (
        <Badge tone="warning" icon="key">
          Eski PIN
        </Badge>
      )}
      {active && noAccess && <Badge tone="warning">Vakolat yo'q</Badge>}
    </>
  );
}

/** Oxirgi faollik: `undefined` — yuklanmoqda/noma'lum, `null` — hech kirmagan. */
export function LastActive({ at, now }: { at: number | null | undefined; now: number }) {
  if (at === undefined) return <span className="cab-muted">—</span>;
  if (at === null) return <span className="cab-muted">Hali kirmagan</span>;
  return <span title={new Date(at).toLocaleString('uz-UZ')}>{formatRelative(at, now)}</span>;
}
