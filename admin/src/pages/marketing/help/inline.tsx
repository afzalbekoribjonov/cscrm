import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { TRIAL_DAYS_TOKEN, withTrialDays } from '@/lib/plans';
import { useTrialDays } from '@/lib/use-plans';

import { articleHref, findArticle } from './content';
import { tokenize, type Token } from './markup';

/**
 * Belgilangan matnni React elementlariga aylantiradi (`markup.ts`).
 *
 * Ichki havolalar `<Link>` — sahifa qayta yuklanmaydi va yordamchi
 * oynasi ochiq qoladi. Tashqi havolalar yangi varaqda ochiladi.
 */
export function Inline({ text }: { text: string }) {
  if (text.includes(TRIAL_DAYS_TOKEN)) return <TrialInline text={text} />;
  return <>{render(tokenize(text))}</>;
}

/** Sinov kunlari bor matn: raqam serverdan — panelda o'zgartiriladi. */
function TrialInline({ text }: { text: string }) {
  const days = useTrialDays();
  return <>{render(tokenize(withTrialDays(text, days)))}</>;
}

function render(tokens: Token[]): ReactNode[] {
  return tokens.map((t, i) => {
    if (t.type === 'text') return <Fragment key={i}>{t.text}</Fragment>;
    if (t.type === 'bold') return <strong key={i}>{render(t.children)}</strong>;

    if (t.kind === 'article') {
      const article = findArticle(t.target.slice('maqola:'.length));
      // Topilmagan maqola — matn bo'lib qoladi (sinov buni ushlaydi).
      if (!article) return <Fragment key={i}>{t.label}</Fragment>;
      return (
        <Link key={i} to={articleHref(article)}>
          {t.label}
        </Link>
      );
    }
    if (t.kind === 'internal') {
      return (
        <Link key={i} to={t.target}>
          {t.label}
        </Link>
      );
    }
    const newTab = t.target.startsWith('https://');
    return (
      <a
        key={i}
        href={t.target}
        {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      >
        {t.label}
      </a>
    );
  });
}
