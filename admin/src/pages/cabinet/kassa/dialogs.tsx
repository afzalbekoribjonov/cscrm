import { useEffect, useState } from 'react';

import { MoneyInput } from '@/components/MoneyInput';
import { Alert, Button, ChipGroup, ConfirmDialog, Field, FormDialog, Input, Textarea, useToast } from '@/components/ui';
import {
  acceptUpdate,
  expenseAddUpdate,
  expenseDeleteUpdate,
  expenseEditUpdate,
  type ExpenseInput,
  manualUpdate,
} from '@/lib/cabinet/cash';
import { som } from '@/lib/cabinet/format';
import type { HandRow } from '@/lib/cabinet/kassa-view';
import {
  type CashPair,
  type Expense,
  type ExpenseCategory,
  expenseCategoryKey,
  OTHER_CATEGORY,
  type PayMethod,
} from '@/lib/cabinet/model';
import { dayStartOf, HOUR, isoDayOf, parseIsoDay } from '@/lib/cabinet/time';

import { type KassaActions, SLOW_HINT } from './actions';

const digits = (n: number) => (n > 0 ? String(Math.round(n)) : '');
const amountOf = (d: string) => (d ? Number(d) : 0);
const METHOD_LABEL: Record<PayMethod, string> = { naqd: 'Naqd', karta: 'Karta' };
const METHODS: { id: PayMethod; label: string }[] = [
  { id: 'naqd', label: 'Naqd' },
  { id: 'karta', label: 'Karta' },
];

/* ------------------------------------------------------------------ */
/* Xodim qo'lidagi pulni kassaga qabul qilish                          */
/* ------------------------------------------------------------------ */

/** Kassadagidan ko'p chiqim — qoldiq hozir musbatmi yoki allaqachon manfiymi. */
function overText(label: string, balance: number): string {
  const kind = label.toLowerCase();
  return balance <= -1
    ? `Kassadagi ${kind} qoldig'i allaqachon manfiy (${som(balance)}) — yana kamayadi.`
    : `Kassada ${kind} ${som(Math.max(0, balance))} bor — qoldiq manfiy bo'ladi.`;
}

/**
 * Naqd va karta alohida (kassada ham alohida turadi). Odatda hammasi
 * qabul qilinadi; xodim bir qismini topshirsa — summani o'zgartirish
 * kifoya, qolgani uning qo'lida qoladi. Summa JONLI qoldiq bilan
 * tekshiriladi: bu orada ilovada qabul qilingan bo'lsa, ikki marta
 * yozilmaydi.
 */
export function AcceptDialog({
  row,
  open,
  onClose,
  actions,
}: {
  /** Jonli qator; pul qolmagan bo'lsa — nol qoldiqli nusxa. */
  row: HandRow | null;
  open: boolean;
  onClose: () => void;
  actions: KassaActions;
}) {
  const toast = useToast();
  const [naqd, setNaqd] = useState('');
  const [karta, setKarta] = useState('');
  const [errors, setErrors] = useState<{ naqd?: string; karta?: string; total?: string }>({});
  const id = open ? (row?.employeeId ?? null) : null;

  // Faqat oyna ochilganda (yoki boshqa xodim tanlanganda) to'ldiriladi —
  // jonli qoldiq o'zgarsa, yozilgan summa o'chib ketmaydi.
  useEffect(() => {
    if (!id || !row) return;
    setNaqd(digits(row.acceptable.naqd));
    setKarta(digits(row.acceptable.karta));
    setErrors({});
  }, [id]);

  if (!row) return null;
  const n = amountOf(naqd);
  const k = amountOf(karta);
  const total = n + k;
  const nothing = row.acceptable.naqd + row.acceptable.karta === 0;
  const left = Math.max(0, row.acceptable.naqd - n) + Math.max(0, row.acceptable.karta - k);
  const showNaqd = row.acceptable.naqd > 0 || n > 0;
  const showKarta = row.acceptable.karta > 0 || k > 0;

  const validate = () => {
    const e: typeof errors = {};
    if (n > row.acceptable.naqd) e.naqd = `Qo'lida ${som(row.acceptable.naqd)} naqd bor`;
    if (k > row.acceptable.karta) e.karta = `Qo'lida ${som(row.acceptable.karta)} karta puli bor`;
    if (total <= 0) e.total = nothing ? 'Qabul qilinadigan pul qolmagan.' : 'Qabul qilinadigan summani kiriting.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title="Pulni kassaga qabul qilish"
      description={`${row.label} qo'lidagi pul`}
      icon="download"
      submitLabel={total > 0 ? `${som(total)} qabul qilish` : 'Qabul qilish'}
      validate={validate}
      slowHint={SLOW_HINT}
      onSubmit={async () => {
        await actions.commit(
          acceptUpdate({
            employeeId: row.employeeId,
            employeeName: row.recordName,
            amount: { naqd: n, karta: k },
            actor: actions.actor,
            newKey: actions.newKey,
          }),
        );
        toast.success(`${som(total)} kassaga qabul qilindi`, left > 0 ? `${row.label} qo'lida ${som(left)} qoldi.` : undefined);
      }}
    >
      {nothing ? (
        <Alert tone="warning" title="Pul qolmagan">
          Bu orada xodim qo'lidagi pul qabul qilindi (masalan, ilovada). Qoldiq jonli yangilandi.
        </Alert>
      ) : (
        <dl className="cab-accept">
          <div>
            <dt>Qo'lida naqd</dt>
            <dd>{som(row.money.naqd)}</dd>
          </div>
          <div>
            <dt>Qo'lida karta</dt>
            <dd>{som(row.money.karta)}</dd>
          </div>
        </dl>
      )}
      {showNaqd && (
        <Field label="Naqd — qabul qilinadi" error={errors.naqd}>
          <div className="cab-money-row">
            <MoneyInput value={naqd} onChange={(v) => { setNaqd(v); setErrors((e) => ({ ...e, naqd: undefined, total: undefined })); }} placeholder="0" />
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setNaqd(digits(row.acceptable.naqd));
                setErrors((e) => ({ ...e, naqd: undefined, total: undefined }));
              }}
              disabled={n === row.acceptable.naqd}
            >
              Hammasi
            </Button>
          </div>
        </Field>
      )}
      {showKarta && (
        <Field label="Karta — qabul qilinadi" error={errors.karta}>
          <div className="cab-money-row">
            <MoneyInput value={karta} onChange={(v) => { setKarta(v); setErrors((e) => ({ ...e, karta: undefined, total: undefined })); }} placeholder="0" />
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setKarta(digits(row.acceptable.karta));
                setErrors((e) => ({ ...e, karta: undefined, total: undefined }));
              }}
              disabled={k === row.acceptable.karta}
            >
              Hammasi
            </Button>
          </div>
        </Field>
      )}
      {!nothing && (
        <div className="cab-accept__total">
          <span>Kassaga tushadi</span>
          <b>{som(total)}</b>
          {left > 0 && total > 0 && <small>{row.label} qo'lida {som(left)} qoladi</small>}
        </div>
      )}
      {errors.total && (
        <Alert tone="danger" live>
          {errors.total}
        </Alert>
      )}
    </FormDialog>
  );
}

/* ------------------------------------------------------------------ */
/* Qo'lda kirim / pul olish                                            */
/* ------------------------------------------------------------------ */

export type ManualMode = 'income' | 'withdraw';

/**
 * Kirim — masalan, egasi kassaga pul qo'ydi. Pul olish — egasi kassadan
 * pul oldi (XARAJAT EMAS: xarajat "Xarajat" orqali turkum bilan
 * yoziladi va sof tushumdan ayiriladi).
 */
export function ManualDialog({
  mode,
  onClose,
  kassa,
  actions,
}: {
  mode: ManualMode | null;
  onClose: () => void;
  kassa: CashPair;
  actions: KassaActions;
}) {
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('naqd');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ amount?: string; note?: string }>({});

  useEffect(() => {
    if (!mode) return;
    setAmount('');
    setMethod('naqd');
    setNote('');
    setErrors({});
  }, [mode]);

  if (!mode) return null;
  const income = mode === 'income';
  const value = amountOf(amount);
  const over = !income && value > Math.max(0, kassa[method]);

  const validate = () => {
    const e: typeof errors = {};
    if (value <= 0) e.amount = 'Summani kiriting';
    if (!note.trim()) e.note = income ? 'Kimdan va nima uchun — yozing' : 'Kimga va nima uchun — yozing';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  return (
    <FormDialog
      open
      onClose={onClose}
      title={income ? 'Kassaga kirim' : 'Kassadan pul olish'}
      description={
        income
          ? 'Masalan: egasi kassaga pul qo\'ydi.'
          : 'Masalan: egasi pul oldi. Bu xarajat emas — xarajat "Xarajat" tugmasi orqali turkum bilan yoziladi.'
      }
      icon={income ? 'plus' : 'minus'}
      submitLabel={income ? 'Kirim qilish' : 'Pulni olish'}
      validate={validate}
      slowHint={SLOW_HINT}
      onSubmit={async () => {
        await actions.commit(manualUpdate({ income, amount: value, method, note, actor: actions.actor, newKey: actions.newKey }));
        toast.success(income ? `${som(value)} kassaga kirim qilindi` : `${som(value)} kassadan olindi`);
      }}
    >
      <Field label="Summa" required error={errors.amount}>
        <MoneyInput value={amount} onChange={(v) => { setAmount(v); setErrors((e) => ({ ...e, amount: undefined })); }} placeholder="0" />
      </Field>
      <div className="cab-field-chips">
        <span className="ui-field__label">Pul turi</span>
        <ChipGroup label="Pul turi" value={method} onChange={setMethod} options={METHODS} />
        <span className="cab-field-chips__hint">
          Kassada {METHOD_LABEL[method].toLowerCase()}: {som(kassa[method])}
        </span>
      </div>
      <Field label="Izoh" required error={errors.note} hint={income ? 'Kimdan, nima uchun' : 'Kimga, nima uchun'}>
        <Input
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setErrors((x) => ({ ...x, note: undefined }));
          }}
          maxLength={200}
          autoComplete="off"
        />
      </Field>
      {over && (
        <Alert tone="warning">
          {overText(METHOD_LABEL[method], kassa[method])} Pul haqiqatan olingan bo'lsa, davom etavering.
        </Alert>
      )}
    </FormDialog>
  );
}

/* ------------------------------------------------------------------ */
/* Xarajat: qo'shish va tahrirlash                                     */
/* ------------------------------------------------------------------ */

export type ExpenseDialogState = { mode: 'add' } | { mode: 'edit'; expense: Expense } | null;

function sourceLine(e: Expense): string {
  const m = e.method ? ` (${METHOD_LABEL[e.method].toLowerCase()})` : '';
  switch (e.source) {
    case 'kassa':
      return `Kassadan${m}. Tahrirda manba o'zgarmaydi — summa farqi kassada tuzatiladi.`;
    case 'hand':
      return `${e.employeeName || 'Xodim'} qo'lidagi puldan${m}. Summa farqi o'sha xodim qo'lida tuzatiladi.`;
    case 'personal':
      return `${e.employeeName || 'Xodim'}ning shaxsiy pulidan — kassaga ta'sir qilmaydi.`;
    default:
      return 'Kassa joriy etilishidan oldingi chiqim — pulga ta\'sir qilmaydi.';
  }
}

/**
 * Xarajat — ilovadagi "Chiqimlar" oynasi bilan bir xil: turkum, summa,
 * sana, izoh. Ega yozgan xarajat kassadan (naqd yoki karta) chiqadi.
 * Tahrirda pul manbai o'zgarmaydi: eski summa joyiga qaytib, yangisi
 * yoziladi (bitta yozuvda).
 */
export function ExpenseDialog({
  state,
  onClose,
  categories,
  cashReady,
  kassa,
  actions,
  now,
}: {
  state: ExpenseDialogState;
  onClose: () => void;
  categories: ExpenseCategory[];
  /** Kassa ochiq (qoidalar joylangan) — xarajat kassadan chiqadi. */
  cashReady: boolean;
  kassa: CashPair;
  actions: KassaActions;
  now: number;
}) {
  const toast = useToast();
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('naqd');
  const [day, setDay] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ category?: string; amount?: string; day?: string }>({});
  const editing = state?.mode === 'edit' ? state.expense : null;
  const openKey = state ? (state.mode === 'edit' ? `e:${state.expense.id}` : 'add') : null;
  const today = isoDayOf(now);

  useEffect(() => {
    if (!openKey) return;
    if (editing) {
      const key = expenseCategoryKey(editing);
      setCategoryId(categories.some((c) => c.id === key) ? key : OTHER_CATEGORY);
      setTitle(editing.title === editing.categoryName ? '' : editing.title);
      setAmount(digits(editing.amount));
      setDay(isoDayOf(editing.spentAt || now));
      setNote(editing.note);
    } else {
      setCategoryId('');
      setTitle('');
      setAmount('');
      setMethod('naqd');
      setDay(today);
      setNote('');
    }
    setErrors({});
  }, [openKey]);

  if (!state) return null;
  const value = amountOf(amount);
  const category = categories.find((c) => c.id === categoryId);
  const over = !editing && cashReady && value > Math.max(0, kassa[method]);

  const validate = () => {
    const e: typeof errors = {};
    if (!category) e.category = 'Turkumni tanlang';
    if (value <= 0) e.amount = 'Summani kiriting';
    const d = parseIsoDay(day);
    if (d === null) e.day = 'Sanani tanlang';
    else if (d > dayStartOf(now)) e.day = 'Kelgusi sana bo\'lmaydi';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  /** Sana o'zgarmagan bo'lsa — asl vaqt; bugun — hozir; boshqa kun — kun o'rtasi. */
  const spentAtOf = (): number => {
    const d = parseIsoDay(day) ?? dayStartOf(now);
    if (editing && isoDayOf(editing.spentAt) === day) return editing.spentAt;
    if (day === today) return now;
    return d + 12 * HOUR;
  };

  const submit = async () => {
    if (!category) return;
    const input: ExpenseInput = {
      title: title.trim() || category.name,
      amount: value,
      spentAt: spentAtOf(),
      note,
      category,
    };
    if (editing) {
      await actions.commit(expenseEditUpdate({ before: editing, expense: input, cashEnabled: cashReady, actor: actions.actor, newKey: actions.newKey }));
      toast.success('Chiqim saqlandi', editing.cash && value !== editing.amount ? 'Summa farqi pul manbaida tuzatildi.' : undefined);
    } else {
      const key = actions.newKey('expenses');
      await actions.commit(
        expenseAddUpdate({
          key,
          expense: input,
          ...(cashReady ? { money: { source: 'kassa' as const, method } } : {}),
          cashEnabled: cashReady,
          actor: actions.actor,
          newKey: actions.newKey,
        }),
      );
      toast.success(`${som(value)} xarajat yozildi`, cashReady ? `Kassadan (${METHOD_LABEL[method].toLowerCase()}) chiqdi.` : undefined);
    }
  };

  return (
    <FormDialog
      open
      onClose={onClose}
      title={editing ? 'Chiqimni tahrirlash' : 'Yangi xarajat'}
      description={editing ? undefined : cashReady ? 'Pul kassadan chiqadi va sof tushumdan ayiriladi.' : 'Chiqim ro\'yxatga yoziladi (kassa hali ochilmagan).'}
      icon={editing ? 'edit' : 'minus'}
      size="md"
      submitLabel="Saqlash"
      validate={validate}
      slowHint={SLOW_HINT}
      onSubmit={submit}
    >
      <div className="cab-field-chips">
        <span className="ui-field__label">
          Turkum<span className="ui-field__req" aria-hidden="true">*</span>
        </span>
        <ChipGroup
          label="Turkum"
          value={categoryId}
          onChange={(id) => {
            setCategoryId(id);
            setErrors((e) => ({ ...e, category: undefined }));
          }}
          options={categories.map((c) => ({ id: c.id, label: c.name }))}
        />
        {errors.category && <p className="ui-field__error">{errors.category}</p>}
      </div>
      <Field label="Nomi" optional hint={category ? `Bo'sh qolsa — "${category.name}"` : undefined}>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} autoComplete="off" />
      </Field>
      <div className="cab-form-2">
        <Field label="Summa" required error={errors.amount}>
          <MoneyInput value={amount} onChange={(v) => { setAmount(v); setErrors((e) => ({ ...e, amount: undefined })); }} placeholder="0" />
        </Field>
        <Field label="Sana" required error={errors.day}>
          <Input
            type="date"
            value={day}
            max={today}
            onChange={(e) => {
              setDay(e.target.value);
              setErrors((x) => ({ ...x, day: undefined }));
            }}
          />
        </Field>
      </div>
      {editing ? (
        <p className="cab-form-note">{sourceLine(editing)}</p>
      ) : (
        cashReady && (
          <div className="cab-field-chips">
            <span className="ui-field__label">Kassadan — qaysi pul</span>
            <ChipGroup label="Pul turi" value={method} onChange={setMethod} options={METHODS} />
            <span className="cab-field-chips__hint">
              Kassada {METHOD_LABEL[method].toLowerCase()}: {som(kassa[method])}
            </span>
          </div>
        )
      )}
      <Field label="Izoh" optional>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} />
      </Field>
      {over && (
        <Alert tone="warning">
          {overText(METHOD_LABEL[method], kassa[method])} Xarajat haqiqatan qilingan bo'lsa, davom etavering.
        </Alert>
      )}
    </FormDialog>
  );
}

/* ------------------------------------------------------------------ */
/* Chiqimni o'chirish                                                  */
/* ------------------------------------------------------------------ */

export function DeleteExpenseDialog({ expense, onClose, actions }: { expense: Expense | null; onClose: () => void; actions: KassaActions }) {
  const toast = useToast();
  const e = expense;
  const back =
    e && e.cash
      ? e.source === 'hand'
        ? `${som(e.amount)} ${e.employeeName || 'xodim'} qo'liga qaytadi.`
        : `${som(e.amount)} kassaga qaytadi${e.method ? ` (${METHOD_LABEL[e.method].toLowerCase()})` : ''}.`
      : 'Pulga ta\'sir qilmaydi (kassa jurnalida yo\'q).';
  return (
    <ConfirmDialog
      open={!!e}
      onClose={onClose}
      tone="danger"
      icon="trash"
      title="Chiqimni o'chirish"
      description={e ? `"${e.title || 'Nomsiz'}" — ${som(e.amount)} o'chiriladi.` : undefined}
      consequences={[back, 'Kassa jurnalida "Chiqim bekor qilindi" yozuvi qoladi.'].slice(0, e?.cash ? 2 : 1)}
      confirmLabel="O'chirish"
      onConfirm={async () => {
        if (!e) return;
        await actions.commit(expenseDeleteUpdate({ expense: e, actor: actions.actor, newKey: actions.newKey }));
        toast.success('Chiqim o\'chirildi', e.cash ? 'Pul joyiga qaytarildi.' : undefined);
      }}
    />
  );
}
