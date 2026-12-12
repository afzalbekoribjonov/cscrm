import type { ReactNode } from 'react';

import { compact, share, som } from '@/lib/cabinet/format';

export interface Segment {
  key: string;
  label: string;
  value: number;
  color: string;
}

/**
 * Butunning bo'laklari — bitta gorizontal chiziq (doira emas: uzunlikni
 * odam burchakdan aniqroq solishtiradi). Bo'laklar orasida 2px sirt
 * tirqishi. Har bir bo'lak izohda nomi, summasi va ulushi bilan —
 * rangga qaramasdan ham o'qiladi.
 */
export function MoneySplit({ segments, label }: { segments: Segment[]; label: string }) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  const parts = segments.filter((s) => s.value > 0);
  return (
    <div className="cab-split">
      <div
        className="cab-split__bar"
        role="img"
        aria-label={`${label}: ${parts.map((p) => `${p.label} ${som(p.value)} (${share(p.value / (total || 1))})`).join(', ')}`}
      >
        {total > 0 ? (
          parts.map((p) => <span key={p.key} style={{ flexGrow: p.value, background: p.color }} />)
        ) : (
          <span className="is-empty" />
        )}
      </div>
      <ul className="cab-split__legend">
        {segments.map((s) => (
          <li key={s.key} className={s.value > 0 ? undefined : 'is-zero'}>
            <i style={{ background: s.color }} aria-hidden="true" />
            <span className="cab-split__name">{s.label}</span>
            <span className="cab-split__value">{som(s.value)}</span>
            <span className="cab-split__share">{total > 0 ? share(Math.max(0, s.value) / total) : '—'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface RankRow {
  key: string;
  label: ReactNode;
  value: number;
  sub?: ReactNode;
  /** Shu qator ustunining rangi (berilmasa — umumiy `color`). */
  color?: string;
}

/**
 * Tartiblangan gorizontal ustunlar — kattalik (bitta rang). Qiymat
 * har doim matn bilan yoniga yoziladi; ustun faqat ko'zga yordam.
 */
export function RankBars({
  rows,
  format = som,
  color = 'var(--chart-1)',
  onRow,
}: {
  rows: RankRow[];
  format?: (v: number) => string;
  color?: string;
  onRow?: (key: string) => void;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="cab-rank">
      {rows.map((r) => {
        const body = (
          <>
            <span className="cab-rank__label">{r.label}</span>
            <span className="cab-rank__value">{format(r.value)}</span>
            <span className="cab-rank__track" aria-hidden="true">
              {/* Nol — ustun yo'q; kichik musbat qiymat ham ko'rinsin (1.5%). */}
              {r.value > 0 && <span style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%`, background: r.color ?? color }} />}
            </span>
            {r.sub && <span className="cab-rank__sub">{r.sub}</span>}
          </>
        );
        return (
          <li key={r.key}>
            {onRow ? (
              <button type="button" className="cab-rank__row" onClick={() => onRow(r.key)}>
                {body}
              </button>
            ) : (
              <div className="cab-rank__row">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Ixcham raqam + to'liq qiymat izohda ("12,5 mln" / "12 480 000 so'm"). */
export function CompactMoney({ value }: { value: number }) {
  return <span title={som(value)}>{compact(value)}</span>;
}
