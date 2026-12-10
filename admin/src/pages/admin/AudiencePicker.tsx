import { Checkbox, ChipGroup } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { AUDIENCE_GROUPS, toggleGroup, type Audience } from '@/lib/audience';

/**
 * "Kimga": hammaga yoki guruhlar (boshqaruvchilar, ish bo'limlari).
 *
 * Kim qaysi guruhda ekanini server xodimning bazadagi vakolatidan
 * aniqlaydi — bu yerda faqat tanlov.
 */
export function AudiencePicker({
  value,
  onChange,
  error,
  label = 'Kimga',
}: {
  value: Audience;
  onChange: (audience: Audience) => void;
  error?: string | undefined;
  label?: string;
}) {
  const all = value === 'all';
  return (
    <fieldset className="ui-audience">
      <legend className="ui-field__label">{label}</legend>
      <Checkbox
        checked={all}
        onChange={(on) => onChange(on ? 'all' : [])}
        label="Hammaga"
        description="Barcha bizneslarning egalari va xodimlari"
      />
      <div className="ui-audience__groups" aria-disabled={all}>
        {AUDIENCE_GROUPS.map((g) => (
          <Checkbox
            key={g.id}
            checked={!all && value.includes(g.id)}
            disabled={all}
            onChange={(on) => onChange(toggleGroup(value, g.id, on))}
            label={g.label}
            description={g.hint}
          />
        ))}
      </div>
      {error && (
        <p className="ui-field__error" role="alert">
          <Icon name="error" size={14} />
          <span>{error}</span>
        </p>
      )}
    </fieldset>
  );
}

export type MessageStyle = 'normal' | 'promo';

const STYLES: { id: MessageStyle; label: string }[] = [
  { id: 'normal', label: 'Oddiy' },
  { id: 'promo', label: 'Reklama' },
];

/** Ilovada xabar qanday ko'rinadi: oddiy karta yoki rangli "reklama" banneri. */
export function StylePicker({
  value,
  onChange,
}: {
  value: MessageStyle;
  onChange: (style: MessageStyle) => void;
}) {
  return (
    <div className="ui-field">
      <span className="ui-field__label">Koʻrinish</span>
      <ChipGroup label="Koʻrinish" value={value} onChange={onChange} options={STYLES} />
      <p className="ui-field__hint">
        {value === 'promo'
          ? 'Rangli banner. Ilova ochilganda bir marta oynada ham chiqadi.'
          : 'Oddiy karta — faqat 🔔 Xabarlar boʻlimida.'}
      </p>
    </div>
  );
}
