import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';

import { Icon } from '@/components/Icon';
import { branding } from '@/lib/branding';
import { canonicalUrl, useSeo } from '@/lib/seo';

import { formatDuration, lessonHref, lessonsForArticle } from '../videos/catalog';
import { BotDownloadButton, LessonPlayer } from '../videos/LessonPlayer';

import { ArticleBody } from './ArticleBody';
import { useAssistant } from './assistant-context';
import { Breadcrumbs, HelpContact, RoleChips } from './components';
import { articleHref, articlesIn, categoryHref, findArticle, findCategory } from './content';
import { HelpNotFound } from './HelpNotFound';
import { anchorId, scrollToElement } from './hooks';
import type { Article } from './types';

export function HelpArticle() {
  const { category, slug } = useParams();
  const { hash } = useLocation();
  const article = findArticle(slug);
  if (!article) return <HelpNotFound />;
  // Maqola boshqa bo'limga ko'chirilgan bo'lsa ham eski havola ishlasin.
  if (article.category !== category) return <Navigate to={`${articleHref(article)}${hash}`} replace />;
  return <ArticleView key={article.slug} article={article} />;
}

interface TocItem {
  id: string;
  text: string;
}

function ArticleView({ article }: { article: Article }) {
  const cat = findCategory(article.category)!;
  const { hash } = useLocation();
  useSeo(article.title, article.summary);

  const { anchors, toc } = useMemo(() => {
    const taken = new Set<string>();
    const map = new Map<number, string>();
    const items: TocItem[] = [];
    article.body.forEach((b, i) => {
      if (b.type !== 'h') return;
      const id = anchorId(b.text, taken);
      map.set(i, id);
      items.push({ id, text: b.text });
    });
    return { anchors: map, toc: items };
  }, [article]);

  const siblings = articlesIn(article.category);
  const index = siblings.findIndex((a) => a.slug === article.slug);
  const prev = index > 0 ? siblings[index - 1] : undefined;
  const next = index < siblings.length - 1 ? siblings[index + 1] : undefined;
  const related = article.related.map((s) => findArticle(s)).filter((a): a is Article => Boolean(a));
  // Bir maqolaga bir nechta dars to'g'ri kelishi mumkin (masalan, «Maosh»):
  // birinchisi pleyerda, qolganlari havola bo'lib chiqadi.
  const [lesson, ...moreLessons] = lessonsForArticle(article.slug);

  // Sarlavhaga to'g'ridan-to'g'ri havola (#bolim) bilan kelinsa.
  // Mundarijadagi bosishlarni brauzerning o'zi suradi (oddiy `<a href="#…">`).
  const firstRun = useRef(true);
  useEffect(() => {
    const smooth = !firstRun.current;
    firstRun.current = false;
    if (!hash) return;
    const el = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (el) scrollToElement(el, smooth);
  }, [hash]);

  const active = useActiveHeading(toc.map((t) => t.id));

  return (
    <div className="container hc-article">
      <article className="hc-article__main" aria-labelledby="hc-article-title">
        <Breadcrumbs
          items={[
            { label: 'Yordam markazi', to: '/yordam' },
            { label: cat.title, to: categoryHref(cat.id) },
            { label: article.title, to: articleHref(article) },
          ]}
        />

        <header className="hc-article__head">
          <h1 id="hc-article-title">{article.title}</h1>
          <p className="hc-lead">{article.summary}</p>
          <div className="hc-meta">
            <span>Kim uchun:</span>
            <RoleChips roles={article.roles} />
            <CopyLink />
          </div>
        </header>

        {toc.length >= 2 && (
          <details className="hc-toc-mobile">
            <summary>
              Ushbu maqolada <span>{toc.length} ta bo&apos;lim</span>
            </summary>
            <TocList items={toc} active={active} />
          </details>
        )}

        {lesson && (
          <section className="hc-lesson" aria-label="Video dars">
            <LessonPlayer lesson={lesson} />
            <div className="hc-lesson__bar">
              <span className="muted">Video dars · {formatDuration(lesson.duration)}</span>
              <BotDownloadButton lesson={lesson} />
            </div>
            {moreLessons.length > 0 && (
              <p className="hc-lesson__more muted">
                Shu mavzuda yana:{' '}
                {moreLessons.map((l, i) => (
                  <span key={l.id}>
                    {i > 0 && ', '}
                    <Link to={lessonHref(l)}>«{l.title}»</Link> ({formatDuration(l.duration)})
                  </span>
                ))}
              </p>
            )}
          </section>
        )}

        <ArticleBody blocks={article.body} anchors={anchors} />

        <Feedback />

        {(prev || next) && (
          <nav className="hc-pager" aria-label="Shu bo'limdagi boshqa maqolalar">
            {prev && (
              <Link className="hc-pager__link hc-pager__link--prev" to={articleHref(prev)} rel="prev">
                <span className="hc-pager__dir">
                  <Icon name="chevron-left" size={16} />
                  Oldingi
                </span>
                <span className="hc-pager__title">{prev.title}</span>
              </Link>
            )}
            {next && (
              <Link className="hc-pager__link hc-pager__link--next" to={articleHref(next)} rel="next">
                <span className="hc-pager__dir">
                  Keyingi
                  <Icon name="chevron-right" size={16} />
                </span>
                <span className="hc-pager__title">{next.title}</span>
              </Link>
            )}
          </nav>
        )}

        {related.length > 0 && (
          <section className="hc-related" aria-labelledby="hc-related-title">
            <h2 id="hc-related-title">Bog&apos;liq maqolalar</h2>
            <ul>
              {related.map((a) => (
                <li key={a.slug}>
                  <Link className="hc-related__card" to={articleHref(a)}>
                    <span className="hc-related__title">{a.title}</span>
                    <span className="hc-related__summary">{a.summary}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <HelpContact />
      </article>

      <aside className="hc-article__aside" aria-label="Maqola bo'yicha harakat">
        <div className="hc-aside-sticky">
          {toc.length >= 2 && (
            <nav className="hc-toc" aria-label="Ushbu maqolada">
              <p className="hc-aside__title">Ushbu maqolada</p>
              <TocList items={toc} active={active} />
            </nav>
          )}
          <nav className="hc-aside-cat" aria-label={`«${cat.title}» bo'limi`}>
            <p className="hc-aside__title">{cat.title}</p>
            <ul>
              {siblings.map((a) => (
                <li key={a.slug}>
                  <Link to={articleHref(a)} aria-current={a.slug === article.slug ? 'page' : undefined}>
                    {a.title}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </aside>
    </div>
  );
}

function TocList({ items, active }: { items: TocItem[]; active: string | null }) {
  return (
    <ol className="hc-toc__list">
      {items.map((t) => (
        <li key={t.id}>
          <a href={`#${t.id}`} aria-current={t.id === active ? 'location' : undefined}>
            {t.text}
          </a>
        </li>
      ))}
    </ol>
  );
}

/**
 * Hozir ekranning yuqori qismida turgan sarlavha (mundarijada ajratiladi).
 * Sarlavhalar orasida — oxirgi o'tilgani faol qoladi.
 */
function useActiveHeading(ids: string[]): string | null {
  const key = ids.join('|');
  const [active, setActive] = useState<string | null>(ids[0] ?? null);
  useEffect(() => {
    const list = key ? key.split('|') : [];
    if (list.length === 0 || typeof IntersectionObserver === 'undefined') return;
    const visible = new Set<string>();
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target.id);
          else visible.delete(e.target.id);
        }
        const first = list.find((id) => visible.has(id));
        if (first) setActive(first);
      },
      { rootMargin: '-90px 0px -60% 0px' },
    );
    for (const id of list) {
      const el = document.getElementById(id);
      if (el) obs.observe(el);
    }
    return () => obs.disconnect();
  }, [key]);
  return active;
}

/* ------------------------------------------------------------------ */
/* Havolani nusxalash                                                  */
/* ------------------------------------------------------------------ */

function CopyLink() {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const { pathname } = useLocation();
  useEffect(() => {
    if (status === 'idle') return;
    const t = window.setTimeout(() => setStatus('idle'), 2000);
    return () => window.clearTimeout(t);
  }, [status]);

  const label = status === 'copied' ? 'Nusxalandi' : status === 'failed' ? "Nusxalab bo'lmadi" : 'Havolani nusxalash';
  return (
    <button
      type="button"
      className="hc-copy"
      onClick={() => {
        copyText(canonicalUrl(pathname)).then(
          () => setStatus('copied'),
          () => setStatus('failed'),
        );
      }}
    >
      <Icon name={status === 'copied' ? 'check' : 'copy'} size={16} />
      <span aria-live="polite">{label}</span>
    </button>
  );
}

/**
 * Buferga nusxalash. Zamonaviy usul bo'lmasa (eski brauzer, ichki
 * brauzerlar) — yashirin matn maydoni orqali eski usul.
 */
function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  return new Promise((resolve, reject) => {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (ok) resolve();
    else reject(new Error('Nusxalab bo\'lmadi'));
  });
}

/* ------------------------------------------------------------------ */
/* Foydali bo'ldimi                                                    */
/* ------------------------------------------------------------------ */

function Feedback() {
  const [vote, setVote] = useState<'yes' | 'no' | null>(null);
  const assistant = useAssistant();

  return (
    <section className="hc-feedback" aria-labelledby="hc-feedback-title">
      {vote === null && (
        <>
          <h2 id="hc-feedback-title">Maqola foydali bo&apos;ldimi?</h2>
          <div className="hc-feedback__actions">
            <button type="button" className="hc-vote" onClick={() => setVote('yes')}>
              <Icon name="thumb-up" size={18} />
              Ha
            </button>
            <button type="button" className="hc-vote" onClick={() => setVote('no')}>
              <Icon name="thumb-down" size={18} />
              Yo&apos;q
            </button>
          </div>
        </>
      )}
      {vote === 'yes' && (
        <p id="hc-feedback-title" className="hc-feedback__done" role="status">
          <Icon name="check" size={18} />
          Rahmat! Yana savol bo&apos;lsa, yordamchi doim shu yerda.
        </p>
      )}
      {vote === 'no' && (
        <div className="hc-feedback__no" role="status">
          <h2 id="hc-feedback-title">Uzr, javob to&apos;liq bo&apos;lmabdi</h2>
          <p>Savolingizni yordamchiga yozing yoki yordam xizmatiga murojaat qiling — mutaxassis javob beradi.</p>
          <div className="hc-feedback__actions">
            <button type="button" className="btn btn--primary" onClick={() => assistant.open()}>
              <Icon name="sparkle" size={18} />
              Yordamchidan so&apos;rash
            </button>
            <a className="btn btn--ghost" href={branding.supportTelegram} target="_blank" rel="noopener noreferrer">
              <Icon name="send" size={18} />
              Telegram
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
