/**
 * Yordam matnlaridagi qisqa belgilashni bo'laklarga ajratish.
 *
 *   **qalin**            → { type: 'bold' }
 *   [matn](maqola:slug)  → { type: 'link', kind: 'article' }
 *   [matn](/yo'l)        → { type: 'link', kind: 'internal' }
 *   [matn](https://…)    → { type: 'link', kind: 'external' }
 *   [matn](tel:…)        → { type: 'link', kind: 'external' }
 *
 * React'ga bog'liq emas: qidiruv indeksi, yordamchi va sinovlar ham shu
 * yerdan foydalanadi. HTML hech qachon satr sifatida yig'ilmaydi —
 * matn React orqali chiqadi, demak XSS uchun yo'l yo'q.
 */

import { trialDays, withTrialDays } from '@/lib/plans';

export type LinkKind = 'article' | 'internal' | 'external';

export type Token =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: Token[] }
  | { type: 'link'; kind: LinkKind; target: string; label: string };

const PATTERN = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function linkKind(target: string): LinkKind | null {
  if (target.startsWith('maqola:')) return 'article';
  if (target.startsWith('/')) return 'internal';
  if (/^(https:\/\/|tel:|mailto:)/.test(target)) return 'external';
  return null;
}

export function tokenize(markup: string, allowBold = true): Token[] {
  const out: Token[] = [];
  let last = 0;
  for (const m of markup.matchAll(PATTERN)) {
    const at = m.index ?? 0;
    const [whole, bold, label, target] = m;
    if (bold !== undefined && !allowBold) continue;
    if (at > last) out.push({ type: 'text', text: markup.slice(last, at) });
    if (bold !== undefined) {
      // Qalin ichida havola bo'lishi mumkin, qalin ichida qalin — yo'q.
      out.push({ type: 'bold', children: tokenize(bold, false) });
    } else {
      const kind = linkKind(target!);
      // Noma'lum manzil (masalan, `javascript:`) — havola emas, matn.
      out.push(kind ? { type: 'link', kind, target: target!, label: label! } : { type: 'text', text: label! });
    }
    last = at + whole.length;
  }
  if (last < markup.length) out.push({ type: 'text', text: markup.slice(last) });
  return out;
}

/**
 * Belgilashsiz toza matn — qidiruv, meta tavsif va JSON-LD uchun.
 *
 * Sinov kunlari belgisi `days` bilan almashtiriladi; berilmasa — FAYLDAGI
 * qiymat: qidiruv indeksi va meta tavsif build paytida yig'iladi.
 * Sahifadagi matn (`Inline`) va FAQ JSON-LD esa joriy qiymatni oladi.
 */
export function plainText(markup: string, days: number = trialDays): string {
  return tokensText(tokenize(withTrialDays(markup, days)));
}

function tokensText(tokens: Token[]): string {
  return tokens
    .map((t) => (t.type === 'text' ? t.text : t.type === 'bold' ? tokensText(t.children) : t.label))
    .join('');
}

/** Matndagi barcha havolalar (sinovlar uchun: har biri to'g'ri joyga olib boradimi). */
export function linksIn(markup: string): { kind: LinkKind; target: string; label: string }[] {
  const found: { kind: LinkKind; target: string; label: string }[] = [];
  const walk = (tokens: Token[]) => {
    for (const t of tokens) {
      if (t.type === 'link') found.push({ kind: t.kind, target: t.target, label: t.label });
      else if (t.type === 'bold') walk(t.children);
    }
  };
  walk(tokenize(markup));
  return found;
}
