import type { ComponentType, ReactElement } from 'react';

/**
 * Alohida bo'lakda (chunk) turadigan sahifa — `React.lazy` ning oldindan
 * yuklab qo'yiladigan varianti.
 *
 * NEGA `React.lazy` YETMAYDI. Marketing sahifalari tayyor HTML bo'lib
 * keladi (prerender) va brauzer uni React bilan jonlantiradi (hydrate).
 * `React.lazy` esa birinchi chizishda, bo'lak allaqachon yuklangan
 * bo'lsa ham, bir lahzaga "kutib" turadi. Shu lahzada sahifa yuqorisidagi
 * holat o'zgarsa (rejim, menyu), React tayyor HTML'ni tashlab "Yuklanmoqda"
 * ko'rsatadi — sahifa miltillaydi.
 *
 * Bu yerda `preload()` dan keyin komponent SINXRON chiziladi: jonlantirish
 * ham, serverdagi chizish ham hech narsani kutmaydi. Oldindan yuklanmagan
 * bo'lsa — `React.lazy` kabi `Suspense` ga "kutish"ni bildiradi.
 */
export interface LazyPage {
  (): ReactElement;
  displayName?: string;
  /** Bo'lakni yuklaydi; keyingi chizishlar kutmaydi. Takroriy chaqiruv arzon. */
  preload(): Promise<void>;
  /**
   * Manba fayl — Vite manifestidagi kalit (`src/pages/...`). Prerender shu
   * bo'yicha sahifaga kerakli CSS va JS fayllarni `<head>` ga qo'yadi.
   */
  readonly source: string;
}

export function lazyPage<K extends string>(
  load: () => Promise<Record<K, ComponentType> | undefined>,
  name: K,
  source: string,
): LazyPage {
  let Component: ComponentType | undefined;
  let pending: Promise<void> | undefined;
  let failure: { error: unknown } | undefined;

  const preload = (): Promise<void> =>
    (pending ??= load()
      .then((mod) => {
        const loaded = mod?.[name];
        if (!loaded) throw new Error(`${source}: "${name}" eksporti topilmadi.`);
        Component = loaded;
      })
      .catch((error: unknown) => {
        // Keyingi urinishda (masalan, boshqa sahifaga o'tib qaytganda)
        // bo'lak qaytadan so'raladi — tarmoq vaqtincha uzilgan bo'lishi mumkin.
        failure = { error };
        pending = undefined;
        throw error;
      }));

  const Page = (() => {
    if (Component) return <Component />;
    if (failure) {
      const { error } = failure;
      failure = undefined;
      throw error;
    }
    // `Suspense` va'dani kutadi va u bajarilgach qayta chizadi.
    throw preload();
  }) as LazyPage;

  Page.displayName = name;
  Page.preload = preload;
  (Page as { source: string }).source = source;
  return Page;
}
