import { Link } from 'react-router-dom';

import { Icon } from '@/components/Icon';
import { useNoIndex, useSeo } from '@/lib/seo';

import { articleHref, popularArticles } from './content';
import { HelpSearch } from './HelpSearch';

/** Yordam markazi ichidagi "topilmadi" — qidiruv va mashhur maqolalar bilan. */
export function HelpNotFound() {
  useNoIndex();
  useSeo('Sahifa topilmadi');
  return (
    <div className="container hc-notfound">
      <span className="hc-notfound__icon" aria-hidden="true">
        <Icon name="search" size={28} />
      </span>
      <h1>Sahifa topilmadi</h1>
      <p className="muted">
        Havola eskirgan yoki manzil xato yozilgan bo&apos;lishi mumkin. Kerakli mavzuni qidirib ko&apos;ring:
      </p>
      <HelpSearch size="md" />
      <h2 className="hc-notfound__sub">Ko&apos;p o&apos;qiladigan maqolalar</h2>
      <ul className="hc-linklist">
        {popularArticles(6).map((a) => (
          <li key={a.slug}>
            <Link to={articleHref(a)}>
              <Icon name="doc" size={18} />
              <span>{a.title}</span>
              <Icon name="chevron-right" size={16} />
            </Link>
          </li>
        ))}
      </ul>
      <Link className="btn btn--ghost" to="/yordam">
        Yordam markaziga qaytish
      </Link>
    </div>
  );
}
