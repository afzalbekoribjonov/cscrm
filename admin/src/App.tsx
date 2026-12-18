import { lazy, Suspense, type ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';

import { RouteLoading } from './components/RouteLoading';
import { SiteLayout } from './components/SiteLayout';
import { lazyPage, type LazyPage } from './lib/lazy-page';
import { NotFoundPage } from './pages/NotFoundPage';
import { LandingPage } from './pages/marketing/LandingPage';
import { SOLUTIONS, SolutionPage } from './pages/marketing/SolutionPage';

/*
 * Bo'laklar (code splitting).
 *
 * Bosh sahifa va soha sahifalari — asosiy bo'lakda: reklamadan kelgan
 * tashrifchi aynan ularni ochadi va ular darhol chiqishi kerak.
 * Qolgan sahifalar birinchi o'tishda yuklanadi.
 *
 * Panel (`/kirish`, `/admin/*`) — Firebase Auth SDK bilan birga butunlay
 * alohida: saytga kirgan mijoz uni umuman yuklab olmaydi.
 */
const named = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));

/*
 * Marketing sahifalari tayyor HTML bo'lib keladi (prerender) — ularning
 * bo'lagi jonlantirishdan OLDIN yuklanadi (`preloadRoute`). Uchinchi
 * qiymat — manba fayl: prerender shu bo'yicha sahifaga kerakli CSS'ni
 * `<head>` ga qo'yadi (fayl ko'chirilsa, yig'ish xato bilan to'xtaydi).
 */
const FeaturesPage = lazyPage(() => import('./pages/marketing/FeaturesPage'), 'FeaturesPage', 'src/pages/marketing/FeaturesPage.tsx');
const PricingPage = lazyPage(() => import('./pages/marketing/PricingPage'), 'PricingPage', 'src/pages/marketing/PricingPage.tsx');
const DownloadPage = lazyPage(() => import('./pages/marketing/DownloadPage'), 'DownloadPage', 'src/pages/marketing/DownloadPage.tsx');
const loadHelp = () => import('./pages/marketing/help/HelpArea');
const HELP_SOURCE = 'src/pages/marketing/help/HelpArea.ts';
const HelpLayout = lazyPage(loadHelp, 'HelpLayout', HELP_SOURCE);
const HelpHome = lazyPage(loadHelp, 'HelpHome', HELP_SOURCE);
const HelpCategory = lazyPage(loadHelp, 'HelpCategory', HELP_SOURCE);
const HelpArticle = lazyPage(loadHelp, 'HelpArticle', HELP_SOURCE);
const ContactPage = lazyPage(() => import('./pages/marketing/ContactPage'), 'ContactPage', 'src/pages/marketing/ContactPage.tsx');
const PrivacyPage = lazyPage(() => import('./pages/marketing/PrivacyPage'), 'PrivacyPage', 'src/pages/marketing/PrivacyPage.tsx');
const OfferPage = lazyPage(() => import('./pages/marketing/OfferPage'), 'OfferPage', 'src/pages/marketing/OfferPage.tsx');
const loadVideos = () => import('./pages/marketing/videos/VideoPages');
const VIDEOS_SOURCE = 'src/pages/marketing/videos/VideoPages.tsx';
const VideoLessonsPage = lazyPage(loadVideos, 'VideoLessonsPage', VIDEOS_SOURCE);
const VideoLessonPage = lazyPage(loadVideos, 'VideoLessonPage', VIDEOS_SOURCE);

/**
 * Yo'lning birinchi bo'lagi → shu sahifa chizilishi uchun kerak bo'laklar.
 * Bosh sahifa va soha sahifalari asosiy bo'lakda — ular bu yerda yo'q.
 * (`src/ssr/pages.test.ts` har bir sahifa shu ro'yxatda borligini tekshiradi.)
 */
const SECTION_PAGES = new Map<string, LazyPage[]>([
  ['imkoniyatlar', [FeaturesPage]],
  ['narxlar', [PricingPage]],
  ['yuklab-olish', [DownloadPage]],
  ['yordam', [HelpLayout, HelpHome, HelpCategory, HelpArticle]],
  ['video-darslar', [VideoLessonsPage, VideoLessonPage]],
  ['aloqa', [ContactPage]],
  ['maxfiylik', [PrivacyPage]],
  ['oferta', [OfferPage]],
]);

/** Shu manzildagi sahifaga kerak bo'laklar. */
export function pagesFor(pathname: string): LazyPage[] {
  const section = pathname.split('/')[1]?.toLowerCase() ?? '';
  return SECTION_PAGES.get(section) ?? [];
}

/** Sahifa bo'laklarini yuklaydi — jonlantirish va prerender'dan oldin. */
export function preloadRoute(pathname: string): Promise<void> {
  return Promise.all(pagesFor(pathname).map((p) => p.preload())).then(() => undefined);
}

const AdminArea = lazy(() => import('./pages/admin/AdminArea'));
const AdminRoutes = lazy(() => import('./pages/admin/AdminRoutes'));
const AdminLoginPage = named(() => import('./pages/admin/AdminLoginPage'), 'AdminLoginPage');
const CabinetArea = lazy(() => import('./pages/cabinet/CabinetArea'));

function Page({ children }: { children: ReactNode }) {
  return <Suspense fallback={<RouteLoading />}>{children}</Suspense>;
}

/**
 * Yo'nalishlar uch guruhga bo'linadi:
 *  * marketing sahifalari — `SiteLayout` (header + footer) ichida
 *  * kirish — o'z karkasi bilan
 *  * `/admin/*` — faqat panel xodimlari uchun
 */
export function App() {
  return (
    <Routes>
      <Route element={<SiteLayout />}>
        <Route index element={<LandingPage />} />
        <Route path="imkoniyatlar" element={<Page><FeaturesPage /></Page>} />
        <Route path="narxlar" element={<Page><PricingPage /></Page>} />
        <Route path="yuklab-olish" element={<Page><DownloadPage /></Page>} />
        {/* Yordam markazi: bosh sahifa (va qidiruv), bo'lim, maqola.
            Karkas (yordamchi oynasi bilan) sahifalar orasida saqlanadi. */}
        <Route path="yordam" element={<Page><HelpLayout /></Page>}>
          <Route index element={<HelpHome />} />
          <Route path=":category" element={<HelpCategory />} />
          <Route path=":category/:slug" element={<HelpArticle />} />
        </Route>
        <Route path="video-darslar" element={<Page><VideoLessonsPage /></Page>} />
        <Route path="video-darslar/:id" element={<Page><VideoLessonPage /></Page>} />
        <Route path="aloqa" element={<Page><ContactPage /></Page>} />

        {/* Soha sahifalari bitta shablondan chiqadi — yangisini
            qo'shish uchun faqat SOLUTIONS ro'yxatiga yozish kifoya. */}
        {SOLUTIONS.map((s) => (
          <Route key={s.slug} path={s.slug} element={<SolutionPage content={s} />} />
        ))}

        <Route path="maxfiylik" element={<Page><PrivacyPage /></Page>} />
        <Route path="oferta" element={<Page><OfferPage /></Page>} />

        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Biznes egasining kabineti — o'z bo'lagi va o'z kirishi bilan. */}
      <Route path="/kabinet/*" element={<Page><CabinetArea /></Page>} />

      {/* Kirish va panel — bitta `AuthProvider` ostida (AdminArea). */}
      <Route element={<Page><AdminArea /></Page>}>
        <Route path="/kirish" element={<AdminLoginPage />} />
        <Route path="/admin/*" element={<AdminRoutes />} />
      </Route>
    </Routes>
  );
}
