import { useEffect, useState } from 'react';

import { MoneyInput } from '@/components/MoneyInput';
import { Alert, Button, ChipGroup, ConfirmDialog, Field, FormDialog, Input, useToast } from '@/components/ui';
import { som } from '@/lib/cabinet/format';
import type { CashPair, PayMethod } from '@/lib/cabinet/model';
import {
  ADJUSTMENT_META,
  type AdjustmentKind,
  adjustmentAddUpdate,
  adjustmentDeleteUpdate,
  amountProblem,
  closeMonthUpdate,
  closeRemaining,
  isPayrollMonth,
  type MonthPayroll,
  NOTE_MAX,
  parseMonthKey,
  PAYMENT_KIND_LABEL,
  type PaymentKind,
  paymentAddUpdate,
  paymentDeleteUpdate,
  type PayrollAdjustment,
  type PayrollPayment,
  reopenUpdate,
} from '@/lib/cabinet/payroll';
import { monthLabel } from '@/lib/cabinet/time';
import { formatDay, formatTime } from '@/lib/dates';

import { SLOW_HINT } from '../kassa/actions';
import { CASH_UNKNOWN, type PayrollActions } from './actions';

const METHODS: { id: PayMethod; label: string }[] = [
  { id: 'naqd', label: 'Naqd' },
  { id: 'karta', label: 'Karta' },
];
const METHOD_LABEL: Record<PayMethod, string> = { naqd: 'Naqd', karta: 'Karta' };
const digits = (n: number) => (n > 0 ? String(Math.round(n)) : '');
const amountOf = (d: string) => (d ? Number(d) : 0);
const nameOf = (r: MonthPayroll) => r.name || 'Xodim';
/** "13-dekabr, 17:20". */
export const when = (ms: number) => (ms > 0 ? `${formatDay(ms)}, ${formatTime(ms)}` : 'vaqti noma\'lum');

export const monthTitle = (month: string) => {
  const p = parseMonthKey(month)!;
  return monthLabel(p.y, p.m);
};

/**
 * Amal hali ham mumkinmi — oyna ochiq turganda holat o'zgargan bo'lishi
 * mumkin (masalan, ilovada oy yopildi yoki xodimning maosh turi olib
 * tashlandi). Ilovadagi tugmalar shartlari bilan bir xil.
 */
function actProblem(row: MonthPayroll | null | undefined): string | null {
  if (!row) return 'Xodim bu oy ro\'yxatida yo\'q — sahifani yangilang.';
  if (row.closed) return 'Bu oy allaqachon yopilgan. Avval oyni qayta oching.';
  if (!row.configured) return 'Xodimning maosh turi belgilanmagan.';
  return null;
}

/** Kassa qoldig'i — chiqimdan oldin ko'rsatiladi; manfiyga tushsa ogohlantiradi. */
function KassaHint({ kassa, method, amount }: { kassa: CashPair | null; method: PayMethod; amount: number }) {
  if (!kassa) return null;
  const have = kassa[method];
  const kind = METHOD_LABEL[method].toLowerCase();
  return (
    <>
      <span className="cab-field-chips__hint">
        Kassada {kind}: {som(have)}
      </span>
      {amount > Math.max(0, have) && (
        <Alert tone="warning">
          {have <= -1
            ? `Kassadagi ${kind} qoldig'i allaqachon manfiy (${som(have)}) — yana kamayadi.`
            : `Kassada ${kind} ${som(Math.max(0, have))} bor — qoldiq manfiy bo'ladi.`}{' '}
          Pul haqiqatan berilgan bo'lsa, davom etavering.
        </Alert>
      )}
    </>
  );
}

/** Hisob qisqacha: hisoblangan · berilgan · qoldiq. */
function Brief({ row }: { row: MonthPayroll }) {
  const over = row.remaining < 0;
  return (
    <dl className="cab-pay-brief">
      <div>
        <dt>Hisoblangan</dt>
        <dd>{som(row.accrued)}</dd>
      </div>
      <div>
        <dt>Berilgan</dt>
        <dd>{som(row.paid)}</dd>
      </div>
      <div className={over ? 'is-over' : 'is-due'}>
        <dt>{over ? 'Ortiqcha berilgan' : 'Qoldiq'}</dt>
        <dd>{som(Math.abs(row.remaining))}</dd>
      </div>
    </dl>
  );
}

/* ------------------------------------------------------------------ */
/* Avans va oylik                                                      */
/* ------------------------------------------------------------------ */

/**
 * Avans yoki oylik berish (ilovadagi `_PaymentSheet`). Kassa ochiq
 * bo'lsa — pul kassadan chiqim bo'lib yoziladi (naqd yoki karta).
 * Oylikda summa qoldiqqa teng bo'lib to'ldiriladi.
 */
export function PaymentDialog({
  kind,
  row,
  month,
  kassa,
  onClose,
  actions,
}: {
  kind: PaymentKind | null;
  /** Jonli hisob (oyna ochiq turganda ham yangilanadi). */
  row: MonthPayroll | null;
  month: string;
  kassa: CashPair | null;
  onClose: () => void;
  actions: PayrollActions;
}) {
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('naqd');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ amount?: string }>({});
  const open = kind !== null && row !== null;

  // Faqat oyna ochilganda to'ldiriladi — jonli hisob o'zgarsa, yozilgan summa o'chmaydi.
  useEffect(() => {
    if (!open || !row) return;
    setAmount(kind === 'salary' ? digits(row.remaining) : '');
    setMethod('naqd');
    setNote('');
    setErrors({});
  }, [open, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!kind || !row) return null;
  const value = amountOf(amount);
  const withCash = actions.cash === 'ready';
  const label = PAYMENT_KIND_LABEL[kind];
  const after = row.remaining - value;

  const validate = () => {
    const e: typeof errors = {};
    const p = amountProblem(value);
    if (p) e.amount = p;
    setErrors(e);
    return !p;
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={kind === 'advance' ? 'Avans berish' : 'Oylik to\'lash'}
      description={`${nameOf(row)} · ${monthTitle(month)} hisobidan`}
      icon="wallet"
      submitLabel={value > 0 ? `${som(value)} berish` : 'Berish'}
      validate={validate}
      slowHint={SLOW_HINT}
      onSubmit={async () => {
        const problem = actProblem(row) ?? (actions.cash === 'unknown' ? CASH_UNKNOWN : null);
        if (problem) throw new Error(problem);
        await actions.commit(
          paymentAddUpdate({
            employeeId: row.employeeId,
            employeeName: row.name,
            amount: value,
            kind,
            month,
            note,
            method,
            cash: withCash,
            actor: actions.actor,
            newKey: actions.newKey,
          }),
        );
        toast.success(
          kind === 'advance' ? `Avans yozildi — ${som(value)}` : `Oylik to'lovi yozildi — ${som(value)}`,
          withCash ? `${METHOD_LABEL[method]} — kassadan chiqim bo'lib yozildi.` : undefined,
        );
      }}
    >
      <Brief row={row} />
      <Field label="Summa" required error={errors.amount}>
        <div className="cab-money-row">
          <MoneyInput
            value={amount}
            onChange={(v) => {
              setAmount(v);
              setErrors({});
            }}
            placeholder="0"
          />
          {row.remaining >= 1 && (
            <Button
              variant="outline"
              size="sm"
              disabled={value === Math.round(row.remaining)}
              onClick={() => {
                setAmount(digits(row.remaining));
                setErrors({});
              }}
            >
              Qoldiqni
            </Button>
          )}
        </div>
      </Field>
      {withCash ? (
        <div className="cab-field-chips">
          <span className="ui-field__label">Qanday beriladi</span>
          <ChipGroup label="Pul turi" value={method} onChange={setMethod} options={METHODS} />
          <KassaHint kassa={kassa} method={method} amount={value} />
        </div>
      ) : (
        <p className="cab-form-note">
          {actions.cash === 'off'
            ? 'Kassa hali yoqilmagan — to\'lov faqat maosh hisobiga yoziladi (ilovadagidek).'
            : CASH_UNKNOWN}
        </p>
      )}
      <Field label="Izoh" hint="Ixtiyoriy">
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={NOTE_MAX} autoComplete="off" />
      </Field>
      {value > 0 && after <= -1 && (
        <Alert tone="warning">
          {label} hisoblangandan {som(-after)} ko'p — xodimga ortiqcha berilgan bo'ladi. Keyingi oy hisobida o'zi ayirilmaydi.
        </Alert>
      )}
    </FormDialog>
  );
}

/* ------------------------------------------------------------------ */
/* Bonus, mukofot, jarima                                              */
/* ------------------------------------------------------------------ */

export function AdjustmentDialog({
  kind,
  row,
  month,
  onClose,
  actions,
}: {
  kind: AdjustmentKind | null;
  row: MonthPayroll | null;
  month: string;
  onClose: () => void;
  actions: PayrollActions;
}) {
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ amount?: string; note?: string }>({});
  const open = kind !== null && row !== null;

  useEffect(() => {
    if (!open) return;
    setAmount('');
    setNote('');
    setErrors({});
  }, [open, kind]);

  if (!kind || !row) return null;
  const meta = ADJUSTMENT_META[kind];
  const value = amountOf(amount);
  const next = row.accrued + meta.sign * value;

  const validate = () => {
    const e: typeof errors = {};
    const p = amountProblem(value);
    if (p) e.amount = p;
    if (!note.trim()) e.note = 'Sababini yozing';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={`${meta.label} yozish`}
      description={`${nameOf(row)} · ${monthTitle(month)} hisobidan · ${meta.hint.toLowerCase()}`}
      icon={kind === 'fine' ? 'gavel' : kind === 'bonus' ? 'gift' : 'award'}
      tone={kind === 'fine' ? 'danger' : 'primary'}
      submitLabel={value > 0 ? `${som(value)} ${kind === 'fine' ? 'jarima' : meta.label.toLowerCase()} yozish` : 'Yozish'}
      validate={validate}
      slowHint={SLOW_HINT}
      onSubmit={async () => {
        const problem = actProblem(row) ?? (actions.cash !== 'ready' ? 'Bonus va jarima kassa qoidalari joylangach ishlaydi.' : null);
        if (problem) throw new Error(problem);
        await actions.commit(
          adjustmentAddUpdate({ employeeId: row.employeeId, amount: value, kind, month, note, actor: actions.actor, newKey: actions.newKey }),
        );
        toast.success(`${meta.label} yozildi — ${som(value)}`, `${nameOf(row)}: hisoblangan ${som(next)}.`);
      }}
    >
      <Field label="Summa" required error={errors.amount}>
        <MoneyInput
          value={amount}
          onChange={(v) => {
            setAmount(v);
            setErrors((e) => ({ ...e, amount: undefined }));
          }}
          placeholder="0"
        />
      </Field>
      <Field label="Sabab" required error={errors.note} hint="Xodim ilovada ko'radi">
        <Input
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setErrors((x) => ({ ...x, note: undefined }));
          }}
          maxLength={NOTE_MAX}
          autoComplete="off"
          placeholder={kind === 'fine' ? 'Masalan: ishga kechikdi' : 'Masalan: reja bajarildi'}
        />
      </Field>
      <div className="cab-pay-change">
        <span>Hisoblangan</span>
        <b>{som(row.accrued)}</b>
        <span aria-hidden="true">→</span>
        <b className={kind === 'fine' ? 'cab-neg' : 'cab-pos'}>{som(next)}</b>
      </div>
      <p className="cab-form-note">Pul harakati emas — kassaga tegmaydi. Summa oy hisobida oylik bilan birga beriladi.</p>
    </FormDialog>
  );
}

/* ------------------------------------------------------------------ */
/* Oyni yopish                                                         */
/* ------------------------------------------------------------------ */

export function CloseMonthDialog({
  row,
  open,
  month,
  current,
  kassa,
  onClose,
  actions,
}: {
  row: MonthPayroll | null;
  open: boolean;
  month: string;
  current: string;
  kassa: CashPair | null;
  onClose: () => void;
  actions: PayrollActions;
}) {
  const toast = useToast();
  const [method, setMethod] = useState<PayMethod>('naqd');
  useEffect(() => {
    if (open) setMethod('naqd');
  }, [open]);

  if (!row) return null;
  const remaining = closeRemaining(row.accrued, row.paid);
  const title = monthTitle(month);

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title="Oyni yopish"
      description={`${title} · ${nameOf(row)}`}
      icon="verified"
      submitLabel={remaining > 0 ? `${som(remaining)} berib, yopish` : 'Oyni yopish'}
      slowHint={SLOW_HINT}
      onSubmit={async () => {
        const problem = actProblem(row) ?? (actions.cash !== 'ready' ? 'Oyni yopish kassa qoidalari joylangach ishlaydi.' : null);
        if (problem) throw new Error(problem);
        if (!isPayrollMonth(month)) throw new Error('Bu oy maosh hisobi boshlanishidan oldin — yopilmaydi.');
        await actions.commit(
          closeMonthUpdate({
            employeeId: row.employeeId,
            employeeName: row.name,
            month,
            accrued: row.accrued,
            paidBefore: row.paid,
            method,
            actor: actions.actor,
            newKey: actions.newKey,
          }),
        );
        toast.success(`${title} yopildi`, remaining > 0 ? `${nameOf(row)}ga ${som(remaining)} berildi (${METHOD_LABEL[method].toLowerCase()}).` : undefined);
      }}
    >
      <dl className="cab-pay-lines">
        <div className="is-strong">
          <dt>Jami hisoblangan</dt>
          <dd>{som(row.accrued)}</dd>
        </div>
        {row.advances > 0 && (
          <div>
            <dt>Avans</dt>
            <dd className="cab-neg">−{som(row.advances)}</dd>
          </div>
        )}
        {row.salaryPaid > 0 && (
          <div>
            <dt>Berilgan oylik</dt>
            <dd className="cab-neg">−{som(row.salaryPaid)}</dd>
          </div>
        )}
        <div className={remaining >= 0 ? 'is-total is-due' : 'is-total is-over'}>
          <dt>{remaining >= 0 ? 'Beriladi (qolgan)' : 'Ortiqcha berilgan'}</dt>
          <dd>{som(Math.abs(remaining))}</dd>
        </div>
      </dl>
      {remaining > 0 && (
        <div className="cab-field-chips">
          <span className="ui-field__label">Qanday beriladi</span>
          <ChipGroup label="Pul turi" value={method} onChange={setMethod} options={METHODS} />
          <span className="cab-field-chips__hint">Pul kassadan chiqim bo'lib yoziladi.</span>
          <KassaHint kassa={kassa} method={method} amount={remaining} />
        </div>
      )}
      {month === current && (
        <Alert tone="warning" title="Oy hali tugamagan">
          Hisob hozirgi holatda yopiladi. Bugundan keyingi ish ham shu oyga yoziladi — uni berish uchun oyni qayta ochishga to'g'ri keladi.
        </Alert>
      )}
      <p className="cab-form-note">Yopilgan oy kalendarda yashil bo'ladi. Undan keyingi tuzatishlar joriy oyga yoziladi.</p>
    </FormDialog>
  );
}

/* ------------------------------------------------------------------ */
/* O'chirish va qayta ochish                                           */
/* ------------------------------------------------------------------ */

/**
 * To'lovni o'chirish. Yozuv shu orada boshqa joyda (ilovada) o'chirilgan
 * bo'lsa — qayta yozilmaydi: aks holda pul kassaga IKKI MARTA qaytardi.
 */
export function DeletePaymentDialog({
  payment,
  exists,
  employeeName,
  onClose,
  actions,
}: {
  payment: PayrollPayment | null;
  /** Yozuv hali ham bazadami (jonli ro'yxat bo'yicha). */
  exists: (id: string) => boolean;
  employeeName: string;
  onClose: () => void;
  actions: PayrollActions;
}) {
  const toast = useToast();
  const p = payment;
  const back = p !== null && p.method !== null && actions.cash === 'ready';
  return (
    <ConfirmDialog
      open={p !== null}
      onClose={onClose}
      tone="danger"
      icon="trash"
      title={p ? `${PAYMENT_KIND_LABEL[p.kind]}ni o'chirish` : ''}
      description={p ? `${som(p.amount)} — ${when(p.at)}${p.note ? ` · ${p.note}` : ''}` : undefined}
      consequences={[
        'Bu yozuv oylik hisobdan olib tashlanadi.',
        ...(back ? [`${som(p!.amount)} kassaga qaytariladi (${METHOD_LABEL[p!.method === 'karta' ? 'karta' : 'naqd'].toLowerCase()}).`] : []),
        ...(p && p.method === null ? ['Bu to\'lov kassadan berilmagan — kassaga hech narsa qaytmaydi.'] : []),
      ]}
      confirmLabel="O'chirish"
      onConfirm={async () => {
        if (!p) return;
        if (!exists(p.id)) throw new Error('Bu to\'lov allaqachon o\'chirilgan.');
        if (p.method !== null && actions.cash === 'unknown') throw new Error(CASH_UNKNOWN);
        await actions.commit(paymentDeleteUpdate({ payment: p, employeeName, cash: actions.cash === 'ready', actor: actions.actor, newKey: actions.newKey }));
        toast.success(`${PAYMENT_KIND_LABEL[p.kind]} o'chirildi`, back ? `${som(p.amount)} kassaga qaytarildi.` : undefined);
      }}
    />
  );
}

export function DeleteAdjustmentDialog({
  adjustment,
  exists,
  onClose,
  actions,
}: {
  adjustment: PayrollAdjustment | null;
  exists: (id: string) => boolean;
  onClose: () => void;
  actions: PayrollActions;
}) {
  const toast = useToast();
  const a = adjustment;
  return (
    <ConfirmDialog
      open={a !== null}
      onClose={onClose}
      tone="danger"
      icon="trash"
      title={a ? `${ADJUSTMENT_META[a.kind].label}ni o'chirish` : ''}
      description={a ? `${som(a.amount)}${a.note ? ` — ${a.note}` : ''}` : undefined}
      consequences={a ? [a.kind === 'fine' ? 'Jarima hisobdan olib tashlanadi — hisoblangan maosh ko\'payadi.' : `${ADJUSTMENT_META[a.kind].label} hisobdan olib tashlanadi — hisoblangan maosh kamayadi.`] : []}
      confirmLabel="O'chirish"
      onConfirm={async () => {
        if (!a) return;
        if (!exists(a.id)) throw new Error('Bu yozuv allaqachon o\'chirilgan.');
        await actions.commit(adjustmentDeleteUpdate(a));
        toast.success(`${ADJUSTMENT_META[a.kind].label} o'chirildi`);
      }}
    />
  );
}

export function ReopenDialog({
  open,
  employeeId,
  month,
  onClose,
  actions,
}: {
  open: boolean;
  employeeId: string;
  month: string;
  onClose: () => void;
  actions: PayrollActions;
}) {
  const toast = useToast();
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      icon="restore"
      title="Oyni qayta ochish"
      description={`${monthTitle(month)} yopilmagan holatga qaytadi. Berilgan to'lovlar o'z joyida qoladi.`}
      confirmLabel="Qayta ochish"
      onConfirm={async () => {
        await actions.commit(reopenUpdate(employeeId, month));
        toast.success('Oy qayta ochildi');
      }}
    />
  );
}
