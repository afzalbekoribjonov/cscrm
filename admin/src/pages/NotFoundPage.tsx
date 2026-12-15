import { Link } from 'react-router-dom';

import { useNoIndex, useSeo } from '@/lib/seo';

export function NotFoundPage() {
  // Server noma'lum manzilga 404 holati bilan SPA qobig'ini beradi;
  // `noindex` — qo'shimcha kafolat (masalan, sayt ichida o'tilganda).
  useNoIndex();
  useSeo('Sahifa topilmadi');
  return (
    <section
      className="container"
      style={{ paddingBlock: 96, textAlign: 'center' }}
    >
      <h1 style={{ fontSize: 72, marginBottom: 0 }}>404</h1>
      <p className="muted" style={{ fontSize: 18 }}>
        Bunday sahifa topilmadi.
      </p>
      <Link className="btn btn--primary" to="/">
        Bosh sahifaga qaytish
      </Link>
    </section>
  );
}
