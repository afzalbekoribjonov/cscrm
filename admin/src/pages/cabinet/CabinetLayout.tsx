import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';

import { Icon, type IconName } from '@/components/Icon';
import { Wordmark } from '@/components/Logo';
import { Alert, Button, ButtonLink, Cluster, Drawer, IconButton } from '@/components/ui';
import { cx } from '@/components/ui/logic';
import { CabinetDataRoot } from '@/lib/cabinet/data/provider';
import { useOnline, useUnsavedGuard } from '@/lib/cabinet/data/store';
import { useOwnerAuth } from '@/lib/owner-auth';
import { useTheme } from '@/lib/theme';

/**
 * Kabinet bo'limlari. `tab: false` — telefondagi pastki menyuda yo'q (joy
 * tor): yon menyuda (☰) va obuna ogohlantirishidagi havolada bor.
 */
const NAV: { to: string; label: string; short: string; icon: IconName; end?: boolean; tab?: false }[] = [
  { to: '/kabinet', label: 'Biznes boshqaruvi', short: 'Asosiy', icon: 'grid', end: true },
  { to: '/kabinet/buyurtmalar', label: 'Buyurtmalar', short: 'Buyurtma', icon: 'orders' },
  { to: '/kabinet/kassa', label: 'Kassa', short: 'Kassa', icon: 'money' },
  { to: '/kabinet/xodimlar', label: 'Xodimlar', short: 'Xodimlar', icon: 'people' },
  { to: '/kabinet/maosh', label: 'Maosh', short: 'Maosh', icon: 'wallet' },
  { to: '/kabinet/hisobotlar', label: 'Hisobotlar', short: 'Hisobot', icon: 'doc' },
  { to: '/kabinet/obuna', label: 'Obuna va to\'lov', short: 'Obuna', icon: 'card', tab: false },
  { to: '/kabinet/xabarlar', label: 'Xabarlar', short: 'Xabarlar', icon: 'bell', tab: false },
];

function ThemeButton() {
  const { theme, toggle } = useTheme();
  return (
    <IconButton icon={theme === 'dark' ? 'sun' : 'moon'} label={theme === 'dark' ? 'Kunduzgi rejim' : 'Tungi rejim'} onClick={toggle} />
  );
}

/**
 * Bazaga ulanish holati: yashil — raqamlar jonli yangilanmoqda; sariq —
 * internet uzilgan (ekrandagi raqamlar oxirgi ma'lum holat).
 */
function LiveStatus({ compact = false }: { compact?: boolean }) {
  const online = useOnline();
  const state = online === null ? 'wait' : online ? 'on' : 'off';
  const text = state === 'on' ? 'Jonli' : state === 'off' ? 'Aloqa yo\'q' : 'Ulanmoqda…';
  const title =
    state === 'on'
      ? 'Raqamlar ilovadagi o\'zgarishlar bilan birga, darhol yangilanadi'
      : state === 'off'
        ? 'Internet uzilgan — ekrandagi raqamlar oxirgi ma\'lum holat. Aloqa tiklansa o\'zi yangilanadi.'
        : 'Bazaga ulanmoqda';
  return (
    <span className={cx('cab-live', `is-${state}`, compact && 'is-compact')} title={title} role="status" aria-live="polite">
      <i aria-hidden="true" />
      <span className={compact ? 'ui-sr-only' : undefined}>{text}</span>
    </span>
  );
}

/** Pul yozuvi serverga yetmaguncha sahifani yopishda ogohlantiradi. */
function UnsavedGuard() {
  useUnsavedGuard();
  return null;
}

/** Biznes egasi kabinetining karkasi. */
export function CabinetLayout() {
  const { profile, user, signOutNow } = useOwnerAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => setMenuOpen(false), [pathname]);

  // Yangi sahifa doim yuqoridan boshlansin (ro'yxatdan xodim sahifasiga
  // o'tganda pastda qolib ketmasin). Faqat YO'L o'zgarganda: oy, davr yoki
  // filtr (URL parametrlari) almashsa skroll joyida qoladi.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  if (!profile) return null;
  const status = profile.status;
  const warn = status.blocked || status.state === 'expiring' || status.state === 'grace' || status.state === 'lifetime_fee_due';

  const brand = (
    <Link to="/kabinet" className="ui-shell__brand" aria-label="Kabinet — bosh sahifa">
      <Wordmark size={28} />
      <span className="ui-shell__brand-tag">Kabinet</span>
    </Link>
  );

  const business = (
    <div className="cab-biz">
      <span className="cab-biz__avatar" aria-hidden="true">
        <Icon name="building" size={18} />
      </span>
      <span className="cab-biz__text">
        <span className="cab-biz__name" title={profile.name}>{profile.name || 'Biznes'}</span>
        <span className="cab-biz__plan">{profile.planName || 'Obuna'}</span>
      </span>
      <LiveStatus compact />
    </div>
  );

  const nav = (
    <nav aria-label="Kabinet menyusi" className="ui-nav">
      <div className="ui-nav__group">
        {NAV.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cx('ui-nav__link', isActive && 'is-active')}>
            <Icon name={item.icon} size={19} />
            {item.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );

  const account = (
    <div className="ui-shell__foot">
      <div className="ui-shell__user" title={profile.name}>
        <Icon name="lock" size={16} />
        <span className="ui-shell__user-text">
          <span>{profile.login ? `Login: ${profile.login}` : 'Biznes egasi'}</span>
          <span className="ui-shell__role">Ilovadagi login va parol</span>
        </span>
      </div>
      <Cluster justify="between">
        <ThemeButton />
        <Button
          variant="plain"
          size="sm"
          icon="logout"
          onClick={async () => {
            await signOutNow();
            navigate('/kabinet/kirish');
          }}
        >
          Chiqish
        </Button>
      </Cluster>
    </div>
  );

  return (
    <CabinetDataRoot tenantId={profile.tenantId} ownerUid={user?.uid ?? ''}>
      <UnsavedGuard />
      <div className="ui-shell cab-shell">
        <a className="skip-link" href="#cabinet-main">
          Asosiy qismga o'tish
        </a>
        <aside className="ui-shell__sidebar">
          {brand}
          {business}
          {nav}
          {account}
        </aside>

        <div className="ui-shell__main">
          <header className="ui-shell__topbar">
            <IconButton icon="menu" label="Menyuni ochish" noTooltip aria-expanded={menuOpen} onClick={() => setMenuOpen(true)} />
            <Link to="/kabinet" aria-label="Kabinet — bosh sahifa">
              <Wordmark size={26} />
            </Link>
            <div className="ui-shell__topbar-end">
              <LiveStatus />
              <ThemeButton />
            </div>
          </header>

          <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} title="Kabinet menyusi" footer={account}>
            {brand}
            {business}
            {nav}
          </Drawer>

          <main id="cabinet-main" className="ui-shell__content" tabIndex={-1}>
            {/* Obuna muammosi — har sahifada ko'rinsin (to'lov sahifasidan tashqari). */}
            {warn && pathname !== '/kabinet/obuna' && (
              <div className="cab-banner">
                <Alert
                  tone={status.blocked ? 'danger' : 'warning'}
                  title={status.blocked ? 'Ilova bloklangan' : 'Obuna muddati tugayapti'}
                  action={
                    <ButtonLink to="/kabinet/obuna" size="sm" variant={status.blocked ? 'danger' : 'outline'}>
                      To'lash
                    </ButtonLink>
                  }
                >
                  {status.message}
                </Alert>
              </div>
            )}
            <Outlet />
          </main>

          {/* Telefonda — bosh barmoq yetadigan pastki menyu. */}
          <nav className="cab-tabbar" aria-label="Kabinet bo'limlari">
            {NAV.filter((item) => item.tab !== false).map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cx('cab-tabbar__link', isActive && 'is-active')}>
                <Icon name={item.icon} size={21} />
                <span>{item.short}</span>
              </NavLink>
            ))}
          </nav>
        </div>
      </div>
    </CabinetDataRoot>
  );
}
