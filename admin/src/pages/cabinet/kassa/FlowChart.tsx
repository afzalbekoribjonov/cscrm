import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { visibleLabelIndexes } from '@/components/ui/logic';
import { compact, som } from '@/lib/cabinet/format';
import type { FlowPoint } from '@/lib/cabinet/kassa-view';
import { dayLabel, WEEKDAY_NAMES, weekdayOf, ymdOf } from '@/lib/cabinet/time';

import { niceScale } from '../home/DailyChart';

/** Konteyner kengligi — chart haqiqiy pikselda chiziladi. */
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

export const FLOW = {
  inflow: { label: 'Kassaga kirdi', color: 'var(--chart-1)' },
  outflow: { label: 'Kassadan chiqdi', color: 'var(--chart-2)' },
} as const;

const BAR_MAX = 22;
const RADIUS = 4;
const TOP = 10;
const X_AXIS = 24;
const LABEL_GAP = 34;
const GAP = 1;

/** Uchi yumaloq ustun: `up` — noldan yuqoriga, aks holda pastga. Asosi nolda to'g'ri. */
function bar(x: number, w: number, base: number, end: number, up: boolean): string {
  const h = Math.abs(end - base);
  if (h <= 0.5) return '';
  const r = Math.min(RADIUS, w / 2, h);
  if (up) {
    return `M${x},${base}V${end + r}Q${x},${end} ${x + r},${end}H${x + w - r}Q${x + w},${end} ${x + w},${end + r}V${base}Z`;
  }
  return `M${x},${base}V${end - r}Q${x},${end} ${x + r},${end}H${x + w - r}Q${x + w},${end} ${x + w},${end - r}V${base}Z`;
}

/**
 * Kassa oqimi kunlar bo'yicha: noldan yuqorida — kirgan pul, pastda —
 * chiqqan pul. Ikkalasi ham so'm — BITTA o'q. Kun ustiga kelinsa —
 * kirim, chiqim va sof o'zgarish; bosilsa — o'sha kun tanlanadi.
 */
export function FlowChart({
  points,
  now,
  onSelect,
  height = 220,
}: {
  points: FlowPoint[];
  now: number;
  onSelect?: (day: number) => void;
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const visible = points.filter((p) => !p.future);
  const maxV = Math.max(0, ...visible.map((p) => p.inflow));
  const minV = Math.min(0, ...visible.map((p) => -p.outflow));
  const scale = niceScale(minV, maxV, 4);
  const tickLabels = scale.ticks.map(compact);
  const gutter = Math.min(80, Math.max(30, Math.max(...tickLabels.map((t) => t.length)) * 6.6 + 12));
  const plotW = Math.max(0, width - gutter);
  const plotH = height - TOP - X_AXIS;
  const band = points.length > 0 ? plotW / points.length : 0;
  const barW = Math.max(3, Math.min(BAR_MAX, band * 0.6));
  const y = (v: number) => TOP + plotH * (1 - (v - scale.lo) / (scale.hi - scale.lo || 1));
  const cxOf = (i: number) => gutter + band * i + band / 2;
  const zeroY = y(0);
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

  const ap = active !== null ? points[active] : undefined;
  const tipOnLeft = active !== null && cxOf(active) > width / 2;
  const tipLeft = active !== null ? cxOf(active) + (tipOnLeft ? -14 : 14) : 0;

  return (
    <div ref={ref} className="ui-chart cab-daily cab-flow-chart" style={{ height }}>
      {width > 0 && (
        <svg
          className="ui-chart__plot"
          width={width}
          height={height}
          role="group"
          aria-label={`Kassa oqimi kunlar bo'yicha, ${visible.length} kun. Strelkalar bilan ko'ring, Enter — kunni tanlash.`}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onFocus={() => setActive((a) => a ?? lastIdx)}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
        >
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
              <path
                className={`ui-chart__bar${active === i ? ' is-active' : ''}`}
                d={bar(cxOf(i) - barW / 2, barW, zeroY - GAP, y(p.inflow), true)}
                fill={FLOW.inflow.color}
              />
              <path
                className={`ui-chart__bar${active === i ? ' is-active' : ''}`}
                d={bar(cxOf(i) - barW / 2, barW, zeroY + GAP, y(-p.outflow), false)}
                fill={FLOW.outflow.color}
              />
              {shown.has(i) && (
                <text className="ui-chart__tick" x={cxOf(i)} y={height - 7} textAnchor="middle">
                  {ymdOf(p.day).d}
                </text>
              )}
            </g>
          ))}

          {active !== null && ap && !ap.future && (
            <line className="cab-daily__cursor" x1={cxOf(active)} x2={cxOf(active)} y1={TOP} y2={TOP + plotH} />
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
          ) : (
            <dl className="cab-daily__tip-rows">
              <div>
                <dt><i style={{ background: FLOW.inflow.color }} />Kirdi</dt>
                <dd>{som(ap.inflow)}</dd>
              </div>
              <div>
                <dt><i style={{ background: FLOW.outflow.color }} />Chiqdi</dt>
                <dd>{som(-ap.outflow)}</dd>
              </div>
              <div className="is-total">
                <dt>Sof o'zgarish</dt>
                <dd>{som(ap.net)}</dd>
              </div>
            </dl>
          )}
        </div>
      )}

      <div className="ui-sr-only" aria-live="polite">
        {ap && !ap.future ? `${dayLabel(ap.day, now)}: kirdi ${som(ap.inflow)}, chiqdi ${som(ap.outflow)}` : ''}
      </div>
    </div>
  );
}
