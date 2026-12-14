import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import { Button, Dialog, IconButton } from '@/components/ui';
import { cx } from '@/components/ui/logic';
import { useHistoryIn, useOrdersIn } from '@/lib/cabinet/data/queries';
import { heatLevels } from '@/lib/cabinet/dashboard';
import { deliveryIncome, historyIncome } from '@/lib/cabinet/finance';
import { compact, som } from '@/lib/cabinet/format';
import {
  addDays,
  DAY,
  dayLabel,
  dayPeriod,
  dayStartFromYmd,
  dayStartOf,
  daysInMonth,
  MAX_RANGE_DAYS,
  monthLabel,
  monthPeriod,
  type Period,
  periodLabel,
  rangePeriod,
  WEEKDAY_SHORT,
  weekdayOf,
  ymdOf,
} from '@/lib/cabinet/time';

type Mode = 'day' | 'range' | 'month';

const MODES: { id: Mode; label: string }[] = [
  { id: 'day', label: 'Kun' },
  { id: 'range', label: 'Oraliq' },
  { id: 'month', label: 'Oy' },
];

export const SHORT_MONTHS = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyn', 'Iyl', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'];

/**
 * Ko'rsatilayotgan oy kunlarining tushumi — kalendar "issiqlik" rangi
 * uchun. Faqat kalendar ochiq bo'lganda so'raladi; oy davri bilan bir
 * xil so'rov — "Shu oy" tanlangan bo'lsa ma'lumot qayta yuklanmaydi.
 */
function useMonthIncome(y: number, m: number, enabled: boolean): Map<number, number> | null {
  const p = enabled ? monthPeriod(y, m) : null;
  const delivered = useOrdersIn('deliveredAt', p);
  const history = useHistoryIn(p);
  return useMemo(() => {
    if (!delivered.data || !history.data) return null;
    const out = new Map<number, number>();
    const add = (t: number | undefined, v: number) => {
      if (t === undefined || v <= 0) return;
      const d = dayStartOf(t);
      out.set(d, (out.get(d) ?? 0) + v);
    };
    for (const o of delivered.data) add(o.deliveredAt, deliveryIncome(o));
    for (const h of history.data) add(h.at, historyIncome(h));
    return out;
  }, [delivered.data, history.data]);
}

/**
 * Davr tanlash kalendari: kun, oraliq yoki oy.
 *
 *  * kelajak kunlari tanlanmaydi;
 *  * oraliq eng ko'pi [MAX_RANGE_DAYS] kun — boshlang'ich kun tanlangach,
 *    undan uzoqdagi kunlar o'chadi (nega bosilmasligi ko'rinib turadi);
 *  * har bir kun tushumi bo'yicha rang oladi — qaysi kun kuchli bo'lgani
 *    bir qarashda ko'rinadi; aniq summa — kun ustida;
 *  * klaviatura: strelkalar — kun/hafta, PageUp/PageDown — oy, Enter.
 */
export function CalendarDialog({
  open,
  onClose,
  period,
  now,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  period: Period;
  now: number;
  onPick: (p: Period) => void;
}) {
  const today = dayStartOf(now);
  const [mode, setMode] = useState<Mode>(period.kind);
  const [view, setView] = useState(() => ymdOf(period.to));
  const [focusDay, setFocusDay] = useState(period.to);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [draft, setDraft] = useState<Period | null>(period.kind === 'range' ? period : null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  // Har ochilishda joriy davrdan boshlanadi.
  useEffect(() => {
    if (!open) return;
    setMode(period.kind);
    setView(ymdOf(period.to));
    setFocusDay(period.to);
    setAnchor(null);
    setHover(null);
    setDraft(period.kind === 'range' ? period : null);
  }, [open, period]);

  const income = useMonthIncome(view.y, view.m, open && mode !== 'month');
  const levels = useMemo(() => (income ? heatLevels(income) : new Map<number, number>()), [income]);

  const canNext = view.y * 12 + view.m < ymdOf(now).y * 12 + ymdOf(now).m;
  const shiftView = (dir: -1 | 1) => {
    const total = view.y * 12 + (view.m - 1) + dir;
    setView({ y: Math.floor(total / 12), m: (total % 12) + 1, d: 1 });
  };
  const shiftYear = (dir: -1 | 1) => setView((v) => ({ ...v, y: v.y + dir }));

  // Oy to'ri: dushanbadan boshlanadi.
  const first = dayStartFromYmd(view.y, view.m, 1);
  const lead = weekdayOf(first);
  const count = daysInMonth(view.y, view.m);
  const cells: (number | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: count }, (_, i) => addDays(first, i)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const rangeLimitOk = (d: number) => anchor === null || Math.abs(d - anchor) / DAY < MAX_RANGE_DAYS;
  const disabled = (d: number) => d > today || (mode === 'range' && !rangeLimitOk(d));

  const preview: Period | null =
    mode === 'range' && anchor !== null ? rangePeriod(anchor, hover ?? anchor) : mode === 'range' ? draft : null;

  const inSelection = (d: number): 'start' | 'end' | 'mid' | 'single' | null => {
    const p = mode === 'range' ? preview : mode === 'day' ? (period.kind === 'day' ? period : null) : null;
    if (!p || d < p.from || d > p.to) return null;
    if (p.from === p.to) return 'single';
    if (d === p.from) return 'start';
    if (d === p.to) return 'end';
    return 'mid';
  };

  const pickDay = (d: number) => {
    if (disabled(d)) return;
    if (mode === 'day') {
      onPick(dayPeriod(d));
      onClose();
      return;
    }
    if (anchor === null) {
      setAnchor(d);
      setDraft(null);
    } else {
      setDraft(rangePeriod(anchor, d));
      setAnchor(null);
      setHover(null);
    }
  };

  const moveFocus = (d: number) => {
    const clamped = Math.min(d, today);
    setFocusDay(clamped);
    const { y, m } = ymdOf(clamped);
    if (y !== view.y || m !== view.m) setView({ y, m, d: 1 });
    requestAnimationFrame(() => gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${clamped}"]`)?.focus());
  };

  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in steps) {
      e.preventDefault();
      moveFocus(addDays(focusDay, steps[e.key]!));
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      const { y, m, d } = ymdOf(focusDay);
      const total = y * 12 + (m - 1) + (e.key === 'PageUp' ? -1 : 1);
      const ny = Math.floor(total / 12);
      const nm = (total % 12) + 1;
      moveFocus(dayStartFromYmd(ny, nm, Math.min(d, daysInMonth(ny, nm))));
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const wd = weekdayOf(focusDay);
      moveFocus(addDays(focusDay, e.key === 'Home' ? -wd : 6 - wd));
    }
  };

  // Fokusdagi kun ko'rinayotgan oyda bo'lmasa — oyning birinchi kuni.
  const focusInView = ymdOf(focusDay).y === view.y && ymdOf(focusDay).m === view.m ? focusDay : Math.min(first, today);

  const footer =
    mode === 'range' ? (
      <>
        <span className="cab-cal__summary" aria-live="polite">
          {anchor !== null
            ? 'Oxirgi kunni tanlang'
            : draft
              ? `${periodLabel(draft, now)} · ${Math.round((draft.to - draft.from) / DAY) + 1} kun`
              : 'Boshlang\'ich kunni tanlang'}
        </span>
        <Button variant="plain" onClick={onClose}>
          Bekor qilish
        </Button>
        <Button
          disabled={!draft || anchor !== null}
          onClick={() => {
            if (!draft) return;
            onPick(draft);
            onClose();
          }}
        >
          Tanlash
        </Button>
      </>
    ) : undefined;

  return (
    <Dialog open={open} onClose={onClose} title="Davrni tanlang" size="sm" footer={footer}>
      <div className="cab-cal">
        <div className="cab-seg" role="radiogroup" aria-label="Tanlash usuli">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={mode === m.id}
              className={cx('cab-seg__btn', mode === m.id && 'is-active')}
              onClick={() => {
                setMode(m.id);
                setAnchor(null);
                setHover(null);
              }}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === 'month' ? (
          <>
            <div className="cab-cal__nav">
              <IconButton icon="chevron-left" label="Oldingi yil" size="sm" onClick={() => shiftYear(-1)} />
              <span className="cab-cal__title">{view.y}</span>
              <IconButton icon="chevron-right" label="Keyingi yil" size="sm" disabled={view.y >= ymdOf(now).y} onClick={() => shiftYear(1)} />
            </div>
            <div className="cab-cal__months">
              {SHORT_MONTHS.map((name, i) => {
                const m = i + 1;
                const p = monthPeriod(view.y, m);
                const future = p.from > today;
                const selected = period.kind === 'month' && period.from === p.from;
                const current = view.y === ymdOf(now).y && m === ymdOf(now).m;
                return (
                  <button
                    key={name}
                    type="button"
                    className={cx('cab-cal__month', selected && 'is-selected', current && 'is-today')}
                    disabled={future}
                    aria-pressed={selected}
                    aria-label={monthLabel(view.y, m)}
                    onClick={() => {
                      onPick(p);
                      onClose();
                    }}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div className="cab-cal__nav">
              <IconButton icon="chevron-left" label="Oldingi oy" size="sm" onClick={() => shiftView(-1)} />
              <span className="cab-cal__title" aria-live="polite">
                {monthLabel(view.y, view.m)}
              </span>
              <IconButton icon="chevron-right" label="Keyingi oy" size="sm" disabled={!canNext} onClick={() => shiftView(1)} />
            </div>
            <div className="cab-cal__week" aria-hidden="true">
              {WEEKDAY_SHORT.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div
              ref={gridRef}
              className="cab-cal__grid"
              role="grid"
              aria-label={monthLabel(view.y, view.m)}
              onKeyDown={onGridKey}
              onPointerLeave={() => setHover(null)}
            >
              {cells.map((d, i) => {
                if (d === null) return <span key={`e${i}`} className="cab-cal__blank" />;
                const sel = inSelection(d);
                const v = income?.get(d) ?? 0;
                const level = levels.get(d) ?? 0;
                const off = disabled(d);
                const future = d > today;
                const { d: dom } = ymdOf(d);
                return (
                  <button
                    key={d}
                    type="button"
                    data-day={d}
                    role="gridcell"
                    tabIndex={d === focusInView ? 0 : -1}
                    disabled={off}
                    aria-selected={sel !== null}
                    aria-label={`${dayLabel(d, now)}${income && !future ? `, tushum ${som(v)}` : ''}${d === today ? ', bugun' : ''}`}
                    title={income && !off ? `${dayLabel(d, now)}: ${som(v)}` : undefined}
                    className={cx(
                      'cab-cal__day',
                      level > 0 && `heat-${level}`,
                      sel && `is-${sel}`,
                      d === today && 'is-today',
                      anchor === d && 'is-anchor',
                    )}
                    onClick={() => pickDay(d)}
                    onFocus={() => setFocusDay(d)}
                    onPointerEnter={() => mode === 'range' && anchor !== null && !off && setHover(d)}
                  >
                    <span className="cab-cal__num">{dom}</span>
                    {income && v > 0 && <span className="cab-cal__amt">{compact(v)}</span>}
                  </button>
                );
              })}
            </div>
            <div className="cab-cal__legend">
              {income ? (
                <>
                  <span>Kunlik tushum:</span>
                  <span className="cab-cal__scale" aria-hidden="true">
                    {[1, 2, 3, 4].map((l) => (
                      <i key={l} className={`heat-${l}`} />
                    ))}
                  </span>
                  <span>kam → ko'p</span>
                </>
              ) : (
                <span>Tushumlar yuklanmoqda…</span>
              )}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

