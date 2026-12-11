import { useState } from 'react';

import { Icon } from '@/components/Icon';
import { IconButton } from '@/components/ui';
import { cx } from '@/components/ui/logic';
import {
  nextPeriod,
  type Period,
  periodCaption,
  periodLabel,
  quickPeriods,
  samePeriod,
  shiftPeriod,
} from '@/lib/cabinet/time';

import { CalendarDialog } from './CalendarDialog';

/**
 * Davr paneli: tezkor tanlovlar + ‹ kalendar › — sahifa tepasida
 * yopishib turadi. Davr URL'da saqlanadi: havolani yuborsa yoki sahifani
 * yangilasa, o'sha kun hisoboti ochiladi.
 */
export function PeriodBar({ period, now, onChange }: { period: Period; now: number; onChange: (p: Period) => void }) {
  const [open, setOpen] = useState(false);
  const quick = quickPeriods(now);
  const next = nextPeriod(period, now);
  const unit = period.kind === 'month' ? 'oy' : period.kind === 'day' ? 'kun' : 'davr';

  return (
    <div className="cab-period">
      <div className="cab-period__quick" role="group" aria-label="Tezkor davr">
        {quick.map((q) => {
          const on = samePeriod(q.period, period);
          return (
            <button
              key={q.id}
              type="button"
              className={cx('cab-chip', on && 'is-active')}
              aria-pressed={on}
              onClick={() => onChange(q.period)}
            >
              {q.label}
            </button>
          );
        })}
      </div>

      <div className="cab-period__nav">
        <IconButton icon="chevron-left" label={`Oldingi ${unit}`} onClick={() => onChange(shiftPeriod(period, -1))} />
        <button
          type="button"
          className="cab-period__pick"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <Icon name="calendar" size={18} />
          <span className="cab-period__texts">
            <span className="cab-period__label">{periodLabel(period, now)}</span>
            <span className="cab-period__caption">{periodCaption(period, now)}</span>
          </span>
          <Icon name="chevron-down" size={16} />
        </button>
        <IconButton
          icon="chevron-right"
          label={`Keyingi ${unit}`}
          disabled={next === null}
          onClick={() => next && onChange(next)}
        />
      </div>

      <CalendarDialog open={open} onClose={() => setOpen(false)} period={period} now={now} onPick={onChange} />
    </div>
  );
}
