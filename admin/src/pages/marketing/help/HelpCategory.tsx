import { Link, useParams } from 'react-router-dom';

import { Icon } from '@/components/Icon';
import { useSeo } from '@/lib/seo';

import { Breadcrumbs, HelpContact, RoleChips } from './components';
import { articleHref, articlesIn, CATEGORIES, categoryHref, findCategory } from './content';
import { HelpNotFound } from './HelpNotFound';
import { HelpSearch } from './HelpSearch';
import type { Category } from './types';

export function HelpCategory() {
  const { category } = useParams();
  const cat = findCategory(category);
  if (!cat) return <HelpNotFound />;
  return <CategoryView key={cat.id} cat={cat} />;
}

function CategoryView({ cat }: { cat: Category }) {
  const articles = articlesIn(cat.id);
  useSeo(`${cat.title} — Yordam markazi`, cat.description);

  return (
    <div className="container hc-layout">
      <CategoryNav current={cat.id} />

      <div className="hc-layout__main">
        <Breadcrumbs items={[{ label: 'Yordam markazi', to: '/yordam' }, { label: cat.title, to: categoryHref(cat.id) }]} />

        <header className="hc-cat-head">
          <span className="icon-box" aria-hidden="true">
            <Icon name={cat.icon} />
          </span>
          <div>
            <h1>{cat.title}</h1>
            <p>{cat.description}</p>
          </div>
        </header>

        <div className="hc-cat-search">
          <HelpSearch size="md" shortcut />
        </div>

        <p className="hc-count">{articles.length} ta maqola</p>
        <ul className="hc-rows">
          {articles.map((a) => (
            <li key={a.slug}>
              <Link className="hc-row" to={articleHref(a)}>
                <span className="hc-row__icon" aria-hidden="true">
                  <Icon name="doc" size={20} />
                </span>
                <span className="hc-row__text">
                  <span className="hc-row__title">{a.title}</span>
                  <span className="hc-row__summary">{a.summary}</span>
                  <RoleChips roles={a.roles} />
                </span>
                <span className="hc-row__chev" aria-hidden="true">
                  <Icon name="chevron-right" size={18} />
                </span>
              </Link>
            </li>
          ))}
        </ul>

        <HelpContact />
      </div>
    </div>
  );
}

/** Bo'limlar menyusi: keng ekranda — yon ustun, telefonda — suriladigan qator. */
export function CategoryNav({ current }: { current?: string }) {
  return (
    <nav className="hc-sidenav" aria-label="Yordam markazi bo'limlari">
      <p className="hc-sidenav__title">Bo&apos;limlar</p>
      <ul>
        {CATEGORIES.map((c) => (
          <li key={c.id}>
            <Link to={categoryHref(c.id)} aria-current={c.id === current ? 'page' : undefined}>
              <Icon name={c.icon} size={18} />
              <span>{c.title}</span>
              <span className="hc-sidenav__count">{articlesIn(c.id).length}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
