import { useEffect, useState } from 'react';

import { Icon } from '@/components/Icon';
import { Dialog, IconButton } from '@/components/ui';
import { cx } from '@/components/ui/logic';
import { isPayrollMonth, monthKeyFrom, parseMonthKey, shiftMonth } from '@/lib/cabinet/payroll';
import { monthLabel } from '@/lib/cabinet/time';

import { SHORT_MONTHS } from '../home/CalendarDialog';

/**
 * Oy tanlash: ‹ Dekabr 2026 › — kelajak oyga o'tib bo'lmaydi. Yopilgan
 * oy (maosh to'liq berilgan) — yashil, ilovadagi kalendar bilan bir xil.
 */
export function MonthSwitcher({
  month,
  current,
  onChange,
  closed,
  closedHint = 'Oy yopilgan — maosh berilgan',
}: {
  month: string;
  current: string;
  onChange: (month: string) => void;
  /** Yopilgan (yashil) oylar. */
  closed: ReadonlySet<string>;
  closedHint?: string;
}) {
  const [open, setOpen] = useState(false);
  const p = parseMonthKey(month)!;
  const isClosed = closed.has(month);
  const sub = isClosed ? closedHint : month === current ? 'Joriy oy' : !isPayrollMonth(month) ? 'Maosh hisobi boshlanishidan oldin' : 'O\'tgan oy';
  return (
    <div className={cx('cab-month', isClosed && 'is-closed')}>
      <IconButton icon="chevron-left" label="Oldingi oy" onClick={() => onChange(shiftMonth(month, -1))} />
      <button type="button" className="cab-month__label" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="cab-month__name">
          {isClosed && <Icon name="verified" size={17} />}
          {monthLabel(p.y, p.m)}
          <Icon name="chevron-down" size={16} />
        </span>
        <span className="cab-month__sub">{sub}</span>
      </button>
      <IconButton icon="chevron-right" label="Keyingi oy" disabled={month >= current} onClick={() => onChange(shiftMonth(month, 1))} />
      <MonthPicker
        open={open}
        onClose={() => setOpen(false)}
        month={month}
        current={current}
        closed={closed}
        onPick={(m) => {
          onChange(m);
          setOpen(false);
        }}
      />
    </div>
  );
}

function MonthPicker({
  open,
  onClose,
  month,
  current,
  closed,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  month: string;
  current: string;
  closed: ReadonlySet<string>;
  onPick: (month: string) => void;
}) {
  const selected = parseMonthKey(month)!;
  const now = parseMonthKey(current)!;
  const [year, setYear] = useState(selected.y);
  useEffect(() => {
    if (open) setYear(selected.y);
  }, [open, selected.y]);

  return (
    <Dialog open={open} onClose={onClose} title="Oyni tanlang" description="Yashil — maoshi berilib yopilgan oylar" size="sm">
      <div className="cab-cal">
        <div className="cab-cal__nav">
          <IconButton icon="chevron-left" label="Oldingi yil" size="sm" onClick={() => setYear((y) => y - 1)} />
          <span className="cab-cal__title">{year}</span>
          <IconButton icon="chevron-right" label="Keyingi yil" size="sm" disabled={year >= now.y} onClick={() => setYear((y) => y + 1)} />
        </div>
        <div className="cab-cal__months">
          {SHORT_MONTHS.map((name, i) => {
            const key = monthKeyFrom(year, i + 1);
            const future = key > current;
            const isSelected = key === month;
            const isClosed = closed.has(key);
            return (
              <button
                key={name}
                type="button"
                className={cx('cab-cal__month', isClosed && 'is-closed', isSelected && 'is-selected', key === current && 'is-today')}
                disabled={future}
                aria-pressed={isSelected}
                aria-label={`${monthLabel(year, i + 1)}${isClosed ? ', yopilgan' : ''}`}
                onClick={() => onPick(key)}
              >
                {name}
                {isClosed && <Icon name="check" size={13} />}
              </button>
            );
          })}
        </div>
      </div>
    </Dialog>
  );
}
