import { type KeyboardEvent, type ReactElement, useState } from 'react';

import { visibleLabelIndexes } from '@/components/ui/logic';
import { compact, som } from '@/lib/cabinet/format';
import { type PieceKind, PIECE_KINDS } from '@/lib/cabinet/model';
import type { PayPoint } from '@/lib/cabinet/payroll';
import { PIECE_LABEL, WORK_KIND_META } from '@/lib/cabinet/staff';
import { dayLabel, WEEKDAY_NAMES, weekdayOf, ymdOf } from '@/lib/cabinet/time';

import { niceScale } from '../home/DailyChart';
import { useWidth } from '../staff/WorkChart';

const BAR_MAX = 22;
const RADIUS = 4;
const TOP = 12;
const X_AXIS = 26;
const LABEL_GAP = 34;
const SEG_GAP = 2;

/** Ish turi rangi — "Xodimlar" sahifasidagi grafiklar bilan bir xil (rang TURGA biriktirilgan). */
export const PAY_KIND_COLOR: Record<PieceKind, string> = {
  wash: WORK_KIND_META.wash.color,
  pack: WORK_KIND_META.pack.color,
  courier: WORK_KIND_META.courier.color,
  dispatch: WORK_KIND_META.dispatch.color,
};

/** Legenda: rang hech qachon yolg'iz emas — nomi yonida. */
export function PayLegend({ kinds }: { kinds: readonly PieceKind[] }) {
  return (
    <span className="cab-legend">
      {kinds.map((k) => (
        <span key={k}>
          <i className="is-bar" style={{ background: PAY_KIND_COLOR[k] }} />
          {PIECE_LABEL[k]}
        </span>
      ))}
    </span>
  );
}

/** Uchi yumaloq to'rtburchak: musbat — tepasi, manfiy — pasti. */
function roundedEnd(x: number, from: number, to: number, w: number, up: boolean): string {
  const h = Math.abs(to - from);
  if (h <= 0.5) return '';
  const r = Math.min(RADIUS, w / 2, h);
  return up
    ? `M${x},${from}V${to + r}Q${x},${to} ${x + r},${to}H${x + w - r}Q${x + w},${to} ${x + w},${to + r}V${from}Z`
    : `M${x},${from}V${to - r}Q${x},${to} ${x + r},${to}H${x + w - r}Q${x + w},${to} ${x + w},${to - r}V${from}Z`;
}

/**
 * Kunlik ishbayi: ustun — shu kungi ishbayi (so'm), ish turlari bo'yicha
 * qatlam. Qayta yuvish ushlanmasi yuvishdan ko'p bo'lgan kun — nol
 * chizig'idan pastga. Bitta o'q (so'm). Kun ustiga kelinsa — tarkibi.
 */
export function PayChart({ points, now, height = 240, kinds }: { points: PayPoint[]; now: number; height?: number; kinds: readonly PieceKind[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const visible = points.filter((p) => !p.future);
  const pos = (p: PayPoint) => PIECE_KINDS.reduce((s, k) => s + Math.max(0, p.byKind[k]), 0);
  const neg = (p: PayPoint) => PIECE_KINDS.reduce((s, k) => s + Math.min(0, p.byKind[k]), 0);
  const scale = niceScale(Math.min(0, ...visible.map(neg)), Math.max(0, ...visible.map(pos)), 4);
  const tickLabels = scale.ticks.map(compact);
  const gutter = Math.min(80, Math.max(30, Math.max(...tickLabels.map((t) => t.length)) * 6.6 + 12));
  const plotW = Math.max(0, width - gutter);
  const plotH = height - TOP - X_AXIS;
  const band = points.length > 0 ? plotW / points.length : 0;
  const barW = Math.max(3, Math.min(BAR_MAX, band * 0.62));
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
    else return;
    e.preventDefault();
    setActive(next);
  };

  /** Bir kunlik ustun: musbat bo'laklar noldan yuqoriga, manfiylari pastga. */
  const segments = (p: PayPoint, i: number) => {
    const x = cxOf(i) - barW / 2;
    const out: ReactElement[] = [];
    for (const dir of [1, -1] as const) {
      const parts = PIECE_KINDS.filter((k) => (dir > 0 ? p.byKind[k] > 0 : p.byKind[k] < 0));
      let acc = 0;
      parts.forEach((k, j) => {
        const from = acc;
        acc += p.byKind[k];
        const last = j === parts.length - 1;
        const a = y(from) - (j > 0 ? (dir * SEG_GAP) / 2 : 0);
        const b = y(acc) + (last ? 0 : (dir * SEG_GAP) / 2);
        const d = last
          ? roundedEnd(x, a, b, barW, dir > 0)
          : Math.abs(a - b) > 0.5
            ? `M${x},${a}V${b}H${x + barW}V${a}Z`
            : '';
        if (d) out.push(<path key={`${k}${dir}`} className={`ui-chart__bar${active === i ? ' is-active' : ''}`} d={d} fill={PAY_KIND_COLOR[k]} />);
      });
    }
    return out;
  };

  const ap = active !== null ? points[active] : undefined;
  const tipOnLeft = active !== null && cxOf(active) > width / 2;
  const tipLeft = active !== null ? cxOf(active) + (tipOnLeft ? -14 : 14) : 0;
  const shownKinds = PIECE_KINDS.filter((k) => kinds.includes(k));

  return (
    <div ref={ref} className="ui-chart cab-daily cab-work-chart" style={{ height }}>
      {width > 0 && (
        <svg
          className="ui-chart__plot"
          width={width}
          height={height}
          role="group"
          aria-label={`Kunlik ishbayi, ${visible.length} kun. Strelkalar bilan ko'ring.`}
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
              {segments(p, i)}
              {shown.has(i) && (
                <text className="ui-chart__tick" x={cxOf(i)} y={height - 7} textAnchor="middle">
                  {ymdOf(p.day).d}
                </text>
              )}
            </g>
          ))}

          {active !== null && ap && !ap.future && <line className="cab-daily__cursor" x1={cxOf(active)} x2={cxOf(active)} y1={TOP} y2={TOP + plotH} />}

          {points.map((p, i) => (
            <rect
              key={`hit${p.day}`}
              x={gutter + band * i}
              y={TOP}
              width={band}
              height={plotH + X_AXIS}
              fill="transparent"
              onPointerEnter={() => setActive(i)}
              onPointerDown={() => setActive(i)}
            />
          ))}
          {/* Nol chizig'i ustunlar ustida — manfiy kun aniq ko'rinsin. */}
          {scale.lo < 0 && <line className="cab-daily__zero" x1={gutter} x2={width} y1={zeroY} y2={zeroY} />}
        </svg>
      )}

      {ap && active !== null && (
        <div className={`ui-chart__tip cab-daily__tip${tipOnLeft ? ' is-left' : ''}`} style={{ left: tipLeft, top: TOP }}>
          <span className="cab-daily__tip-day">
            {dayLabel(ap.day, now)}, {WEEKDAY_NAMES[weekdayOf(ap.day)]}
          </span>
          {ap.future ? (
            <span className="ui-chart__tip-label">Hali kelmagan kun</span>
          ) : shownKinds.every((k) => ap.byKind[k] === 0) ? (
            <span className="ui-chart__tip-label">Ishbayi yozilmagan</span>
          ) : (
            <dl className="cab-daily__tip-rows">
              {shownKinds
                .filter((k) => ap.byKind[k] !== 0)
                .map((k) => (
                  <div key={k}>
                    <dt>
                      <i style={{ background: PAY_KIND_COLOR[k] }} />
                      {PIECE_LABEL[k]}
                    </dt>
                    <dd className={ap.byKind[k] < 0 ? 'cab-neg' : undefined}>{som(ap.byKind[k])}</dd>
                  </div>
                ))}
              <div className="is-total">
                <dt>Jami ishbayi</dt>
                <dd>{som(ap.total)}</dd>
              </div>
            </dl>
          )}
        </div>
      )}

      <div className="ui-sr-only" aria-live="polite">
        {ap && !ap.future ? `${dayLabel(ap.day, now)}: ishbayi ${som(ap.total)}` : ''}
      </div>
    </div>
  );
}
