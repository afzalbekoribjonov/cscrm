import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';

import { App, pagesFor } from './App';
import { HeadContext, type HeadData } from './lib/seo';

/**
 * SERVERDA CHIZISH — faqat yig'ish paytida (`scripts/prerender.mjs`).
 *
 * Saytning ochiq sahifalari oldindan HTML qilib qo'yiladi: qidiruv tizimi
 * va Telegram havola kartochkasi mazmunni JavaScript'siz ko'radi, sekin
 * internetda esa sahifa skript yuklanishini kutmasdan chiqadi. Brauzer
 * keyin shu HTML'ni jonlantiradi (`main.tsx` → `hydrateRoot`).
 *
 * Daraxt `main.tsx` dagi bilan AYNAN bir xil tuzilishda bo'lishi shart.
 */

export { assetsFor, buildDocument } from './ssr/document';
export { prerenderFile, SITE_ORIGIN, SITE_PAGES, sitemapXml } from './ssr/pages';

export interface Rendered {
  html: string;
  head: HeadData;
  /** Sahifa ishlatgan bo'laklarning manba fayllari (CSS/JS teglari uchun). */
  sources: string[];
}

export async function render(pathname: string): Promise<Rendered> {
  // Bo'laklar oldindan yuklanadi: aks holda chizish "Yuklanmoqda" holatida
  // qolardi va HTML'da mazmun bo'lmasdi.
  const pages = pagesFor(pathname);
  await Promise.all(pages.map((p) => p.preload()));

  const head: HeadData = {};
  const html = renderToString(
    <StrictMode>
      <HeadContext.Provider value={head}>
        <StaticRouter location={pathname}>
          <App />
        </StaticRouter>
      </HeadContext.Provider>
    </StrictMode>,
  );

  return { html, head, sources: [...new Set(pages.map((p) => p.source))] };
}
