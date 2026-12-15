import { Link } from 'react-router-dom';

import { Icon } from '@/components/Icon';
import { branding } from '@/lib/branding';

import { useAssistant } from './assistant-context';
import { ROLE_LABEL } from './content';
import type { Role } from './types';

/* ------------------------------------------------------------------ */
/* Tuzilgan ma'lumot (qidiruv tizimlari uchun)                         */
/* ------------------------------------------------------------------ */

/**
 * JSON-LD. `<` belgisi qochiriladi — matn ichidagi `</script>` tegni
 * yopib, sahifaga kod qo'sha olmasin (matn o'zimizniki bo'lsa ham).
 */
export function JsonLd({ data }: { data: object }) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

/* ------------------------------------------------------------------ */
/* Non yo'li                                                           */
/* ------------------------------------------------------------------ */

export interface Crumb {
  label: string;
  to?: string;
}

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.label,
      ...(c.to ? { item: `${branding.websiteUrl}${c.to}` } : {}),
    })),
  };
  return (
    <nav className="hc-crumbs" aria-label="Siz shu yerdasiz">
      <ol>
        {items.map((c, i) => (
          <li key={c.label}>
            {i > 0 && <Icon name="chevron-right" size={14} />}
            {c.to && i < items.length - 1 ? (
              <Link to={c.to}>{c.label}</Link>
            ) : (
              <span aria-current={i === items.length - 1 ? 'page' : undefined}>{c.label}</span>
            )}
          </li>
        ))}
      </ol>
      <JsonLd data={data} />
    </nav>
  );
}

/* ------------------------------------------------------------------ */
/* Kim uchun                                                           */
/* ------------------------------------------------------------------ */

export function RoleChips({ roles }: { roles: Role[] }) {
  return (
    <span className="hc-roles-chips">
      {roles.map((r) => (
        <span key={r} className="hc-role">
          {ROLE_LABEL[r]}
        </span>
      ))}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Aloqa                                                               */
/* ------------------------------------------------------------------ */

export const SUPPORT_TEL = `tel:${branding.supportPhone.replace(/\s/g, '')}`;

export function HelpContact({ question }: { question?: string }) {
  const assistant = useAssistant();
  return (
    <section className="hc-contact" aria-labelledby="hc-contact-title">
      <span className="hc-contact__icon" aria-hidden="true">
        <Icon name="chat" size={26} />
      </span>
      <div className="hc-contact__text">
        <h2 id="hc-contact-title">Javob topmadingizmi?</h2>
        <p>
          Yordamchi tayyor javoblarni bir zumda topadi. Murakkab masalada esa CSCRM yordam xizmati
          mutaxassisi yordam beradi.
        </p>
      </div>
      <div className="hc-contact__actions">
        <button type="button" className="btn btn--primary" onClick={() => assistant.open(question)}>
          <Icon name="sparkle" size={18} />
          Yordamchidan so&apos;rash
        </button>
        <a className="btn btn--ghost" href={branding.supportTelegram} target="_blank" rel="noopener noreferrer">
          <Icon name="send" size={18} />
          Telegram
        </a>
        <a className="btn btn--ghost" href={SUPPORT_TEL}>
          <Icon name="phone" size={18} />
          {branding.supportPhone}
        </a>
      </div>
    </section>
  );
}
