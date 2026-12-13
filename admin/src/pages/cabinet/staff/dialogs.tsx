import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { Icon } from '@/components/Icon';
import { Alert, Button, ConfirmDialog, Dialog, Field, FormDialog, Input, useToast } from '@/components/ui';
import { cx } from '@/components/ui/logic';
import { errorText } from '@/components/ui/submission';
import { ApiError } from '@/lib/api';
import { som } from '@/lib/cabinet/format';
import { type Employee, fullName, SECTIONS, type StaffPay } from '@/lib/cabinet/model';
import {
  accessUpdate,
  activeUpdate,
  groupPin,
  isCompletePhone,
  knownPermissions,
  nameUpdate,
  newPinProblem,
  normalizePhone,
  payBody,
  payProblem,
  payUpdate,
  PERMISSION_KEYS,
  PERMISSION_META,
  PIN_MAX,
  PIN_MIN,
  SALARY_META,
  SECTION_META,
  suggestedPieces,
} from '@/lib/cabinet/staff';
import { formatPhone } from '@/lib/format';

import type { StaffActions } from './actions';
import { AccessEditor, type AccessValue, PayEditor, type PayValue, PhoneInput, PinInput } from './editors';

const NAME_MAX = 60;
const GONE = 'Bu xodim o\'chirilgan (masalan, ilovada) — o\'zgartirib bo\'lmaydi.';
const SLOW_SERVER = 'Aloqa sekin — so\'rov yuborilmoqda. Oynani yopmang: javob kelishi bilan natija shu yerda chiqadi.';
const SLOW_WRITE = 'Aloqa sekin — o\'zgarish yuborilmoqda. Oynani yopmang, tasdiq kelishi bilan o\'zi yopiladi.';

/** Ish uzoq cho'zilsa (6 soniya) — izoh ko'rsatish uchun. */
function useSlow(busy: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) {
      setSlow(false);
      return;
    }
    const t = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(t);
  }, [busy]);
  return slow;
}

/** Kirish ma'lumotini nusxalash — matn ilovadagi bilan bir xil. */
async function copyCredentials(phone: string, pin: string): Promise<boolean> {
  const text = `Telefon: ${formatPhone(phone)}\nPIN-kod: ${pin}`;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Eski brauzer yoki ruxsat yo'q — vaqtinchalik maydon orqali.
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      area.remove();
      back?.focus({ preventScroll: true });
    }
  }
}

/** Telefon va PIN — xodimga berish uchun (yaratilganda va PIN almashtirilganda). */
function Credentials({ phone, pin, children }: { phone: string; pin: string; children?: ReactNode }) {
  return (
    <div className="cab-cred">
      <p className="cab-cred__lead">Kirish ma'lumotlarini xodimga bering:</p>
      <dl className="cab-cred__list">
        <div>
          <dt>
            <Icon name="phone" size={16} /> Telefon
          </dt>
          <dd>{formatPhone(phone)}</dd>
        </div>
        <div>
          <dt>
            <Icon name="key" size={16} /> PIN-kod
          </dt>
          <dd className="cab-cred__pin">{groupPin(pin)}</dd>
        </div>
      </dl>
      {children}
      <p className="cab-cred__note">
        <Icon name="lock" size={14} /> PIN-kod faqat hozir ko'rinadi — u shifrlangan holda saqlanadi. Unutilsa, kartasidan yangisini berasiz.
      </p>
    </div>
  );
}

function CopyButton({ phone, pin }: { phone: string; pin: string }) {
  const toast = useToast();
  return (
    <Button
      variant="outline"
      icon="copy"
      onClick={async () => {
        if (await copyCredentials(phone, pin)) toast.success('Nusxa olindi', 'Telefon va PIN-kod — xodimga yuboring.');
        else toast.error('Nusxa olinmadi', 'Brauzer ruxsat bermadi — qo\'lda yozib oling.');
      }}
    >
      Nusxa olish
    </Button>
  );
}

/** Ism va telefon xatolari (serverdan kelgan kod bo'yicha maydonga). */
type InfoErrors = { name?: string; phone?: string; pin?: string };

/* ------------------------------------------------------------------ */
/* Yangi xodim — 3 qadam                                               */
/* ------------------------------------------------------------------ */

const STEPS = [
  { n: 1, label: 'Ma\'lumotlar' },
  { n: 2, label: 'Vakolatlar' },
  { n: 3, label: 'Maosh' },
] as const;
type Step = 1 | 2 | 3 | 4;

interface Created {
  id: string;
  name: string;
  phone: string;
  pin: string;
  payLater: boolean;
}

const EMPTY_ACCESS: AccessValue = { sections: new Set(), permissions: new Set() };
const EMPTY_PAY: PayValue = { type: null, monthly: '', pieces: new Set() };

/**
 * Ilovadagi "Xodim qo'shish" bilan bir xil: ma'lumotlar → vakolatlar →
 * maosh (ixtiyoriy). Xodim SERVERDA yaratiladi (PIN hash'lanadi, telefon
 * indeksi yoziladi). Oxirida telefon va PIN ko'rsatiladi — PIN boshqa
 * hech qachon ko'rinmaydi.
 */
export function CreateEmployeeDialog({
  open,
  onClose,
  actions,
  employees,
  onCreated,
  onOpenEmployee,
}: {
  open: boolean;
  onClose: () => void;
  actions: StaffActions;
  /** Jonli ro'yxat — telefon band ekanini serverga bormasdan aytish uchun. */
  employees: readonly Employee[];
  onCreated?: (id: string) => void;
  onOpenEmployee: (id: string) => void;
}) {
  const [step, setStep] = useState<Step>(1);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [access, setAccess] = useState<AccessValue>(EMPTY_ACCESS);
  const [pay, setPay] = useState<PayValue>(EMPTY_PAY);
  const [piecesTouched, setPiecesTouched] = useState(false);
  const [errors, setErrors] = useState<InfoErrors>({});
  const [payError, setPayError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const inFlight = useRef(false);
  const headRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const slow = useSlow(busy);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setName('');
    setPhone('');
    setPin('');
    setAccess(EMPTY_ACCESS);
    setPay(EMPTY_PAY);
    setPiecesTouched(false);
    setErrors({});
    setPayError(null);
    setError(null);
    setBusy(false);
    setCreated(null);
    inFlight.current = false;
  }, [open]);

  // Qadam almashganda — yuqoriga va sarlavhaga (ekran o'quvchi qayerdaligini aytadi).
  useEffect(() => {
    if (!open || step === 1) return;
    bodyRef.current?.closest('.ui-dialog__body')?.scrollTo({ top: 0 });
    headRef.current?.focus({ preventScroll: true });
  }, [open, step]);

  const dirty =
    step < 4 &&
    (name.trim() !== '' || phone !== '' || pin !== '' || access.sections.size > 0 || access.permissions.size > 0 || pay.type !== null);

  const checkInfo = (): boolean => {
    const e: InfoErrors = {};
    const trimmed = name.trim();
    if (!trimmed) e.name = 'Ismni kiriting';
    if (!isCompletePhone(phone)) e.phone = 'Telefon raqamini to\'liq kiriting';
    else {
      const taken = employees.find((x) => x.phone === normalizePhone(phone));
      if (taken) e.phone = `Bu raqam bilan xodim bor: ${fullName(taken)}.`;
    }
    const p = newPinProblem(pin);
    if (p) e.pin = p;
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const payInput = () => ({ type: pay.type!, monthly: Number(pay.monthly || 0), pieces: pay.pieces });

  const submit = async () => {
    if (inFlight.current) return;
    if (!checkInfo()) {
      setStep(1);
      return;
    }
    if (pay.type) {
      const p = payProblem(payInput());
      if (p) {
        setPayError(p);
        return;
      }
    }
    inFlight.current = true;
    setBusy(true);
    setError(null);
    const firstName = name.trim();
    const normalized = normalizePhone(phone);
    try {
      const id = await actions.create({
        firstName,
        phone: normalized,
        pin,
        sections: SECTIONS.filter((s) => access.sections.has(s)),
        permissions: PERMISSION_KEYS.filter((p) => access.permissions.has(p)),
        ...(pay.type ? { pay: payBody(payInput()) } : {}),
      });
      setCreated({ id, name: firstName, phone: normalized, pin, payLater: !pay.type });
      setStep(4);
      onCreated?.(id);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : undefined;
      if (code === 'invalid_name') {
        setErrors({ name: errorText(e) });
        setStep(1);
      } else if (code === 'weak_pin') {
        setErrors({ pin: errorText(e) });
        setStep(1);
      } else if (code === 'invalid_phone' || code === 'phone_taken') {
        setErrors({ phone: errorText(e) });
        setStep(1);
      } else if (code === 'invalid_pay') {
        setPayError(errorText(e));
      } else {
        setError(errorText(e));
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const next = () => {
    if (busy) return;
    if (step === 1) {
      if (checkInfo()) setStep(2);
    } else if (step === 2) setStep(3);
    else if (step === 3) void submit();
  };

  const onAccess = (v: AccessValue) => {
    setAccess(v);
    if (!piecesTouched) setPay((p) => ({ ...p, pieces: suggestedPieces(v.sections) }));
  };
  const onPay = (v: PayValue, touched?: boolean) => {
    setPayError(null);
    if (touched) setPiecesTouched(true);
    const pieces = !touched && !piecesTouched && v.type !== pay.type ? suggestedPieces(access.sections) : v.pieces;
    setPay({ ...v, pieces });
  };

  const summary = [
    access.sections.size === 0
      ? 'Bo\'lim tanlanmagan'
      : SECTIONS.filter((s) => access.sections.has(s))
          .map((s) => SECTION_META[s].short)
          .join(', '),
    `${access.permissions.size} ta vakolat`,
    pay.type ? SALARY_META[pay.type].label : 'Maosh keyinroq',
  ].join(' · ');

  if (step === 4 && created) {
    return (
      <Dialog
        open={open}
        onClose={onClose}
        // PIN faqat shu yerda ko'rinadi — tasodifiy bosish bilan yopilib ketmasin.
        dismissible={false}
        title="Xodim qo'shildi"
        description={created.name}
        icon="check"
        size="md"
        footer={
          <>
            <CopyButton phone={created.phone} pin={created.pin} />
            <Button variant="outline" iconEnd="arrow-right" onClick={() => onOpenEmployee(created.id)}>
              Kartasini ochish
            </Button>
            <Button onClick={onClose}>Tayyor</Button>
          </>
        }
      >
        <Credentials phone={created.phone} pin={created.pin}>
          <p className="cab-cred__hint">Xodim ilovaga (yoki work.cscrm.uz saytiga) shu telefon raqami va PIN-kod bilan kiradi.</p>
        </Credentials>
        {created.payLater && (
          <Alert tone="warning" title="Maosh turi belgilanmagan">
            Ishbayi hisoblanishi uchun xodim kartasidan «Maosh turi»ni belgilang.
          </Alert>
        )}
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dismissible={!busy && !dirty}
      title="Xodim qo'shish"
      description={step === 1 ? 'Xodim shu telefon raqami va PIN-kod bilan kiradi' : step === 2 ? 'Nimalarni ko\'ra va qila olishini belgilang' : 'Hozir belgilasangiz, xodim birinchi kundan to\'g\'ri hisoblanadi'}
      icon="user-plus"
      size="lg"
      onSubmit={next}
      footer={
        <>
          <Button variant="plain" onClick={onClose} disabled={busy}>
            Bekor qilish
          </Button>
          {step > 1 && (
            <Button variant="outline" icon="chevron-left" onClick={() => setStep((s) => (s > 1 ? ((s - 1) as Step) : s))} disabled={busy}>
              Orqaga
            </Button>
          )}
          <Button type="submit" loading={busy} iconEnd={step < 3 ? 'arrow-right' : undefined}>
            {step < 3 ? 'Keyingi' : 'Xodimni qo\'shish'}
          </Button>
        </>
      }
    >
      <div ref={bodyRef} className="cab-wizard">
        <ol className="cab-steps" aria-label="Qadamlar">
          {STEPS.map((s) => {
            const state = s.n < step ? 'done' : s.n === step ? 'current' : 'todo';
            return (
              <li key={s.n} className={cx('cab-steps__item', `is-${state}`)} aria-current={state === 'current' ? 'step' : undefined}>
                {state === 'done' ? (
                  <button type="button" className="cab-steps__btn" disabled={busy} onClick={() => setStep(s.n)}>
                    <span className="cab-steps__dot" aria-hidden="true">
                      <Icon name="check" size={14} strokeWidth={2.6} />
                    </span>
                    {s.label}
                  </button>
                ) : (
                  <span className="cab-steps__btn">
                    <span className="cab-steps__dot" aria-hidden="true">
                      {s.n}
                    </span>
                    {s.label}
                    {s.n === 3 && <span className="cab-steps__opt">ixtiyoriy</span>}
                  </span>
                )}
              </li>
            );
          })}
        </ol>

        <h3 ref={headRef} tabIndex={-1} className="ui-sr-only">
          {step}-qadam: {STEPS[step - 1]?.label}
        </h3>

        {step === 1 && (
          <div className="cab-wizard__fields">
            <Field label="Ism" required error={errors.name}>
              <Input
                value={name}
                maxLength={NAME_MAX}
                autoComplete="off"
                autoFocus
                placeholder="Xodimning ismi"
                disabled={busy}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errors.name) setErrors((x) => ({ ...x, name: undefined }));
                }}
              />
            </Field>
            <Field label="Telefon raqami" required error={errors.phone} hint="Xodim shu raqam bilan kiradi">
              <PhoneInput
                value={phone}
                disabled={busy}
                onChange={(d) => {
                  setPhone(d);
                  if (errors.phone) setErrors((x) => ({ ...x, phone: undefined }));
                }}
              />
            </Field>
            <Field label="PIN-kod" required error={errors.pin} hint={`${PIN_MIN}–${PIN_MAX} raqam. «Yaratish» tasodifiy PIN tuzib beradi.`}>
              <PinInput
                value={pin}
                disabled={busy}
                onChange={(p) => {
                  setPin(p);
                  if (errors.pin) setErrors((x) => ({ ...x, pin: undefined }));
                }}
              />
            </Field>
          </div>
        )}

        {step === 2 && <AccessEditor value={access} onChange={onAccess} disabled={busy} />}

        {step === 3 && <PayEditor value={pay} onChange={onPay} optional suggested={!piecesTouched} error={payError} disabled={busy} />}

        {step > 1 && <p className="cab-wizard__summary">{summary}</p>}

        {busy && slow && (
          <Alert tone="info" live>
            {SLOW_SERVER}
          </Alert>
        )}
        {error && (
          <Alert tone="danger" live>
            {error}
          </Alert>
        )}
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Ism                                                                 */
/* ------------------------------------------------------------------ */

export function NameDialog({ employee, gone, open, onClose, actions }: DialogProps) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const id = open ? (employee?.id ?? null) : null;

  useEffect(() => {
    if (!id || !employee) return;
    setName(fullName(employee));
    setError(undefined);
  }, [id]);

  if (!employee) return null;
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title="Ma'lumotlarni tahrirlash"
      description={fullName(employee)}
      icon="edit"
      size="sm"
      slowHint={SLOW_WRITE}
      validate={() => {
        if (!name.trim()) {
          setError('Ismni kiriting');
          return false;
        }
        return true;
      }}
      onSubmit={async () => {
        if (gone) throw new Error(GONE);
        const next = name.trim();
        if (next === employee.firstName && !employee.lastName) return;
        await actions.commit(nameUpdate(employee.id, next));
        toast.success('Ism saqlandi', next);
      }}
    >
      {gone && <Alert tone="warning">{GONE}</Alert>}
      <Field label="Ism" required error={error}>
        <Input
          value={name}
          maxLength={NAME_MAX}
          autoComplete="off"
          autoFocus
          onChange={(e) => {
            setName(e.target.value);
            setError(undefined);
          }}
        />
      </Field>
      <Field label="Telefon raqami" hint="Raqamni o'zgartirib bo'lmaydi — xodim shu raqam bilan kiradi. Boshqa raqam kerak bo'lsa, yangi xodim qo'shing.">
        <PhoneInput value={employee.phone.replace(/\D/g, '').slice(-9)} onChange={() => undefined} readOnly />
      </Field>
    </FormDialog>
  );
}

interface DialogProps {
  employee: Employee | null;
  /** Ochiq turganda o'chirildi — saqlab bo'lmaydi. */
  gone: boolean;
  open: boolean;
  onClose: () => void;
  actions: StaffActions;
}

/* ------------------------------------------------------------------ */
/* Vakolatlar                                                          */
/* ------------------------------------------------------------------ */

function labelsOf(sections: readonly string[], permissions: readonly string[]): string[] {
  return [
    ...sections.map((s) => SECTION_META[s as keyof typeof SECTION_META].label),
    ...permissions.map((p) => PERMISSION_META[p as keyof typeof PERMISSION_META].label),
  ];
}

export function AccessDialog({ employee, gone, open, onClose, actions }: DialogProps) {
  const toast = useToast();
  const [value, setValue] = useState<AccessValue>(EMPTY_ACCESS);
  const [initial, setInitial] = useState<AccessValue>(EMPTY_ACCESS);
  const id = open ? (employee?.id ?? null) : null;

  // Faqat oyna ochilganda: jonli yangilanish tanlovni o'chirib yubormasin.
  useEffect(() => {
    if (!id || !employee) return;
    const v = { sections: new Set(employee.sections), permissions: knownPermissions(employee) };
    setValue(v);
    setInitial(v);
  }, [id]);

  if (!employee) return null;
  const added = labelsOf(
    SECTIONS.filter((s) => value.sections.has(s) && !initial.sections.has(s)),
    PERMISSION_KEYS.filter((p) => value.permissions.has(p) && !initial.permissions.has(p)),
  );
  const removed = labelsOf(
    SECTIONS.filter((s) => !value.sections.has(s) && initial.sections.has(s)),
    PERMISSION_KEYS.filter((p) => !value.permissions.has(p) && initial.permissions.has(p)),
  );
  const changed = added.length + removed.length > 0;

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title="Vakolatlar"
      description={fullName(employee)}
      icon="shield"
      size="lg"
      submitLabel={changed ? 'Saqlash' : 'Yopish'}
      slowHint={SLOW_WRITE}
      onSubmit={async () => {
        if (!changed) return;
        if (gone) throw new Error(GONE);
        await actions.commit(accessUpdate(employee.id, value.sections, value.permissions));
        toast.success('Vakolatlar saqlandi', fullName(employee));
      }}
    >
      {gone && <Alert tone="warning">{GONE}</Alert>}
      <AccessEditor value={value} onChange={setValue} />
      <div className={cx('cab-diff', !changed && 'is-none')} aria-live="polite">
        {!changed ? (
          <span>O'zgarish yo'q</span>
        ) : (
          <>
            {added.length > 0 && (
              <p>
                <b className="cab-pos">Beriladi:</b> {added.join(', ')}
              </p>
            )}
            {removed.length > 0 && (
              <p>
                <b className="cab-neg">Olinadi:</b> {removed.join(', ')}
              </p>
            )}
          </>
        )}
      </div>
    </FormDialog>
  );
}

/* ------------------------------------------------------------------ */
/* PIN-kod                                                             */
/* ------------------------------------------------------------------ */

export function PinDialog({
  employee,
  gone,
  open,
  onClose,
  actions,
  onDone,
  now,
}: DialogProps & { onDone: () => void; now: number }) {
  const toast = useToast();
  const [pin, setPin] = useState('');
  const [fieldError, setFieldError] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const inFlight = useRef(false);
  const slow = useSlow(busy);
  const id = open ? (employee?.id ?? null) : null;

  useEffect(() => {
    if (!id) return;
    setPin('');
    setFieldError(undefined);
    setError(null);
    setBusy(false);
    setDone(null);
    inFlight.current = false;
  }, [id]);

  if (!employee) return null;
  const locked = (employee.lockedUntil ?? 0) > now;

  if (done) {
    return (
      <Dialog
        open={open}
        onClose={onClose}
        dismissible={false}
        title="PIN-kod almashtirildi"
        description={fullName(employee)}
        icon="check"
        footer={
          <>
            <CopyButton phone={employee.phone} pin={done} />
            <Button onClick={onClose}>Tayyor</Button>
          </>
        }
      >
        <Credentials phone={employee.phone} pin={done}>
          <p className="cab-cred__hint">Eski PIN endi ishlamaydi. Xodim keyingi kirishda shu PIN bilan kiradi.</p>
        </Credentials>
      </Dialog>
    );
  }

  const submit = async () => {
    if (inFlight.current) return;
    const problem = newPinProblem(pin);
    if (problem) {
      setFieldError(problem);
      return;
    }
    if (gone) {
      setError(GONE);
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await actions.resetPin(employee.id, pin);
      setDone(pin);
      onDone();
      toast.success('PIN-kod almashtirildi', fullName(employee));
    } catch (e) {
      if (e instanceof ApiError && e.code === 'weak_pin') setFieldError(errorText(e));
      else setError(errorText(e));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dismissible={!busy}
      title="Yangi PIN-kod"
      description={fullName(employee)}
      icon="key"
      size="sm"
      onSubmit={() => void submit()}
      footer={
        <>
          <Button variant="plain" onClick={onClose} disabled={busy}>
            Bekor qilish
          </Button>
          <Button type="submit" loading={busy}>
            Almashtirish
          </Button>
        </>
      }
    >
      <div className="cab-wizard__fields">
        {gone && <Alert tone="warning">{GONE}</Alert>}
        {locked && (
          <Alert tone="info" title="Kirish vaqtincha yopiq">
            Ko'p marta xato PIN kiritilgan. Yangi PIN berilsa, kirish darhol ochiladi.
          </Alert>
        )}
        <Field label="Yangi PIN-kod" required error={fieldError} hint={`${PIN_MIN}–${PIN_MAX} raqam. «Yaratish» tasodifiy PIN tuzib beradi.`}>
          <PinInput
            value={pin}
            disabled={busy}
            onChange={(p) => {
              setPin(p);
              setFieldError(undefined);
            }}
          />
        </Field>
        <p className="cab-wizard__summary">Eski PIN darhol ishlamay qoladi. Hozir ilovada ochiq turgan sessiyasi davom etadi.</p>
        {busy && slow && (
          <Alert tone="info" live>
            {SLOW_SERVER}
          </Alert>
        )}
        {error && (
          <Alert tone="danger" live>
            {error}
          </Alert>
        )}
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Maosh turi                                                          */
/* ------------------------------------------------------------------ */

function payValueOf(pay: StaffPay | undefined, e: Employee): PayValue {
  if (!pay) return { type: 'piece', monthly: '', pieces: suggestedPieces(e.sections) };
  return { type: pay.type, monthly: pay.monthly > 0 ? String(Math.round(pay.monthly)) : '', pieces: new Set(pay.pieces) };
}

function samePay(a: PayValue, b: PayValue): boolean {
  if (a.type !== b.type) return false;
  if ((a.type === 'fixed' || a.type === 'mixed') && Number(a.monthly || 0) !== Number(b.monthly || 0)) return false;
  if (a.type === 'piece' || a.type === 'mixed') {
    if (a.pieces.size !== b.pieces.size) return false;
    for (const k of a.pieces) if (!b.pieces.has(k)) return false;
  }
  return true;
}

export function PayDialog({ employee, gone, open, onClose, actions, pay }: DialogProps & { pay: StaffPay | undefined }) {
  const toast = useToast();
  const [value, setValue] = useState<PayValue>(EMPTY_PAY);
  const [initial, setInitial] = useState<PayValue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const id = open ? (employee?.id ?? null) : null;

  useEffect(() => {
    if (!id || !employee) return;
    const v = payValueOf(pay, employee);
    setValue(v);
    setInitial(pay ? v : null);
    setError(null);
    setTouched(false);
  }, [id]);

  if (!employee) return null;
  const input = () => ({ type: value.type ?? 'piece', monthly: Number(value.monthly || 0), pieces: value.pieces });

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title="Maosh turi"
      description={fullName(employee)}
      icon="money"
      submitLabel="Saqlash"
      slowHint={SLOW_WRITE}
      validate={() => {
        const p = payProblem(input());
        setError(p);
        return !p;
      }}
      onSubmit={async () => {
        if (initial && samePay(value, initial)) return;
        if (gone) throw new Error(GONE);
        await actions.commit(payUpdate(employee.id, input()));
        toast.success('Maosh turi saqlandi', fullName(employee));
      }}
    >
      {gone && <Alert tone="warning">{GONE}</Alert>}
      {!pay && <Alert tone="info">Hozir maosh turi belgilanmagan — shu sababli ishbayi hisoblanmayapti.</Alert>}
      <PayEditor
        value={value}
        onChange={(v, touched) => {
          setValue(v);
          setError(null);
          if (touched) setTouched(true);
        }}
        suggested={!pay && !touched}
        error={error}
      />
    </FormDialog>
  );
}

/* ------------------------------------------------------------------ */
/* Bloklash va o'chirish                                               */
/* ------------------------------------------------------------------ */

export function BlockDialog({ employee, gone, open, onClose, actions, hand }: DialogProps & { hand: number }) {
  const toast = useToast();
  if (!employee) return null;
  const name = fullName(employee);
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      tone="danger"
      icon="ban"
      title="Xodimni bloklash"
      description={`${name} tizimdan darhol chiqariladi va qayta kira olmaydi. Keyin yana faollashtirish mumkin.`}
      consequences={[
        'Bloklangan xodimning ishbayisi hisobotlarda hisobga kirmaydi (faollashtirilsa — qaytadi).',
        ...(Math.abs(hand) >= 1 ? [`Qo'lida ${som(hand)} bor — uni Kassa sahifasida qabul qilish mumkin.`] : []),
      ]}
      confirmLabel="Bloklash"
      onConfirm={async () => {
        // O'chirilgan xodimga yozilsa — faqat `active` dan iborat "arvoh" yozuv paydo bo'lardi.
        if (gone) throw new Error(GONE);
        await actions.commit(activeUpdate(employee.id, false));
        toast.success(`${name} bloklandi`);
      }}
    />
  );
}

export function DeleteDialog({
  employee,
  open,
  onClose,
  actions,
  hand,
  onDeleting,
  onDeleted,
}: Omit<DialogProps, 'gone'> & {
  hand: number;
  /** O'chirish boshlandi (true) yoki xato bilan tugadi (false) — sahifa "topilmadi" deb sakramasin. */
  onDeleting?: (pending: boolean) => void;
  onDeleted?: () => void;
}) {
  const toast = useToast();
  if (!employee) return null;
  const name = fullName(employee);
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      tone="danger"
      icon="trash"
      title="Xodimni o'chirish"
      description={`${name} butunlay o'chiriladi va tizimga kira olmaydi. Bu amalni ortga qaytarib bo'lmaydi.`}
      consequences={[
        'Ochiq turgan sessiyasi ham darhol bekor qilinadi.',
        'Ish tarixi, kassa jurnali va hisobotlardagi yozuvlari saqlanib qoladi.',
        ...(Math.abs(hand) >= 1 ? [`Qo'lida ${som(hand)} bor — o'chirilgandan keyin ham Kassa sahifasida ko'rinadi va qabul qilinadi.`] : []),
        'Vaqtincha to\'xtatish uchun bloklash kifoya.',
      ]}
      requireText={name}
      confirmLabel="Butunlay o'chirish"
      onConfirm={async () => {
        onDeleting?.(true);
        try {
          await actions.remove(employee.id);
        } catch (e) {
          onDeleting?.(false);
          throw e;
        }
        toast.success(`${name} o'chirildi`);
        onDeleted?.();
      }}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Boshqaruvchi                                                        */
/* ------------------------------------------------------------------ */

export type DialogKind = 'name' | 'access' | 'pin' | 'pay' | 'block' | 'delete';

/**
 * Bitta joydan: qaysi xodim uchun qaysi oyna ochiq. Oyna JONLI yozuvni
 * ko'rsatadi; ochiq turganda xodim o'chirilsa (masalan, ilovada) —
 * oxirgi ko'rinishi qoladi va saqlash rad etiladi.
 */
export function useEmployeeDialogs(input: {
  employees: readonly Employee[];
  staff: Map<string, StaffPay> | null;
  hands: (id: string) => number;
  actions: StaffActions;
  now: number;
  onPinChanged: () => void;
  onDeleting?: (id: string, pending: boolean) => void;
  onDeleted?: (id: string) => void;
}) {
  const toast = useToast();
  const [state, setState] = useState<{ kind: DialogKind; id: string; snap: Employee } | null>(null);
  const open = useCallback((kind: DialogKind, e: Employee) => setState({ kind, id: e.id, snap: e }), []);
  const close = useCallback(() => setState(null), []);

  const live = state ? (input.employees.find((e) => e.id === state.id) ?? null) : null;
  const employee = live ?? state?.snap ?? null;
  const gone = state !== null && live === null;
  const common = { employee, gone, onClose: close, actions: input.actions };
  const { actions } = input;

  const employees = input.employees;
  const unblock = useCallback(
    async (e: Employee) => {
      if (!employees.some((x) => x.id === e.id)) {
        toast.error('Faollashtirib bo\'lmadi', GONE);
        return;
      }
      try {
        await actions.commit(activeUpdate(e.id, true));
        toast.success(`${fullName(e)} faollashtirildi`, 'Endi tizimga yana kira oladi.');
      } catch (err) {
        toast.error('Faollashtirib bo\'lmadi', errorText(err));
      }
    },
    [actions, employees, toast],
  );

  const element = (
    <>
      <NameDialog {...common} open={state?.kind === 'name'} />
      <AccessDialog {...common} open={state?.kind === 'access'} />
      <PinDialog {...common} open={state?.kind === 'pin'} onDone={input.onPinChanged} now={input.now} />
      <PayDialog {...common} open={state?.kind === 'pay'} pay={state ? input.staff?.get(state.id) : undefined} />
      <BlockDialog {...common} open={state?.kind === 'block'} hand={state ? input.hands(state.id) : 0} />
      <DeleteDialog
        {...common}
        open={state?.kind === 'delete'}
        hand={state ? input.hands(state.id) : 0}
        onDeleting={state ? (pending) => input.onDeleting?.(state.id, pending) : undefined}
        onDeleted={state ? () => input.onDeleted?.(state.id) : undefined}
      />
    </>
  );

  return { open, unblock, element };
}
