import type { ReactNode } from 'react';

import { Icon } from '@/components/Icon';
import { Button, Skeleton } from '@/components/ui';
import { cx } from '@/components/ui/logic';
import { change } from '@/lib/cabinet/dashboard';
import { num, pct } from '@/lib/cabinet/format';
import { dayStartOf, type Period, periodDays, periodReachesNow } from '@/lib/cabinet/time';

/** "kechaga nisbatan", "oldingi 7 kunga nisbatan", "o'tgan oyning shu kunlariga nisbatan". */
export function compareLabel(period: Period, now: number): string {
  if (period.kind === 'day') return period.from === dayStartOf(now) ? 'kechaga nisbatan' : 'oldingi kunga nisbatan';
  if (period.kind === 'month') return periodReachesNow(period, now) ? 'o\'tgan oyning shu kunlariga nisbatan' : 'o\'tgan oyga nisbatan';
  return `oldingi ${periodDays(period)} kunga nisbatan`;
}

/**
 * O'zgarish belgisi. Rang strelka yo'nalishidan emas, MA'NOSIDAN:
 * tushum o'sishi — yaxshi (yashil), chiqim o'sishi — yomon (qizil),
 * ishbayi — betaraf (ko'p ish = ko'p haq). Rang yolg'iz emas: strelka
 * va ishora ham bor.
 */
export function Delta({
  current,
  previous,
  good,
  label,
  ready = true,
}: {
  current: number;
  previous: number;
  good: 'up' | 'down' | 'none';
  label: string;
  ready?: boolean;
}) {
  if (!ready) return <span className="cab-delta is-wait"><Skeleton width={64} height={14} /></span>;
  const c = change(current, previous);
  const dir = current > previous ? 'up' : current < previous ? 'down' : 'flat';
  const tone = dir === 'flat' || good === 'none' ? 'neutral' : dir === good ? 'good' : 'bad';
  const text = c === null ? 'yangi' : dir === 'flat' ? 'o\'zgarishsiz' : pct(c);
  return (
    <span className={cx('cab-delta', `is-${tone}`)} title={`${label}: oldin ${num(previous)}`}>
      {dir !== 'flat' && <Icon name={dir === 'up' ? 'arrow-up' : 'arrow-down'} size={12} />}
      <span className="cab-delta__value">{text}</span>
      <span className="cab-delta__label">{label}</span>
    </span>
  );
}

/** Katta pul qiymati: raqam yirik, "so'm" kichik. Manfiy — qizil. */
export function Money({ value, size = 'md', signed = false }: { value: number; size?: 'sm' | 'md' | 'lg' | 'xl'; signed?: boolean }) {
  const r = Math.round(value);
  return (
    <span className={cx('cab-money', `is-${size}`, r < 0 && 'is-negative')}>
      <span className="cab-money__num">{signed && r > 0 ? '+' : ''}{num(r)}</span>
      <span className="cab-money__unit">so'm</span>
    </span>
  );
}

/** Blok holati: yuklanmoqda / xato / hali ochilmagan — bir xil balandlikda. */
export function BlockState({
  loading,
  error,
  unavailable,
  unavailableText,
  onRetry,
  rows = 3,
  children,
}: {
  loading: boolean;
  error: string | null;
  unavailable?: boolean;
  unavailableText?: ReactNode;
  onRetry?: () => void;
  rows?: number;
  children: () => ReactNode;
}) {
  if (unavailable) {
    return (
      <div className="cab-state is-off">
        <Icon name="lock" size={18} />
        <p>{unavailableText ?? 'Bu ma\'lumot hali ochilmagan.'}</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="cab-state is-error" role="alert">
        <Icon name="error" size={18} />
        <p>{error}</p>
        {onRetry && (
          <Button size="sm" variant="outline" icon="refresh" onClick={onRetry}>
            Qayta urinish
          </Button>
        )}
      </div>
    );
  }
  if (loading) {
    return (
      <div className="cab-state is-loading" aria-busy="true" aria-label="Yuklanmoqda">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} height={18} width={`${90 - i * 12}%`} />
        ))}
      </div>
    );
  }
  return <>{children()}</>;
}

/** "Barchasi (24) →" — to'liq ro'yxatni panelda ochadi. */
export function MoreButton({ count, onClick, label = 'Barchasi' }: { count: number; onClick: () => void; label?: string }) {
  return (
    <button type="button" className="cab-more" onClick={onClick}>
      {label} <span className="cab-more__count">{num(count)}</span>
      <Icon name="chevron-right" size={16} />
    </button>
  );
}

/** Bo'sh holat — nima uchun bo'shligini aytadi. */
export function Empty({ icon = 'info', children }: { icon?: Parameters<typeof Icon>[0]['name']; children: ReactNode }) {
  return (
    <div className="cab-empty">
      <Icon name={icon} size={18} />
      <span>{children}</span>
    </div>
  );
}
