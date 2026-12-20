import { useEffect, useMemo, useRef } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';

import { Icon, type IconName } from '@/components/Icon';
import { branding } from '@/lib/branding';
import { useHydrated } from '@/lib/hydration';
import { useNoIndex, useSeo } from '@/lib/seo';
import { useTrialDays } from '@/lib/use-plans';

import { useAssistant } from './assistant-context';
import { HelpContact, JsonLd } from './components';
import { ARTICLES, articleHref, articlesIn, CATEGORIES, categoryHref, FAQ, findArticle, findCategory, popularArticles } from './content';
import { HelpSearch } from './HelpSearch';
import { Highlight } from './Highlight';
import { scrollToElement } from './hooks';
import { Inline } from './inline';
import { plainText } from './markup';
import { parseQuery, search } from './search';
import type { Article } from './types';

const DESCRIPTION =
  "CSCRM bo'yicha qo'llanmalar va javoblar: ro'yxatdan o'tish, buyurtmalar, xodimlar va vakolatlar, kassa, maosh, hisobotlar, obuna va iPhone'da ishlatish.";

/** Qidiruv maydoni ostidagi tayyor so'rovlar. */
const POPULAR_QUERIES = ["Xodim qo'shish", 'PIN-kod', "Obuna to'lovi", 'Excel', 'iPhone', 'Qarzdorlar'];

const ROLES: { icon: IconName; title: string; text: string; slugs: string[] }[] = [
  {
    icon: 'building',
    title: 'Biznes egasiman',
    text: "Hisob ochish, jamoani sozlash va biznesni kompyuterdan boshqarish.",
    slugs: ['biznesni-royxatdan-otkazish', 'birinchi-sozlash', 'xodim-qoshish', 'kabinet'],
  },
  {
    icon: 'people',
    title: 'Xodimman',
    text: "Ilovaga kirish, o'z ishim va ish haqim, buyurtmani topshirish.",
    slugs: ['xodim-qanday-kiradi', 'faoliyatim', 'topshirish-tolov-va-qarz', 'pin-kod'],
  },
  {
    icon: 'phone',
    title: "iPhone'dan ishlayman",
    text: "Ilova o'rnatmasdan work.cscrm.uz orqali — xuddi ilovadek.",
    slugs: ['iphone-da-ishlatish', 'bildirishnomalar', 'sozlamalar-qulf-va-korinish'],
  },
];

export function HelpHome() {
  const [params] = useSearchParams();
  // `?q=` faqat brauzerda ma'lum: tayyor HTML (prerender) bosh sahifani
  // ko'rsatadi, jonlantirilgach esa darhol natijalar chiziladi.
  const hydrated = useHydrated();
  const query = hydrated ? (params.get('q') ?? '').trim() : '';

  useSeo(query ? `«${query}» — qidiruv` : 'Yordam markazi', DESCRIPTION);

  return (
    <>
      <section className="hc-hero">
        <div className="container">
          <span className="eyebrow">Yordam markazi</span>
          <h1>{query ? 'Qidiruv natijalari' : 'Qanday yordam bera olamiz?'}</h1>
          {!query && (
            <p className="hc-hero__lead">
              CSCRM bo&apos;yicha {ARTICLES.length} ta qo&apos;llanma — biznes egasi, xodim va iPhone
              foydalanuvchilari uchun. Savolingizni yozing yoki bo&apos;limni tanlang.
            </p>
          )}
          <HelpSearch size="lg" defaultValue={query} shortcut />
          {!query && (
            <div className="hc-hero__popular">
              <span>Ko&apos;p qidiriladi:</span>
              {POPULAR_QUERIES.map((q) => (
                <Link key={q} className="hc-pill" to={`/yordam?q=${encodeURIComponent(q)}`}>
                  {q}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {query ? <SearchResults query={query} /> : <HomeSections />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Qidiruv natijalari                                                  */
/* ------------------------------------------------------------------ */

function SearchResults({ query }: { query: string }) {
  // Qidiruv sahifalari indekslanmaydi: ular cheksiz va bir-birini takrorlaydi.
  useNoIndex();
  const assistant = useAssistant();
  const terms = useMemo(() => parseQuery(query), [query]);
  const hits = useMemo(() => search(query, { limit: 30 }), [query]);

  return (
    <section className="container hc-results" aria-labelledby="hc-results-title">
      <h2 id="hc-results-title" className="hc-results__title">
        {hits.length > 0 ? (
          <>
            «{query}» bo&apos;yicha {hits.length} ta natija
          </>
        ) : (
          <>«{query}» bo&apos;yicha hech narsa topilmadi</>
        )}
      </h2>

      {hits.length > 0 ? (
        <ol className="hc-results__list">
          {hits.map((h) => (
            <li key={h.href}>
              {h.kind === 'article' && h.article ? (
                <Link className="hc-result" to={h.href}>
                  <span className="hc-result__meta">
                    <Icon name="doc" size={15} />
                    {findCategory(h.article.category)?.title}
                  </span>
                  <span className="hc-result__title">
                    <Highlight text={h.title} terms={terms} />
                  </span>
                  <span className="hc-result__snippet">
                    <Highlight text={h.snippet} terms={terms} />
                  </span>
                </Link>
              ) : (
                <div className="hc-result hc-result--faq">
                  <span className="hc-result__meta">
                    <Icon name="help" size={15} />
                    Savol-javob
                  </span>
                  <span className="hc-result__title">
                    <Highlight text={h.title} terms={terms} />
                  </span>
                  <span className="hc-result__snippet">
                    <Inline text={h.faq?.a ?? ''} />
                  </span>
                </div>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <div className="hc-empty">
          <p>Quyidagilarni sinab ko&apos;ring:</p>
          <ul className="hc-list">
            <li>Qisqaroq yozing — bir-ikki asosiy so&apos;z kifoya (masalan, «kassa» yoki «PIN»).</li>
            <li>So&apos;zning boshqa shaklini yozing: «buyurtma» o&apos;rniga «zakaz» va aksincha.</li>
            <li>Bo&apos;limlar ro&apos;yxatidan kerakli mavzuni tanlang yoki savolni yordamchiga bering.</li>
          </ul>
          <div className="hc-empty__actions">
            <button type="button" className="btn btn--primary" onClick={() => assistant.open(query)}>
              <Icon name="sparkle" size={18} />
              Yordamchidan so&apos;rash
            </button>
            <a className="btn btn--ghost" href={branding.supportTelegram} target="_blank" rel="noopener noreferrer">
              <Icon name="send" size={18} />
              Telegram&apos;da yozish
            </a>
            <Link className="btn btn--ghost" to="/yordam">
              Barcha bo&apos;limlar
            </Link>
          </div>
        </div>
      )}

      {hits.length > 0 && <HelpContact />}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Bosh sahifa bo'limlari                                              */
/* ------------------------------------------------------------------ */

function HomeSections() {
  const { hash } = useLocation();
  const firstRun = useRef(true);

  // "#savol-3" — savol-javob ochilib, ko'rinadigan joyga suriladi
  // (qidiruvdagi savol-javob natijasi shu manzilga olib keladi).
  useEffect(() => {
    const smooth = !firstRun.current;
    firstRun.current = false;
    const m = /^#savol-(\d+)$/.exec(hash);
    if (!m) return;
    const el = document.getElementById(`savol-${m[1]}`);
    if (!(el instanceof HTMLDetailsElement)) return;
    el.open = true;
    scrollToElement(el, smooth);
    el.querySelector('summary')?.focus({ preventScroll: true });
  }, [hash]);

  // Javoblardagi sinov kunlari — panelda qo'yilgan joriy qiymat (sahifadagi
  // matn bilan bir xil bo'lsin: qidiruv tizimi ikkalasini solishtiradi).
  const liveTrialDays = useTrialDays();
  const faqData = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: plainText(f.a, liveTrialDays) },
      })),
    }),
    [liveTrialDays],
  );

  return (
    <>
      <section className="container hc-section" aria-labelledby="hc-cats-title">
        <div className="hc-section__head">
          <h2 id="hc-cats-title">Bo&apos;limlar</h2>
        </div>
        <ul className="hc-cats">
          {CATEGORIES.map((c) => {
            const count = articlesIn(c.id).length;
            return (
              <li key={c.id}>
                <Link className="hc-cat" to={categoryHref(c.id)}>
                  <span className="icon-box" aria-hidden="true">
                    <Icon name={c.icon} />
                  </span>
                  <span className="hc-cat__title">{c.title}</span>
                  <span className="hc-cat__text">{c.description}</span>
                  <span className="hc-cat__count">
                    {count} ta maqola
                    <Icon name="arrow-right" size={16} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="hc-band" aria-labelledby="hc-roles-title">
        <div className="container hc-section">
          <div className="hc-section__head">
            <h2 id="hc-roles-title">Tezkor boshlash</h2>
            <p>O&apos;zingizga mos yo&apos;lni tanlang — eng kerakli maqolalar shu yerda.</p>
          </div>
          <ul className="hc-roles">
            {ROLES.map((r) => (
              <li key={r.title} className="hc-role-card">
                <span className="icon-box" aria-hidden="true">
                  <Icon name={r.icon} />
                </span>
                <h3>{r.title}</h3>
                <p>{r.text}</p>
                <ul className="hc-linklist">
                  {r.slugs
                    .map((s) => findArticle(s))
                    .filter((a): a is Article => Boolean(a))
                    .map((a) => (
                      <li key={a.slug}>
                        <Link to={articleHref(a)}>
                          <span>{a.title}</span>
                          <Icon name="chevron-right" size={16} />
                        </Link>
                      </li>
                    ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="container hc-section" aria-labelledby="hc-popular-title">
        <div className="hc-section__head">
          <h2 id="hc-popular-title">Ko&apos;p o&apos;qiladigan maqolalar</h2>
        </div>
        <ol className="hc-popular">
          {popularArticles(10).map((a) => (
            <li key={a.slug}>
              <Link to={articleHref(a)}>
                <span className="hc-popular__icon" aria-hidden="true">
                  <Icon name="doc" size={18} />
                </span>
                <span className="hc-popular__text">
                  <span className="hc-popular__title">{a.title}</span>
                  <span className="hc-popular__meta">{findCategory(a.category)?.title}</span>
                </span>
                <Icon name="chevron-right" size={16} />
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section className="hc-band" aria-labelledby="hc-faq-title">
        <div className="container hc-section hc-faq">
          <div className="hc-section__head">
            <h2 id="hc-faq-title">Tez-tez so&apos;raladigan savollar</h2>
          </div>
          {FAQ.map((f, i) => (
            <details key={f.q} id={`savol-${i + 1}`} className="faq">
              <summary>{f.q}</summary>
              <p>
                <Inline text={f.a} />
              </p>
            </details>
          ))}
          <JsonLd data={faqData} />
        </div>
      </section>

      <div className="container hc-section">
        <HelpContact />
      </div>
    </>
  );
}
