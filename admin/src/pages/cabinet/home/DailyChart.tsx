import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { visibleLabelIndexes } from '@/components/ui/logic';
import type { TrendPoint } from '@/lib/cabinet/dashboard';
import { compact, som } from '@/lib/cabinet/format';
import { dayLabel, WEEKDAY_NAMES, weekdayOf, ymdOf } from '@/lib/cabinet/time';

/** Konteyner kengligi — chart haqiqiy pikselda chiziladi (cho'zilmaydi). */
function useWidth<T extends HTMLElement>() {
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

/** Manfiy qiymatlarni ham qamraydigan "chiroyli" o'q: 0 har doim chiziqda. */
export function niceScale(min: number, max: number, target = 4): { lo: number; hi: number; ticks: number[] } {
  const lo0 = Math.min(0, min);
  const hi0 = Math.max(0, max);
  const span = hi0 - lo0;
  if (!(span > 0)) return { lo: 0, hi: 1, ticks: [0] };
  const rough = span / target;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const r = rough / mag;
  const step = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag;
  // +1e-9: aniq karrali qiymat (0, −500) bir qadam pastga tushib ketmasin.
  // "+ 0": −0 → 0 (yorliqda "−0" chiqmasin).
  const lo = Math.floor(lo0 / step + 1e-9) * step + 0;
  const hi = Math.ceil(hi0 / step - 1e-9) * step + 0;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toPrecision(12)));
  return { lo, hi, ticks };
}

const BAR_MAX = 24;
const RADIUS = 4;
const TOP = 12;
const X_AXIS = 26;
const LABEL_GAP = 34;

/** Uchi yumaloq, asosi to'g'ri ustun (faqat musbat). */
function barPath(x: number, top: number, w: number, base: number): string {
  const h = base - top;
  if (h <= 0.5) return '';
  const r = Math.min(RADIUS, w / 2, h);
  return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${base}Z`;
}

/**
 * Sahifa bo'ylab har bir tushunchaning O'Z rangi (rang — tushunchaga,
 * tartibga emas): tushum — 1, chiqim — 2, sof tushum — 3, ishbayi — 4.
 * "Sof tushum" kartadagi tarkib chizig'ida ham, bu grafikda ham bir xil.
 */
export const SERIES = {
  income: { label: 'Tushum', color: 'var(--chart-1)' },
  net: { label: 'Sof tushum', color: 'var(--chart-3)' },
} as const;

/**
 * Kunlik dinamika: ustun — tushum, chiziq — sof tushum (tushum − chiqim
 * − ishbayi). Ikkalasi ham so'm — BITTA o'q (ikki o'qli chart chalg'itadi).
 * Sof tushum manfiy bo'lishi mumkin (ijara to'langan kun) — o'q noldan
 * pastga ham tushadi va nol chizig'i ajralib turadi.
 *
 * Kun ustiga kelinsa — o'sha kunning to'liq hisobi; bosilsa — o'sha kun
 * tanlanadi (sahifa shu kun hisobotiga o'tadi).
 */
export function DailyChart({
  points,
  height = 260,
  onSelect,
  highlightPeriod,
  now,
}: {
  points: TrendPoint[];
  height?: number;
  onSelect?: (day: number) => void;
  /** Bitta kun tanlanganda — o'sha kun ajratib ko'rsatiladi. */
  highlightPeriod: boolean;
  now: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const visible = points.filter((p) => !p.future);
  const maxV = Math.max(0, ...visible.map((p) => Math.max(p.income, p.net)));
  const minV = Math.min(0, ...visible.map((p) => p.net));
  const scale = niceScale(minV, maxV, 4);
  const tickLabels = scale.ticks.map(compact);
  const gutter = Math.min(80, Math.max(30, Math.max(...tickLabels.map((t) => t.length)) * 6.6 + 12));
  const plotW = Math.max(0, width - gutter);
  const plotH = height - TOP - X_AXIS;
  const band = points.length > 0 ? plotW / points.length : 0;
  const barW = Math.max(3, Math.min(BAR_MAX, band * 0.58));
  const y = (v: number) => TOP + plotH * (1 - (v - scale.lo) / (scale.hi - scale.lo || 1));
  const cxOf = (i: number) => gutter + band * i + band / 2;
  const zeroY = y(0);

  const shown = new Set(visibleLabelIndexes(points.length, Math.max(1, Math.floor(plotW / LABEL_GAP))));
  const linePts = points.map((p, i) => ({ p, i })).filter(({ p }) => !p.future);
  const linePath = linePts.map(({ p, i }, k) => `${k ? 'L' : 'M'}${cxOf(i)},${y(p.net)}`).join('');

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (points.length === 0) return;
    const last = Math.max(0, linePts.length ? linePts[linePts.length - 1]!.i : points.length - 1);
    const cur = active ?? last;
    let next = cur;
    if (e.key === 'ArrowRight') next = Math.min(last, cur + 1);
    else if (e.key === 'ArrowLeft') next = Math.max(0, cur - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    else if ((e.key === 'Enter' || e.key === ' ') && active !== null) {
      e.preventDefault();
      const p = points[active];
      if (p && !p.future) onSelect?.(p.day);
      return;
    } else return;
    e.preventDefault();
    setActive(next);
  };

  const ap = active !== null ? points[active] : undefined;
  // Izoh kursorning YONIDA (ustida emas) — tanlangan ustun ko'rinib turadi.
  const tipOnLeft = active !== null && cxOf(active) > width / 2;
  const tipLeft = active !== null ? cxOf(active) + (tipOnLeft ? -14 : 14) : 0;
  const hasNegative = scale.lo < 0;

  return (
    <div ref={ref} className="ui-chart cab-daily" style={{ height }}>
      {width > 0 && (
        <svg
          className="ui-chart__plot"
          width={width}
          height={height}
          role="group"
          aria-label={`Kunlik tushum va sof tushum, ${visible.length} kun. Kunlarni chap va o'ng strelkalar bilan ko'ring, Enter — kunni tanlash.`}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onFocus={() => setActive((a) => a ?? (linePts.at(-1)?.i ?? null))}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
        >
          {/* Tanlangan kun — orqa fonda yengil tasma. */}
          {highlightPeriod &&
            points.map((p, i) =>
              p.inPeriod ? (
                <rect key={`hl${i}`} className="cab-daily__hl" x={gutter + band * i} y={TOP - 6} width={band} height={plotH + 6} rx={6} />
              ) : null,
            )}

          {scale.ticks.map((t, i) => (
            <g key={t}>
              <line className={t === 0 && hasNegative ? 'cab-daily__zero' : 'ui-chart__grid'} x1={gutter} x2={width} y1={y(t)} y2={y(t)} />
              <text className="ui-chart__tick" x={gutter - 8} y={y(t)} dy="0.32em" textAnchor="end">
                {tickLabels[i]}
              </text>
            </g>
          ))}

          {points.map((p, i) => (
            <g key={p.day} className={p.future ? 'is-future' : undefined}>
              <path
                className={`ui-chart__bar${active === i ? ' is-active' : ''}${highlightPeriod && !p.inPeriod ? ' is-context' : ''}`}
                d={barPath(cxOf(i) - barW / 2, y(Math.max(0, p.income)), barW, zeroY)}
                fill={SERIES.income.color}
              />
              {shown.has(i) && (
                <text className={`ui-chart__tick${p.inPeriod && highlightPeriod ? ' is-strong' : ''}`} x={cxOf(i)} y={height - 8} textAnchor="middle">
                  {ymdOf(p.day).d}
                </text>
              )}
            </g>
          ))}

          {linePts.length > 1 && (
            <path className="cab-daily__line" d={linePath} fill="none" stroke={SERIES.net.color} />
          )}
          {/* Bitta nuqtali chiziq ko'rinmaydi — nuqta bilan. */}
          {linePts.length === 1 && (
            <circle cx={cxOf(linePts[0]!.i)} cy={y(linePts[0]!.p.net)} r={4} fill={SERIES.net.color} />
          )}

          {active !== null && ap && !ap.future && (
            <>
              <line className="cab-daily__cursor" x1={cxOf(active)} x2={cxOf(active)} y1={TOP} y2={TOP + plotH} />
              <circle className="cab-daily__dot" cx={cxOf(active)} cy={y(ap.net)} r={4.5} fill={SERIES.net.color} />
            </>
          )}

          {/* Bosiladigan maydon ustundan katta — butun tasma. */}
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
          ) : (
            <dl className="cab-daily__tip-rows">
              <div>
                <dt><i style={{ background: SERIES.income.color }} />Tushum</dt>
                <dd>{som(ap.income)}</dd>
              </div>
              <div>
                <dt>Chiqim</dt>
                <dd>{som(-ap.expenses)}</dd>
              </div>
              <div>
                <dt>Ishbayi</dt>
                <dd>{som(-ap.piece)}</dd>
              </div>
              <div className="is-total">
                <dt><i className="is-line" style={{ background: SERIES.net.color }} />Sof tushum</dt>
                <dd>{som(ap.net)}</dd>
              </div>
            </dl>
          )}
        </div>
      )}

      <div className="ui-sr-only" aria-live="polite">
        {ap && !ap.future ? `${dayLabel(ap.day, now)}: tushum ${som(ap.income)}, sof tushum ${som(ap.net)}` : ''}
      </div>
    </div>
  );
}
