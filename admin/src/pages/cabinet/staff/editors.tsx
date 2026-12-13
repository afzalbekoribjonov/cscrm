import { type AriaAttributes, useLayoutEffect, useRef, useState } from 'react';

import { Icon } from '@/components/Icon';
import { MoneyInput } from '@/components/MoneyInput';
import { Badge, Button, Checkbox, Field } from '@/components/ui';
import { useFieldProps } from '@/components/ui/Field';
import { cx } from '@/components/ui/logic';
import { type PieceKind, PIECE_KINDS, type SalaryType, type Section, SECTIONS } from '@/lib/cabinet/model';
import {
  ACCESS_PRESETS,
  formatLocal,
  generatePin,
  localDigits,
  PERMISSION_GROUPS,
  PERMISSION_META,
  type PermissionKey,
  PIECE_LABEL,
  PIN_MAX,
  PIN_MIN,
  presetOf,
  SALARY_META,
  SECTION_META,
} from '@/lib/cabinet/staff';

type FieldAttrs = { id?: string; 'aria-describedby'?: string; 'aria-invalid'?: AriaAttributes['aria-invalid']; required?: boolean };

/* ------------------------------------------------------------------ */
/* Telefon                                                             */
/* ------------------------------------------------------------------ */

/**
 * "+998" dan keyingi 9 raqam: "90 123 45 67" ko'rinishida. Kursor
 * raqamlar sanog'i bo'yicha tiklanadi — o'rtadagi raqamni tuzatsa
 * oxiriga sakramaydi. "+998 90…" ni butunlay qo'yib yuborsa ham to'g'ri.
 */
export function PhoneInput({
  value,
  onChange,
  disabled,
  readOnly,
}: {
  /** Faqat mahalliy raqamlar, ko'pi 9 ta. */
  value: string;
  onChange: (digits: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
}) {
  const field = useFieldProps<FieldAttrs>({});
  const ref = useRef<HTMLInputElement>(null);
  const caretDigits = useRef<number | null>(null);

  useLayoutEffect(() => {
    const input = ref.current;
    const want = caretDigits.current;
    if (!input || want === null) return;
    caretDigits.current = null;
    const text = input.value;
    let seen = 0;
    let offset = text.length;
    for (let i = 0; i < text.length; i++) {
      if (seen === want) {
        offset = i;
        break;
      }
      if (/\d/.test(text[i] ?? '')) seen++;
    }
    input.setSelectionRange(offset, offset);
  });

  return (
    <div className={cx('cab-phone', disabled && 'is-disabled', readOnly && 'is-readonly')}>
      <span className="cab-phone__prefix" aria-hidden="true">
        +998
      </span>
      <input
        {...field}
        ref={ref}
        className="ui-input cab-phone__input"
        type="tel"
        inputMode="tel"
        autoComplete="off"
        placeholder="90 123 45 67"
        value={formatLocal(value)}
        disabled={disabled}
        readOnly={readOnly}
        aria-label={field.id ? undefined : 'Telefon raqami'}
        onChange={(e) => {
          const typed = e.target.value;
          const next = localDigits(typed);
          const caret = e.target.selectionStart ?? typed.length;
          const rawBefore = typed.slice(0, caret).replace(/\D/g, '').length;
          // "+998" bilan qo'yilgan bo'lsa, tashlangan 3 raqam kursordan oldin edi.
          const all = typed.replace(/\D/g, '');
          const droppedPrefix = all.length > 9 && all.startsWith('998') ? 3 : 0;
          caretDigits.current = Math.min(next.length, Math.max(0, rawBefore - droppedPrefix));
          onChange(next);
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* PIN-kod                                                             */
/* ------------------------------------------------------------------ */

/** 8–12 raqam; "Yaratish" tasodifiy (oson bo'lmagan) PIN tuzadi va ko'rsatadi. */
export function PinInput({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (pin: string) => void;
  disabled?: boolean;
}) {
  const field = useFieldProps<FieldAttrs>({});
  const [visible, setVisible] = useState(false);
  return (
    <div className="cab-pin">
      <input
        {...field}
        className="ui-input cab-pin__input"
        type={visible ? 'text' : 'password'}
        inputMode="numeric"
        autoComplete="new-password"
        maxLength={PIN_MAX + 4}
        placeholder={`${PIN_MIN}–${PIN_MAX} raqam`}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, PIN_MAX))}
      />
      <button
        type="button"
        className="cab-pin__eye"
        aria-label={visible ? 'PIN-kodni yashirish' : 'PIN-kodni ko\'rsatish'}
        aria-pressed={visible}
        disabled={disabled}
        onClick={() => setVisible((v) => !v)}
      >
        <Icon name={visible ? 'lock' : 'unlock'} size={18} />
      </button>
      <Button
        variant="outline"
        icon="sparkle"
        disabled={disabled}
        onClick={() => {
          onChange(generatePin());
          setVisible(true);
        }}
      >
        Yaratish
      </Button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Vakolatlar                                                          */
/* ------------------------------------------------------------------ */

export interface AccessValue {
  sections: Set<Section>;
  permissions: Set<PermissionKey>;
}

/**
 * Ilovadagi `AccessEditor`: "Tez tanlash" (lavozim andozasi), bo'limlar
 * va guruhlangan qo'shimcha vakolatlar. Andoza tanlansa — keyin istalgan
 * belgini qo'shish/olib tashlash mumkin; tanlov andozaga teng bo'lsa,
 * u belgilanib turadi.
 */
export function AccessEditor({
  value,
  onChange,
  disabled,
}: {
  value: AccessValue;
  onChange: (v: AccessValue) => void;
  disabled?: boolean;
}) {
  const matched = presetOf(value.sections, value.permissions);
  const empty = value.sections.size === 0 && value.permissions.size === 0;

  const toggleSection = (s: Section, on: boolean) => {
    const next = new Set(value.sections);
    if (on) next.add(s);
    else next.delete(s);
    onChange({ ...value, sections: next });
  };
  const togglePermission = (p: PermissionKey, on: boolean) => {
    const next = new Set(value.permissions);
    if (on) next.add(p);
    else next.delete(p);
    onChange({ ...value, permissions: next });
  };
  const setGroup = (members: readonly PermissionKey[], on: boolean) => {
    const next = new Set(value.permissions);
    for (const p of members) {
      if (on) next.add(p);
      else next.delete(p);
    }
    onChange({ ...value, permissions: next });
  };

  return (
    <div className="cab-access">
      <section className="cab-access__box" aria-labelledby="cab-access-presets">
        <h3 id="cab-access-presets" className="cab-access__title">
          Tez tanlash
        </h3>
        <p className="cab-access__hint">Lavozimni tanlang — keyin istalgan vakolatni qo'shasiz yoki olib tashlaysiz.</p>
        <div className="chips cab-access__presets" role="group" aria-label="Lavozim andozasi">
          {ACCESS_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              className={cx('chip', matched?.key === p.key && 'is-active')}
              aria-pressed={matched?.key === p.key}
              title={p.hint}
              disabled={disabled}
              onClick={() => onChange({ sections: new Set(p.sections), permissions: new Set(p.permissions) })}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className={cx('cab-access__summary', empty && 'is-empty')} aria-live="polite">
          <Icon name={empty ? 'info' : 'shield'} size={16} />
          <span>
            {empty
              ? 'Hech narsa tanlanmagan — xodim faqat o\'z faoliyatini ko\'radi.'
              : [`${value.sections.size} ta bo'lim · ${value.permissions.size} ta vakolat`, matched ? `«${matched.label}»` : null]
                  .filter(Boolean)
                  .join(' · ')}
          </span>
          {!empty && (
            <button type="button" className="cab-link" disabled={disabled} onClick={() => onChange({ sections: new Set(), permissions: new Set() })}>
              Tozalash
            </button>
          )}
        </div>
      </section>

      <section className="cab-access__box" aria-labelledby="cab-access-sections">
        <h3 id="cab-access-sections" className="cab-access__title">
          Bo'limlar
        </h3>
        <p className="cab-access__hint">Xodim faqat tanlangan bo'limlarni ochadi.</p>
        <div className="cab-access__list">
          {SECTIONS.map((s) => (
            <Checkbox
              key={s}
              checked={value.sections.has(s)}
              disabled={disabled}
              onChange={(on) => toggleSection(s, on)}
              label={SECTION_META[s].label}
              description={SECTION_META[s].hint}
            />
          ))}
        </div>
      </section>

      {PERMISSION_GROUPS.map((g) => {
        const on = g.members.filter((p) => value.permissions.has(p)).length;
        const all = on === g.members.length;
        return (
          <section key={g.key} className="cab-access__box" aria-labelledby={`cab-access-${g.key}`}>
            <div className="cab-access__head">
              <div>
                <h3 id={`cab-access-${g.key}`} className="cab-access__title">
                  {g.label} <span className="cab-access__count">{on}/{g.members.length}</span>
                </h3>
                <p className="cab-access__hint">{g.hint}</p>
              </div>
              <button type="button" className="cab-link" disabled={disabled} onClick={() => setGroup(g.members, !all)}>
                {all ? 'Tozalash' : 'Hammasi'}
              </button>
            </div>
            <div className="cab-access__list">
              {g.members.map((p) => (
                <Checkbox
                  key={p}
                  checked={value.permissions.has(p)}
                  disabled={disabled}
                  onChange={(v) => togglePermission(p, v)}
                  label={
                    <>
                      {PERMISSION_META[p].label}
                      {PERMISSION_META[p].sensitive && (
                        <Badge tone="warning" className="cab-access__flag">
                          Muhim
                        </Badge>
                      )}
                    </>
                  }
                  description={PERMISSION_META[p].hint}
                />
              ))}
            </div>
          </section>
        );
      })}

      <ul className="cab-access__notes">
        <li>
          <Icon name="info" size={15} />
          Qo'shimcha vakolat bo'lim ichidagi amalni kengaytiradi: masalan o'lchash uchun Yuvish bo'limi ham tanlangan bo'lishi kerak.
        </li>
        <li>
          <Icon name="shield" size={15} />
          «Muhim» belgili vakolatlar pulga yoki qaytarib bo'lmaydigan o'zgarishga tegadi — ularni ishonchli xodimga bering.
        </li>
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Maosh turi                                                          */
/* ------------------------------------------------------------------ */

export interface PayValue {
  /** `null` — "Keyinroq" (faqat yangi xodimda). */
  type: SalaryType | null;
  /** Oylik — faqat raqamlar ("2500000"). */
  monthly: string;
  pieces: Set<PieceKind>;
}

const TYPES: SalaryType[] = ['piece', 'fixed', 'mixed'];

/** Ilovadagi `PayEditor`: tur, oylik summa va ishbayi qaysi ishlar uchun. */
export function PayEditor({
  value,
  onChange,
  optional,
  suggested,
  error,
  disabled,
}: {
  value: PayValue;
  onChange: (v: PayValue, touchedPieces?: boolean) => void;
  /** "Keyinroq" tanlovi (yangi xodim). */
  optional?: boolean;
  /** Ish turlari bo'limlardan taklif qilingan (hali qo'lda o'zgartirilmagan). */
  suggested?: boolean;
  error?: string | null;
  disabled?: boolean;
}) {
  const t = value.type;
  const hasFixed = t === 'fixed' || t === 'mixed';
  const hasPiece = t === 'piece' || t === 'mixed';
  return (
    <div className="cab-pay">
      <div className="chips" role="group" aria-label="Maosh turi">
        {optional && (
          <button
            type="button"
            className={cx('chip', t === null && 'is-active')}
            aria-pressed={t === null}
            disabled={disabled}
            onClick={() => onChange({ ...value, type: null })}
          >
            Keyinroq
          </button>
        )}
        {TYPES.map((k) => (
          <button
            key={k}
            type="button"
            className={cx('chip', t === k && 'is-active')}
            aria-pressed={t === k}
            disabled={disabled}
            onClick={() => onChange({ ...value, type: k })}
          >
            {SALARY_META[k].label}
          </button>
        ))}
      </div>
      <p className="cab-pay__hint">{t === null ? 'Maosh turini keyin xodim kartasidagi «Maosh turi» dan belgilaysiz.' : SALARY_META[t].hint}</p>

      {hasFixed && (
        <Field label="Oylik summa" hint="Har oy beriladigan qat'iy qism, so'mda.">
          <div className="cab-money-row">
            <MoneyInput value={value.monthly} onChange={(d) => onChange({ ...value, monthly: d })} placeholder="0" disabled={disabled} />
            <span className="cab-money-row__unit">so'm</span>
          </div>
        </Field>
      )}

      {hasPiece && (
        <div className="cab-pay__pieces">
          <p className="cab-pay__label">Ishbayi qaysi ishlar uchun</p>
          <p className="cab-pay__hint">{suggested ? 'Bo\'limlarga qarab tanlandi. ' : ''}Narxlar ilovadagi «Maosh sozlamasi»da belgilanadi.</p>
          <div className="chips" role="group" aria-label="Ishbayi ish turlari">
            {PIECE_KINDS.map((k) => {
              const on = value.pieces.has(k);
              return (
                <button
                  key={k}
                  type="button"
                  className={cx('chip', on && 'is-active')}
                  aria-pressed={on}
                  disabled={disabled}
                  onClick={() => {
                    const next = new Set(value.pieces);
                    if (on) next.delete(k);
                    else next.add(k);
                    onChange({ ...value, pieces: next }, true);
                  }}
                >
                  {on && <Icon name="check" size={14} strokeWidth={2.4} />}
                  {PIECE_LABEL[k]}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <p className="cab-pay__error" role="alert">
          <Icon name="error" size={16} />
          {error}
        </p>
      )}
    </div>
  );
}
