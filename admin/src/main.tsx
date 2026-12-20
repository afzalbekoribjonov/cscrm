import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import { App, preloadRoute } from './App';
import { HeadContext } from './lib/seo';
import './styles/global.css';
import './styles/marketing.css';
import './styles/product.css';

const root = document.getElementById('root');
if (!root) throw new Error('#root topilmadi — index.html buzilgan.');

/*
 * Yangi joylashdan keyin eski sahifada qolgan odam boshqa bo'limga o'tsa,
 * eski bo'lak fayllari serverda endi yo'q. Bo'sh ekran o'rniga sahifa bir
 * marta yangilanadi va yangi versiya ochiladi. Cheksiz yangilanishdan
 * himoya: 30 soniya ichida ikkinchi marta qilinmaydi.
 */
window.addEventListener('vite:preloadError', () => {
  const KEY = 'cscrm.chunk-reload';
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 30_000) return;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // sessionStorage yopiq — baribir bir marta urinib ko'ramiz.
  }
  window.location.reload();
});

/*
 * Daraxt serverdagi (src/entry-server.tsx) bilan AYNAN bir xil tuzilishda:
 * jonlantirishda React elementlarni joyma-joy solishtiradi.
 */
const app = (
  <StrictMode>
    <HeadContext.Provider value={null}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </HeadContext.Provider>
  </StrictMode>
);

if (root.hasAttribute('data-ssr')) {
  // Sahifa tayyor HTML bo'lib keldi (prerender): u allaqachon ko'rinib
  // turibdi. Bo'lagi yuklangach React uni "jonlantiradi" — qayta chizmaydi.
  // Bo'lak yuklanmasa ham jonlantiramiz: `Suspense` uni qayta so'raydi.
  void preloadRoute(window.location.pathname)
    .catch(() => undefined)
    .then(() => hydrateRoot(root, app));
} else {
  // Panel, kabinet va 404 — oddiy SPA qobig'i.
  createRoot(root).render(app);
}
