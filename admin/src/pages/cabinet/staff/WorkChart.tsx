import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';

import { visibleLabelIndexes } from '@/components/ui/logic';
import { num, som } from '@/lib/cabinet/format';
import { type PieceKind, PIECE_KINDS } from '@/lib/cabinet/model';
import { type KindCounts, WORK_KIND_META, type WorkPoint } from '@/lib/cabinet/staff';
import { dayLabel, WEEKDAY_NAMES, weekdayOf, ymdOf } from '@/lib/cabinet/time';

import { niceScale } from '../home/DailyChart';

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Sanoq o'qi: kichik sonlarda butun qadam (0,5 ta ish bo'lmaydi). */
export function countScale(max: number): { lo: number; hi: number; ticks: number[] } {
  if (max <= 4) {
    const hi = Math.max(1, Math.ceil(max));
    return { lo: 0, hi, ticks: Array.from({ length: hi + 1 }, (_, i) => i) };
  }
  const s = niceScale(0, max, 4);
  const step = s.ticks.length > 1 ? s.ticks[1]! - s.ticks[0]! : 1;
  if (Number.isInteger(step)) return s;
  // 2,5 qadam (masalan, 9 ta ishda) — butun 3 ga.
  const whole = Math.ceil(step);
  const hi = Math.ceil(max / whole) * whole;
  return { lo: 0, hi, ticks: Array.from({ length: hi / whole + 1 }, (_, i) => i * whole) };
}

/** Legenda — rang hech qachon yolg'iz emas: nomi yonida. */
export function KindLegend({ kinds = PIECE_KINDS }: { kinds?: readonly PieceKind[] }) {
  return (
    <span className="cab-legend">
      {kinds.map((k) => (
        <span key={k}>
          <i className="is-bar" style={{ background: WORK_KIND_META[k].color }} />
          {WORK_KIND_META[k].label}
        </span>
      ))}
    </span>
  );
}

const BAR_MAX = 24;
const RADIUS = 4;
const TOP = 12;
const X_AXIS = 26;
const LABEL_GAP = 34;
/** Bo'laklar orasidagi sirt rangidagi tirqish. */
const SEG_GAP = 2;

/** Faqat tepasi yumaloq to'rtburchak (eng yuqori bo'lak). */
function topRounded(x: number, top: number, w: number, base: number): string {
  const h = base - top;
  if (h <= 0.5) return '';
  const r = Math.min(RADIUS, w / 2, h);
  return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${base}Z`;
}

/**
 * Xodimning kunlik ishi: ustun — bajarilgan ishlar soni, ish turlari
 * bo'yicha qatlam (pastdan: yuvish, qadoqlash, dastavka, qabul). Kun
 * ustiga kelinsa — tarkibi va shu kungi ishbayi; bosilsa — o'sha kun
 * tanlanadi. Bitta o'q (soni).
 */
export function WorkChart({
  points,
  now,
  onSelect,
  selectedDay,
  showEarned,
  height = 240,
}: {
  points: WorkPoint[];
  now: number;
  onSelect?: (day: number) => void;
  /** Kun davri tanlangan bo'lsa — shu ustun ajratib ko'rsatiladi. */
  selectedDay?: number;
  /** Ishbayi hisobga kiradimi (tooltipda summa ko'rsatish uchun). */
  showEarned: boolean;
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const visible = points.filter((p) => !p.future);
  const scale = countScale(Math.max(0, ...visible.map((p) => p.total)));
  const tickLabels = scale.ticks.map((t) => num(t));
  const gutter = Math.max(28, Math.max(...tickLabels.map((t) => t.length)) * 7 + 12);
  const plotW = Math.max(0, width - gutter);
  const plotH = height - TOP - X_AXIS;
  const band = points.length > 0 ? plotW / points.length : 0;
  const barW = Math.max(3, Math.min(BAR_MAX, band * 0.62));
  const y = (v: number) => TOP + plotH * (1 - (v - scale.lo) / (scale.hi - scale.lo || 1));
  const cxOf = (i: number) => gutter + band * i + band / 2;
  const baseY = y(0);
  const shown = new Set(visibleLabelIndexes(points.length, Math.max(1, Math.floor(plotW / LABEL_GAP))));
  const lastIdx = (() => {
    for (let i = points.length - 1; i >= 0; i--) if (!points[i]!.future) return i;
    return points.length - 1;
  })();

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (points.length === 0) return;
    const cur = active ?? lastIdx;
    let next = cur;
    if (e.key === 'ArrowRight') next = Math.min(lastIdx, cur + 1);
    else if (e.key === 'ArrowLeft') next = Math.max(0, cur - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = lastIdx;
    else if ((e.key === 'Enter' || e.key === ' ') && active !== null) {
      e.preventDefault();
      const p = points[active];
      if (p && !p.future) onSelect?.(p.day);
      return;
    } else return;
    e.preventDefault();
    setActive(next);
  };

  /** Bir kunlik ustun bo'laklari: pastdan yuqoriga, tirqish bilan. */
  const segments = (p: WorkPoint, i: number) => {
    const kinds = PIECE_KINDS.filter((k) => p.counts[k] > 0);
    let acc = 0;
    return kinds.map((k, j) => {
      const from = acc;
      acc += p.counts[k];
      const bottom = y(from) - (j > 0 ? SEG_GAP / 2 : 0);
      const top = y(acc) + (j < kinds.length - 1 ? SEG_GAP / 2 : 0);
      const x = cxOf(i) - barW / 2;
      const d = j === kinds.length - 1 ? topRounded(x, top, barW, bottom) : bottom - top > 0.5 ? `M${x},${bottom}V${top}H${x + barW}V${bottom}Z` : '';
      return d ? <path key={k} className={`ui-chart__bar${active === i ? ' is-active' : ''}`} d={d} fill={WORK_KIND_META[k].color} /> : null;
    });
  };

  const ap = active !== null ? points[active] : undefined;
  const tipOnLeft = active !== null && cxOf(active) > width / 2;
  const tipLeft = active !== null ? cxOf(active) + (tipOnLeft ? -14 : 14) : 0;
  const selectedIdx = selectedDay === undefined ? -1 : points.findIndex((p) => p.day === selectedDay);

  return (
    <div ref={ref} className="ui-chart cab-daily cab-work-chart" style={{ height }}>
      {width > 0 && (
        <svg
          className="ui-chart__plot"
          width={width}
          height={height}
          role="group"
          aria-label={`Kunlik ish, ${visible.length} kun. Strelkalar bilan ko'ring, Enter — kunni tanlash.`}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onFocus={() => setActive((a) => a ?? lastIdx)}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
        >
          {selectedIdx >= 0 && (
            <rect className="cab-work-chart__sel" x={gutter + band * selectedIdx + 1} y={TOP - 4} width={Math.max(0, band - 2)} height={plotH + 4} rx={6} />
          )}
          {scale.ticks.map((t, i) => (
            <g key={t}>
              <line className={t === 0 ? 'cab-daily__zero' : 'ui-chart__grid'} x1={gutter} x2={width} y1={y(t)} y2={y(t)} />
              <text className="ui-chart__tick" x={gutter - 8} y={y(t)} dy="0.32em" textAnchor="end">
                {tickLabels[i]}
              </text>
            </g>
          ))}

          {points.map((p, i) => (
            <g key={p.day} className={p.future ? 'is-future' : undefined}>
              {segments(p, i)}
              {shown.has(i) && (
                <text className={`ui-chart__tick${i === selectedIdx ? ' is-strong' : ''}`} x={cxOf(i)} y={height - 7} textAnchor="middle">
                  {ymdOf(p.day).d}
                </text>
              )}
            </g>
          ))}

          {active !== null && ap && !ap.future && (
            <line className="cab-daily__cursor" x1={cxOf(active)} x2={cxOf(active)} y1={TOP} y2={baseY} />
          )}

          {points.map((p, i) => (
            <rect
              key={`hit${p.day}`}
              x={gutter + band * i}
              y={TOP}
              width={band}
              height={plotH + X_AXIS}
              fill="transparent"
              style={{ cursor: p.future || !onSelect ? 'default' : 'pointer' }}
              onPointerEnter={() => setActive(i)}
              onPointerDown={() => setActive(i)}
              onClick={() => !p.future && onSelect?.(p.day)}
            />
          ))}
        </svg>
      )}

      {ap && active !== null && (
        <div className={`ui-chart__tip cab-daily__tip${tipOnLeft ? ' is-left' : ''}`} style={{ left: tipLeft, top: TOP }}>
          <span className="cab-daily__tip-day">
            {dayLabel(ap.day, now)}, {WEEKDAY_NAMES[weekdayOf(ap.day)]}
          </span>
          {ap.future ? (
            <span className="ui-chart__tip-label">Hali kelmagan kun</span>
          ) : ap.total === 0 ? (
            <span className="ui-chart__tip-label">Ish yozilmagan</span>
          ) : (
            <dl className="cab-daily__tip-rows">
              {PIECE_KINDS.filter((k) => ap.counts[k] > 0).map((k) => (
                <div key={k}>
                  <dt>
                    <i style={{ background: WORK_KIND_META[k].color }} />
                    {WORK_KIND_META[k].label}
                  </dt>
                  <dd>{num(ap.counts[k])}</dd>
                </div>
              ))}
              <div className="is-total">
                <dt>Jami ish</dt>
                <dd>{num(ap.total)}</dd>
              </div>
              {showEarned && (
                <div>
                  <dt>Ishbayi</dt>
                  <dd>{som(ap.earned)}</dd>
                </div>
              )}
            </dl>
          )}
        </div>
      )}

      <div className="ui-sr-only" aria-live="polite">
        {ap && !ap.future ? `${dayLabel(ap.day, now)}: ${num(ap.total)} ta ish` : ''}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Jamoa: kim qancha ishladi                                           */
/* ------------------------------------------------------------------ */

export interface TeamWorkRow {
  id: string;
  name: string;
  counts: KindCounts;
  total: number;
  /** Profil havolasi (davr saqlanadi). */
  to: string;
  muted?: boolean;
}

/**
 * Har bir xodim — bitta gorizontal ustun, ish turlari bo'yicha qatlam.
 * Uzunlik — eng ko'p ishlagan xodimga nisbatan. Tagida — sonlar bilan
 * (rang yolg'iz emas, telefonda ham o'qiladi).
 */
export function TeamWork({ rows }: { rows: TeamWorkRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <ol className="cab-team-work">
      {rows.map((r) => {
        const kinds = PIECE_KINDS.filter((k) => r.counts[k] > 0);
        return (
          <li key={r.id} className={r.muted ? 'is-muted' : undefined}>
            <div className="cab-team-work__head">
              <Link className="cab-team-work__name" to={r.to}>
                {r.name}
              </Link>
              <b className="cab-team-work__total">{num(r.total)}</b>
            </div>
            <div className="cab-team-work__track" aria-hidden="true">
              <div className="cab-team-work__fill" style={{ width: `${(r.total / max) * 100}%` }}>
                {kinds.map((k) => (
                  <span key={k} style={{ flexGrow: r.counts[k], background: WORK_KIND_META[k].color }} />
                ))}
              </div>
            </div>
            <span className="cab-team-work__sub">{kinds.map((k) => `${WORK_KIND_META[k].label} ${num(r.counts[k])}`).join(' · ')}</span>
          </li>
        );
      })}
    </ol>
  );
}
