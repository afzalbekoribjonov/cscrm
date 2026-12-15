import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';

import { Icon } from '@/components/Icon';
import { useDebounced } from '@/lib/useDebounced';

import { useAssistant } from './assistant-context';
import { Highlight } from './Highlight';
import { findCategory } from './content';
import { parseQuery, search, type SearchHit } from './search';

/**
 * Yordam markazi qidiruvi — yozish bilan natija chiqadi (combobox).
 *
 * Klaviatura: ↑/↓ — natijalar bo'ylab, Enter — ochish (yoki barcha
 * natijalar sahifasi), Esc — yopish/tozalash, "/" — istalgan joydan
 * qidiruvga o'tish. Sichqoncha bosilganda fokus maydonda qoladi.
 */

type Option = { kind: 'hit'; hit: SearchHit } | { kind: 'all' } | { kind: 'ask' };

const MIN_QUERY = 2;
const LIVE_LIMIT = 6;

interface Props {
  size?: 'lg' | 'md';
  defaultValue?: string;
  /** "/" tugmasi shu maydonga olib kelsin (sahifada bittasida). */
  shortcut?: boolean;
}

export function HelpSearch({ size = 'lg', defaultValue = '', shortcut = false }: Props) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const debounced = useDebounced(value, 90);
  const navigate = useNavigate();
  const assistant = useAssistant();
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const hintId = useId();

  useEffect(() => setValue(defaultValue), [defaultValue]);

  const query = debounced.trim();
  const ready = query.length >= MIN_QUERY;
  const terms = useMemo(() => parseQuery(query), [query]);
  const hits = useMemo(() => (ready ? search(query, { limit: 50 }) : []), [ready, query]);
  const options: Option[] = useMemo(() => {
    if (!ready) return [];
    if (hits.length === 0) return [{ kind: 'ask' }];
    return [...hits.slice(0, LIVE_LIMIT).map((hit): Option => ({ kind: 'hit', hit })), { kind: 'all' }];
  }, [ready, hits]);

  useEffect(() => setActive(-1), [query]);

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shortcut]);

  const showAll = () => {
    const q = value.trim();
    if (!q) return;
    setOpen(false);
    inputRef.current?.blur();
    navigate(`/yordam?q=${encodeURIComponent(q)}`);
  };

  const choose = (o: Option) => {
    if (o.kind === 'all') return showAll();
    setOpen(false);
    inputRef.current?.blur();
    if (o.kind === 'ask') return assistant.open(value.trim());
    navigate(o.hit.href);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        if (options.length === 0) return;
        e.preventDefault();
        setOpen(true);
        setActive((i) => (i + 1) % options.length);
        break;
      case 'ArrowUp':
        if (options.length === 0) return;
        e.preventDefault();
        setOpen(true);
        setActive((i) => (i <= 0 ? options.length - 1 : i - 1));
        break;
      case 'Enter': {
        e.preventDefault();
        const o = open && active >= 0 ? options[active] : undefined;
        if (o) choose(o);
        else showAll();
        break;
      }
      case 'Escape':
        if (open && options.length > 0) {
          e.preventDefault();
          setOpen(false);
          setActive(-1);
        } else if (value) {
          e.preventDefault();
          setValue('');
        }
        break;
    }
  };

  // Ro'yxat ustida sichqoncha bosilganda fokus maydondan ketmasin.
  const keepFocus = (e: MouseEvent) => e.preventDefault();

  const expanded = open && options.length > 0;
  const activeId = expanded && active >= 0 ? `${listId}-${active}` : undefined;

  return (
    <div className={`hc-search hc-search--${size}`} role="search">
      <div className="hc-search__field">
        <span className="hc-search__icon" aria-hidden="true">
          <Icon name="search" size={size === 'lg' ? 22 : 19} />
        </span>
        <input
          ref={inputRef}
          type="search"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          placeholder="Masalan: xodim qo'shish"
          aria-label="Yordam markazidan qidirish"
          aria-describedby={hintId}
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          maxLength={120}
        />
        {value ? (
          <button
            type="button"
            className="hc-search__clear"
            onMouseDown={keepFocus}
            onClick={() => {
              setValue('');
              inputRef.current?.focus();
            }}
            aria-label="Qidiruvni tozalash"
          >
            <Icon name="close" size={18} />
          </button>
        ) : (
          shortcut && (
            <kbd className="hc-search__kbd" aria-hidden="true">
              /
            </kbd>
          )
        )}
      </div>

      <p id={hintId} className="hc-sr-only">
        Yozishingiz bilan natijalar chiqadi. Yuqori va pastki strelkalar bilan tanlang, Enter bilan oching.
      </p>
      <p className="hc-sr-only" aria-live="polite">
        {open && ready ? (hits.length > 0 ? `${hits.length} ta natija topildi` : 'Natija topilmadi') : ''}
      </p>

      <ul
        id={listId}
        role="listbox"
        aria-label="Qidiruv natijalari"
        className="hc-search__panel"
        hidden={!expanded}
        onMouseDown={keepFocus}
      >
        {options.map((o, i) => (
          <li
            key={o.kind === 'hit' ? o.hit.href : o.kind}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={active === i}
            className={`hc-option hc-option--${o.kind}`}
            onMouseEnter={() => setActive(i)}
            onClick={() => choose(o)}
          >
            {o.kind === 'hit' ? (
              <>
                <span className="hc-option__icon" aria-hidden="true">
                  <Icon name={o.hit.kind === 'faq' ? 'help' : 'doc'} size={18} />
                </span>
                <span className="hc-option__text">
                  <span className="hc-option__title">
                    <Highlight text={o.hit.title} terms={terms} />
                  </span>
                  <span className="hc-option__meta">
                    {o.hit.kind === 'faq' ? 'Savol-javob' : findCategory(o.hit.article?.category)?.title}
                  </span>
                  <span className="hc-option__snippet">
                    <Highlight text={o.hit.snippet} terms={terms} />
                  </span>
                </span>
              </>
            ) : o.kind === 'all' ? (
              <span className="hc-option__all">
                Barcha natijalar ({hits.length})
                <Icon name="arrow-right" size={16} />
              </span>
            ) : (
              <span className="hc-option__ask">
                <span className="hc-option__icon" aria-hidden="true">
                  <Icon name="sparkle" size={18} />
                </span>
                <span className="hc-option__text">
                  <span className="hc-option__title">Hech narsa topilmadi</span>
                  <span className="hc-option__snippet">Savolingizni yordamchiga bering — u javobni topishga yordam beradi.</span>
                </span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
