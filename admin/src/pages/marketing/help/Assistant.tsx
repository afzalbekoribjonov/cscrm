import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Link, useLocation } from 'react-router-dom';

import { Icon } from '@/components/Icon';
import { useIsomorphicLayoutEffect } from '@/lib/hydration';
import { branding } from '@/lib/branding';

import { answer, GREETING, type BotReply } from './bot';
import { useAssistant } from './assistant-context';
import { SUPPORT_TEL } from './components';
import { prefersReducedMotion, useMediaQuery } from './hooks';
import { Inline } from './inline';

/*
 * Yordamchi oynasi.
 *
 * Keng ekranda — o'ng pastki burchakdagi panel: sahifa bilan yonma-yon
 * ishlaydi va maqolaga o'tganda ochiq qoladi. Telefonda — butun ekran;
 * havola bosilganda yopiladi, aks holda maqola ko'rinmay qolardi.
 *
 * Suhbat brauzer varag'ining xotirasida (sessionStorage) saqlanadi —
 * sahifa yangilansa yoki yordam markazining boshqa sahifasiga o'tilsa,
 * yo'qolmaydi. Hech narsa serverga yuborilmaydi.
 */

type Message =
  | { id: number; from: 'user'; text: string }
  | { id: number; from: 'bot'; reply: BotReply };

const STORAGE_KEY = 'cscrm.help.chat.v1';
const MAX_MESSAGES = 40;
const MAX_INPUT = 300;
const MOBILE = '(max-width: 560px)';

function isMessage(m: unknown): m is Message {
  if (!m || typeof m !== 'object') return false;
  const o = m as Record<string, unknown>;
  if (typeof o.id !== 'number') return false;
  if (o.from === 'user') return typeof o.text === 'string';
  if (o.from !== 'bot' || !o.reply || typeof o.reply !== 'object') return false;
  const r = o.reply as Record<string, unknown>;
  return typeof r.text === 'string' && Array.isArray(r.links) && Array.isArray(r.quick);
}

function loadMessages(): Message[] {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isMessage).slice(-MAX_MESSAGES) : [];
  } catch {
    return [];
  }
}

function saveMessages(list: Message[]): void {
  try {
    if (list.length === 0) sessionStorage.removeItem(STORAGE_KEY);
    else sessionStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(-MAX_MESSAGES)));
  } catch {
    // Maxfiy rejim yoki xotira to'la — suhbat faqat shu sahifada qoladi.
  }
}

export function Assistant() {
  const { isOpen, open, close, takePending } = useAssistant();
  const [messages, setMessages] = useState<Message[]>(loadMessages);
  const [draft, setDraft] = useState('');
  const [pendingReplies, setPendingReplies] = useState(0);
  const mobile = useMediaQuery(MOBILE);
  const location = useLocation();
  const titleId = useId();

  const launcherRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const nextId = useRef(messages.reduce((max, m) => Math.max(max, m.id), 0) + 1);
  const wasOpen = useRef(false);
  const lastLocation = useRef(location.key);

  useEffect(() => saveMessages(messages), [messages]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const send = useCallback((raw: string) => {
    const text = raw.trim().slice(0, MAX_INPUT);
    if (!text) return;
    const reply = answer(text);
    setMessages((list) => [...list, { id: nextId.current++, from: 'user' as const, text }].slice(-MAX_MESSAGES));
    setDraft('');
    setPendingReplies((n) => n + 1);
    // Qisqa "yozmoqda" pauzasi: javob bir zumda paydo bo'lsa, ko'z uni
    // o'tkazib yuboradi. Harakatni kamaytirish yoqilgan bo'lsa — pauzasiz.
    const delay = prefersReducedMotion() ? 0 : 380 + Math.min(text.length * 6, 420);
    const t = window.setTimeout(() => {
      setMessages((list) => [...list, { id: nextId.current++, from: 'bot' as const, reply }].slice(-MAX_MESSAGES));
      setPendingReplies((n) => n - 1);
    }, delay);
    timers.current.push(t);
  }, []);

  // Boshqa joydan berilgan savol (masalan, topilmagan qidiruv).
  useEffect(() => {
    if (!isOpen) return;
    const ask = takePending();
    if (ask) send(ask);
  }, [isOpen, takePending, send]);

  // Fokus: ochilganda — yozish maydoniga (telefonda klaviatura ekranni
  // darhol yopmasin deb — panelning o'ziga), yopilganda — tugmaga qaytadi.
  useEffect(() => {
    if (isOpen) {
      wasOpen.current = true;
      if (mobile) panelRef.current?.focus({ preventScroll: true });
      else inputRef.current?.focus({ preventScroll: true });
    } else if (wasOpen.current) {
      wasOpen.current = false;
      launcherRef.current?.focus({ preventScroll: true });
    }
    // `mobile` ataylab kuzatilmaydi: ekran burilganda fokus sakramasin.
  }, [isOpen]);

  // Telefonda: orqadagi sahifa surilmasin; klaviatura ochilsa panel
  // ko'rinadigan qismga moslashsin (iOS Safari'da `100vh` klaviaturani hisobga olmaydi).
  useEffect(() => {
    if (!isOpen || !mobile) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const vv = window.visualViewport;
    const fit = () => {
      if (!vv || !panelRef.current) return;
      panelRef.current.style.setProperty('--hc-vh', `${Math.round(vv.height)}px`);
      panelRef.current.style.setProperty('--hc-vt', `${Math.round(vv.offsetTop)}px`);
    };
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    return () => {
      document.body.style.overflow = prevOverflow;
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
    };
  }, [isOpen, mobile]);

  // Telefonda havola bosilib sahifa almashsa — panel yopiladi.
  useEffect(() => {
    if (lastLocation.current === location.key) return;
    lastLocation.current = location.key;
    if (mobile) close();
  }, [location.key, mobile, close]);

  // Yangi xabar — pastga.
  useIsomorphicLayoutEffect(() => {
    const el = logRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [messages, pendingReplies]);

  useIsomorphicLayoutEffect(() => {
    if (isOpen && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [isOpen]);

  const reset = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setPendingReplies(0);
    setMessages([]);
    setDraft('');
    inputRef.current?.focus({ preventScroll: true });
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(draft);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      return;
    }
    // Telefonda panel butun ekranni egallaydi — Tab orqadagi
    // ko'rinmas sahifaga chiqib ketmasin.
    if (e.key === 'Tab' && mobile && panelRef.current) {
      const items = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled])',
      );
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  const typing = pendingReplies > 0;
  const lastBot = [...messages].reverse().find((m): m is Extract<Message, { from: 'bot' }> => m.from === 'bot');
  const quick = typing ? [] : (lastBot?.reply ?? GREETING).quick;

  if (!isOpen) {
    return (
      <button
        ref={launcherRef}
        type="button"
        className="hc-launcher"
        onClick={() => open()}
        aria-haspopup="dialog"
        aria-label="Yordamchini ochish"
      >
        <Icon name="chat" size={24} />
        <span className="hc-launcher__label">Yordamchi</span>
      </button>
    );
  }

  return (
    <section
      ref={panelRef}
      className="hc-chat"
      role="dialog"
      aria-modal={mobile || undefined}
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <header className="hc-chat__head">
        <span className="hc-chat__avatar" aria-hidden="true">
          <Icon name="sparkle" size={20} />
        </span>
        <div className="hc-chat__title">
          <h2 id={titleId}>CSCRM yordamchisi</h2>
          <p>Yordam markazi maqolalari asosida</p>
        </div>
        {messages.length > 0 && (
          <button type="button" className="hc-chat__icon" onClick={reset} title="Yangi suhbat" aria-label="Yangi suhbat boshlash">
            <Icon name="refresh" size={18} />
          </button>
        )}
        <button type="button" className="hc-chat__icon" onClick={close} title="Yopish" aria-label="Yordamchini yopish">
          <Icon name="close" size={20} />
        </button>
      </header>

      <div ref={logRef} className="hc-chat__log" role="log" aria-live="polite" aria-label="Suhbat">
        {messages.length === 0 && <BotBubble reply={GREETING} />}
        {messages.map((m) =>
          m.from === 'user' ? (
            <div key={m.id} className="hc-msg hc-msg--user">
              <span className="hc-sr-only">Siz: </span>
              {m.text}
            </div>
          ) : (
            <BotBubble key={m.id} reply={m.reply} />
          ),
        )}
        {typing && (
          <div className="hc-msg hc-msg--bot hc-typing">
            <span className="hc-sr-only">Yordamchi javob yozmoqda</span>
            <i aria-hidden="true" />
            <i aria-hidden="true" />
            <i aria-hidden="true" />
          </div>
        )}
      </div>

      {quick.length > 0 && (
        <div className="hc-chat__quick" role="group" aria-label="Tayyor savollar">
          {quick.map((q) => (
            <button key={q} type="button" className="hc-quick" onClick={() => send(q)}>
              {q}
            </button>
          ))}
        </div>
      )}

      <form className="hc-chat__form" onSubmit={onSubmit}>
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Savolingizni yozing…"
          aria-label="Savolingiz"
          maxLength={MAX_INPUT}
          autoComplete="off"
          enterKeyHint="send"
        />
        <button type="submit" className="hc-chat__send" disabled={!draft.trim()} aria-label="Yuborish">
          <Icon name="send" size={18} />
        </button>
      </form>
      <p className="hc-chat__note">Tayyor javoblar bilan ishlaydi. Parol va PIN-kodni hech kimga yozmang.</p>
    </section>
  );
}

function BotBubble({ reply }: { reply: BotReply }) {
  return (
    <div className="hc-msg hc-msg--bot">
      <span className="hc-sr-only">Yordamchi: </span>
      <p>
        <Inline text={reply.text} />
      </p>
      {reply.list && reply.list.length > 0 && (
        <ul>
          {reply.list.map((item) => (
            <li key={item}>
              <Inline text={item} />
            </li>
          ))}
        </ul>
      )}
      {reply.links.length > 0 && (
        <div className="hc-msg__links">
          {reply.links.map((l) => (
            <Link key={l.href} to={l.href} className="hc-msg__link">
              <Icon name="doc" size={16} />
              <span>{l.title}</span>
              <Icon name="chevron-right" size={16} />
            </Link>
          ))}
        </div>
      )}
      {reply.handoff && (
        <div className="hc-msg__handoff">
          <a className="hc-msg__btn hc-msg__btn--primary" href={branding.supportTelegram} target="_blank" rel="noopener noreferrer">
            <Icon name="send" size={16} />
            Telegram&apos;da yozish
          </a>
          <a className="hc-msg__btn" href={SUPPORT_TEL}>
            <Icon name="phone" size={16} />
            Qo&apos;ng&apos;iroq qilish
          </a>
        </div>
      )}
    </div>
  );
}
