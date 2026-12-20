import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';

import { branding } from '@/lib/branding';
import { LESSONS } from '@/pages/marketing/videos/catalog';
import { Icon } from './Icon';
import { Wordmark } from './Logo';
import { ThemeToggle } from './ThemeToggle';

const NAV = [
  { to: '/', label: 'Bosh sahifa', end: true },
  { to: '/imkoniyatlar', label: 'Imkoniyatlar' },
  { to: '/narxlar', label: 'Narxlar' },
  // Bo'lim birinchi dars joylangandan keyin ko'rinadi.
  ...(LESSONS.length > 0 ? [{ to: '/video-darslar', label: 'Darsliklar' }] : []),
  { to: '/yordam', label: 'Yordam' },
  { to: '/aloqa', label: 'Aloqa' },
];

/** Soha sahifalari — sayt ostida alohida ustun bo'lib turadi. */
const SOLUTIONS = [
  { to: '/gilam-yuvish', label: 'Gilam yuvish' },
  { to: '/kimyoviy-tozalash', label: 'Kimyoviy tozalash' },
  { to: '/kir-yuvish', label: 'Kir yuvish' },
];

/**
 * iPhone uchun alohida ilova yo'q — veb-versiya (work.cscrm.uz) Safari'da
 * ochiladi. Bu tugma sarlavhada, telefon menyusida va pastki panelda turadi:
 * iPhone egasi uni qidirib yurmasligi kerak.
 */
function IphoneLink({ className }: { className: string }) {
  return (
    <a
      className={className}
      href={branding.webAppUrl}
      title="iPhone uchun veb-versiya — work.cscrm.uz"
      aria-label="iPhone uchun veb-versiya (work.cscrm.uz)"
    >
      <Icon name="phone" size={18} />
      <span className="iphone-link__label">iPhone</span>
    </a>
  );
}

const LEGAL = [
  { to: '/maxfiylik', label: 'Maxfiylik siyosati' },
  { to: '/oferta', label: 'Ommaviy oferta' },
];

/** Marketing sahifalari uchun umumiy karkas (header + footer). */
export function SiteLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const firstPath = useRef(pathname);

  // Sahifa almashganda menyu yopiladi — aks holda u ochiq qolib,
  // yangi sahifaning ustini bosib turardi.
  useEffect(() => setMenuOpen(false), [pathname]);

  // Yangi sahifa doim yuqoridan boshlansin. React Router skroll
  // holatini o'zi tiklamaydi: havolani bosgan odam yangi sahifaning
  // o'rtasiga tushib qolardi.
  //
  // Qavslar SHART: qisqa yozuvda (`() => window.scrollTo(...)`) funksiya
  // `scrollTo` qaytargan qiymatni qaytarib yuboradi, React esa uni
  // "tozalash funksiyasi" deb qabul qiladi va keyin chaqirmoqchi
  // bo'lganda butun sahifa qulaydi.
  //
  // Birinchi ochilishda SURILMAYDI: sahifa tayyor HTML bo'lib keladi va
  // odam skript yuklanguncha o'qishni boshlagan bo'lishi mumkin; brauzer
  // ham yangilangan sahifada skroll joyini o'zi tiklaydi.
  useEffect(() => {
    if (pathname === firstPath.current) return;
    firstPath.current = '';
    window.scrollTo(0, 0);
  }, [pathname]);

  // Esc bilan yopish: menyu ochiq qolib ketmasin.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        toggleRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <>
      <a className="skip-link" href="#main">
        Asosiy mazmunga o&apos;tish
      </a>

      <header className="site-header">
        <div
          className="container site-header__inner"
          style={{ position: 'relative' }}
        >
          <Link to="/" style={{ textDecoration: 'none' }} aria-label="CSCRM">
            <Wordmark />
          </Link>

          <nav
            id="site-nav"
            className="site-nav"
            aria-label="Asosiy menyu"
            // Tor ekranda menyu yopiq turadi va tugma bilan ochiladi —
            // buni CSS hal qiladi (`data-open`). JavaScript'dagi ekran
            // o'lchami emas: sahifa tayyor HTML bo'lib kelganda menyu
            // skript yuklanguncha ochilib turmasligi kerak.
            data-open={menuOpen || undefined}
          >
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => (isActive ? 'is-active' : '')}
              >
                {item.label}
              </NavLink>
            ))}
            {/* Biznes egalari uchun — ilovadagi login bilan. */}
            <NavLink to="/kabinet" className={({ isActive }) => (isActive ? 'is-active' : '')}>
              Kabinet
            </NavLink>
            <Link className="btn btn--primary" to="/yuklab-olish">
              <Icon name="download" size={18} />
              Yuklab olish
            </Link>
            <IphoneLink className="btn btn--ghost" />
          </nav>

          {/* Rejim tugmasi menyudan TASHQARIDA: u tor ekranda ham
              ko'rinib turishi kerak, menyu esa yopiq bo'lishi mumkin. */}
          <div className="site-header__end">
            <ThemeToggle />

            <IphoneLink className="btn btn--ghost site-header__cta site-header__ios" />
            <Link className="btn btn--primary site-header__cta" to="/yuklab-olish">
              <Icon name="download" size={18} />
              Yuklab olish
            </Link>

            <button
              ref={toggleRef}
              className="nav-toggle"
              aria-expanded={menuOpen}
              aria-controls="site-nav"
              aria-label={menuOpen ? 'Menyuni yopish' : 'Menyuni ochish'}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <Icon name={menuOpen ? 'close' : 'menu'} size={22} />
            </button>
          </div>
        </div>
      </header>

      <main id="main">
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="container">
          <div className="site-footer__grid">
            <div>
              <Wordmark size={32} />
              <p className="muted" style={{ marginTop: 12, fontSize: '0.94rem' }}>
                {branding.shortDescription}.
              </p>
            </div>

            <div>
              <h4>Sahifalar</h4>
              <ul>
                {NAV.map((item) => (
                  <li key={item.to}>
                    <Link to={item.to}>{item.label}</Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4>Yechimlar</h4>
              <ul>
                {SOLUTIONS.map((item) => (
                  <li key={item.to}>
                    <Link to={item.to}>{item.label}</Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4>Aloqa</h4>
              <ul>
                <li>
                  <a href={`tel:${branding.supportPhone.replace(/\s/g, '')}`}>
                    {branding.supportPhone}
                  </a>
                </li>
                <li>
                  <a href={`mailto:${branding.supportEmail}`}>
                    {branding.supportEmail}
                  </a>
                </li>
                <li>
                  <a href={branding.supportTelegram} rel="noreferrer noopener">
                    Telegram
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h4>Huquqiy</h4>
              <ul>
                {LEGAL.map((item) => (
                  <li key={item.to}>
                    <Link to={item.to}>{item.label}</Link>
                  </li>
                ))}
                <li>
                  <Link to="/kabinet">Biznes kabineti</Link>
                </li>
                {/* Platforma boshqaruv paneliga (/kirish) havola ATAYLAB yo'q:
                    u mijozlar uchun emas, manzil brauzerda qo'lda yoziladi. */}
              </ul>
            </div>
          </div>

          <div className="site-footer__bottom">
            {/* Yil sahifa yig'ilgan paytdagi bilan farq qilishi mumkin
                (yangi yil) — jonlantirishda bu xato hisoblanmasin. */}
            <span suppressHydrationWarning>
              © {new Date().getFullYear()} {branding.name}. Barcha huquqlar
              himoyalangan.
            </span>
            <span>{branding.tagline}</span>
          </div>
        </div>
      </footer>

      {/* Telefonda doim qo'l ostida turadigan chaqiruv paneli. */}
      <div className="mobile-cta">
        <Link className="btn btn--primary" to="/yuklab-olish">
          <Icon name="download" size={18} />
          Yuklab olish
        </Link>
        <IphoneLink className="btn btn--ghost" />
        {/* Uchta tugma tor ekranga sig'ishi uchun Telegram — faqat belgi. */}
        <a
          className="btn btn--ghost mobile-cta__icon"
          href={branding.supportTelegram}
          rel="noreferrer noopener"
          aria-label="Telegram orqali yozish"
          title="Telegram orqali yozish"
        >
          <Icon name="send" size={18} />
        </a>
      </div>
    </>
  );
}
