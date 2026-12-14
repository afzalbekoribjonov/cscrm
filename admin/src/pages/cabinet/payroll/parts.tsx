import type { ReactNode } from 'react';

import { Icon } from '@/components/Icon';
import { Badge } from '@/components/ui';
import { cx } from '@/components/ui/logic';
import { som } from '@/lib/cabinet/format';
import { type MonthPayroll, PAY_STATUS_LABEL, type PayrollTotals, type PayStatus } from '@/lib/cabinet/payroll';

/** Ro'yxatdagi holat — matn bilan (rang yolg'iz emas). */
export const STATUS_META: Record<PayStatus, { label: string; tone: 'success' | 'info' | 'danger' | 'neutral' | 'warning' }> = {
  closed: { label: PAY_STATUS_LABEL.closed, tone: 'success' },
  due: { label: PAY_STATUS_LABEL.due, tone: 'info' },
  over: { label: PAY_STATUS_LABEL.over, tone: 'danger' },
  settled: { label: PAY_STATUS_LABEL.settled, tone: 'success' },
  unset: { label: PAY_STATUS_LABEL.unset, tone: 'warning' },
};

export function StatusBadge({ status }: { status: PayStatus }) {
  const m = STATUS_META[status];
  return (
    <Badge tone={m.tone} icon={status === 'closed' ? 'verified' : undefined}>
      {m.label}
    </Badge>
  );
}

/**
 * To'lov chizig'i: hisoblangan summaning qancha qismi berilgan (avans va
 * oylik alohida), qancha qoldi. Ortiqcha berilgan bo'lsa — chiziq to'la
 * va ortiqchasi qizil. Bitta rang (brend) — ikki to'yinganlikda; qoldiq —
 * bo'sh yo'lak. Har bo'lak legendada summasi bilan.
 */
export function PaidMeter({
  accrued,
  advances,
  salary,
  compact = false,
  split,
}: {
  accrued: number;
  advances: number;
  salary: number;
  compact?: boolean;
  /**
   * Bir nechta xodim jami (ro'yxat): beriladigan qoldiqlar va ortiqcha
   * berilgan pul ALOHIDA — birining ortiqchasi boshqasining qoldig'ini
   * "yopmaydi". Hisoblangan = berilgan − ortiqcha + qoldiq.
   */
  split?: { due: number; over: number };
}) {
  const paid = advances + salary;
  const base = Math.max(accrued, paid, 1);
  const over = Math.max(0, paid - Math.max(accrued, 0));
  const share = (v: number) => `${Math.max(0, (v / base) * 100)}%`;
  // Ortiqcha bo'lsa — berilganning hisoblangandan oshgan qismi alohida.
  const advShown = over > 0 ? Math.min(advances, Math.max(accrued, 0)) : advances;
  const salShown = over > 0 ? Math.max(0, Math.max(accrued, 0) - advShown) : salary;
  const settledPaid = split ? paid - split.over : paid;
  const pct = accrued > 0 ? Math.round((Math.max(0, Math.min(settledPaid, accrued)) / accrued) * 100) : paid > 0 ? 100 : 0;
  return (
    <div className={cx('cab-paid', compact && 'is-compact')}>
      <div className="cab-paid__track" role="img" aria-label={`Berilgan ${som(paid)}, hisoblangan ${som(accrued)}`}>
        {advShown > 0 && <span className="cab-paid__adv" style={{ width: share(advShown) }} />}
        {salShown > 0 && <span className="cab-paid__sal" style={{ width: share(salShown) }} />}
        {over > 0 && <span className="cab-paid__over" style={{ width: share(over) }} />}
      </div>
      {!compact && (
        <div className="cab-paid__legend">
          <span>
            <i className="cab-paid__adv" /> Avans <b>{som(advances)}</b>
          </span>
          <span>
            <i className="cab-paid__sal" /> Oylik <b>{som(salary)}</b>
          </span>
          {split ? (
            <>
              <span>
                <i className="cab-paid__rest" /> Qoldiq <b>{som(split.due)}</b>
              </span>
              {split.over >= 0.5 && (
                <span className="cab-neg">
                  <i className="cab-paid__over" /> Ortiqcha <b>{som(split.over)}</b>
                </span>
              )}
            </>
          ) : over > 0 ? (
            <span className="cab-neg">
              <i className="cab-paid__over" /> Ortiqcha <b>{som(over)}</b>
            </span>
          ) : (
            <span>
              <i className="cab-paid__rest" /> Qoldiq <b>{som(Math.max(0, accrued - paid))}</b>
            </span>
          )}
          <span className="cab-paid__pct">{pct}% berildi</span>
        </div>
      )}
    </div>
  );
}

/** Oy hisobining tarkibi: nimadan yig'ildi. Qatorlar yig'indisi = jami. */
export function Composition({ t }: { t: PayrollTotals }) {
  const fines = t.fine + t.rewashFine;
  const lines: { key: string; label: string; hint?: string; value: number }[] = [
    { key: 'fixed', label: 'Qat\'iy oyliklar', value: t.fixed },
    { key: 'piece', label: 'Ishbayi', hint: 'qayta yuvish ushlanmasidan keyin', value: t.piece },
    ...(t.bonus + t.reward !== 0 ? [{ key: 'bonus', label: 'Bonus va mukofotlar', value: t.bonus + t.reward }] : []),
    ...(fines !== 0
      ? [{ key: 'fine', label: 'Jarimalar', hint: t.rewashFine !== 0 ? `qayta yuvish jarimasi ${som(t.rewashFine)}` : undefined, value: -fines }]
      : []),
  ];
  return (
    <dl className="cab-pay-lines">
      {lines.map((l) => (
        <div key={l.key}>
          <dt>
            {l.label}
            {l.hint && <small>{l.hint}</small>}
          </dt>
          <dd className={cx(l.value < 0 && 'cab-neg')}>{l.value < 0 ? `−${som(-l.value)}` : som(l.value)}</dd>
        </div>
      ))}
      <div className="is-total">
        <dt>Jami hisoblangan</dt>
        <dd>{som(t.accrued)}</dd>
      </div>
    </dl>
  );
}

/** Kichik ikonka bilan izoh qatori. */
export function Hint({ icon = 'info', children }: { icon?: Parameters<typeof Icon>[0]['name']; children: ReactNode }) {
  return (
    <p className="cab-pay-hint">
      <Icon name={icon} size={15} />
      <span>{children}</span>
    </p>
  );
}

/** Ro'yxat qatorining "berilgan" ustuni: summa va kichik chiziq. */
export function PaidCell({ r }: { r: MonthPayroll }) {
  if (r.paid === 0) return <span className="cab-muted">—</span>;
  return (
    <span className="cab-cell cab-paid-cell">
      <b>{som(r.paid)}</b>
      {r.configured && <PaidMeter accrued={r.accrued} advances={r.advances} salary={r.salaryPaid} compact />}
      <span className="cab-cell__sub">
        {[r.advances > 0 ? `Avans ${som(r.advances)}` : '', r.salaryPaid > 0 ? `Oylik ${som(r.salaryPaid)}` : ''].filter(Boolean).join(' · ')}
      </span>
    </span>
  );
}
