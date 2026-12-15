import type { IconName } from '@/components/Icon';

/**
 * Yordam markazi ma'lumot turlari.
 *
 * Kontent kodda (TypeScript) saqlanadi — server, baza va Firebase
 * o'qishlari yo'q: sahifa bir marta yuklanadi va qidiruv brauzerning
 * o'zida ishlaydi.
 *
 * Matnlardagi qisqa belgilash (`inline.tsx`):
 *   **qalin**            — tugma va bo'lim nomlari
 *   [matn](maqola:slug)  — boshqa maqolaga havola
 *   [matn](/yo'l)        — sayt sahifasiga havola
 *   [matn](https://…)    — tashqi havola
 */

export type Role = 'owner' | 'staff' | 'iphone';

export type CategoryId =
  | 'boshlash'
  | 'buyurtmalar'
  | 'xodimlar'
  | 'moliya'
  | 'hisobotlar'
  | 'obuna'
  | 'ilova';

export interface Category {
  id: CategoryId;
  title: string;
  /** Bo'lim kartasidagi va sahifasidagi qisqa tavsif. */
  description: string;
  icon: IconName;
}

export type Block =
  | { type: 'p'; text: string }
  /** Bo'lim sarlavhasi — "Ushbu maqolada" ro'yxatiga tushadi. */
  | { type: 'h'; text: string }
  | { type: 'steps'; items: string[] }
  | { type: 'list'; items: string[] }
  /** Ilovadagi yo'l: «Boshqaruv paneli» → «Xodimlar». */
  | { type: 'path'; items: string[] }
  | { type: 'note'; tone: 'tip' | 'info' | 'warning'; text: string }
  | { type: 'table'; head: [string, string]; rows: [string, string][] };

export interface Article {
  slug: string;
  category: CategoryId;
  title: string;
  /** 1–2 gap: kartada, qidiruvda va qidiruv tizimlari tavsifida. */
  summary: string;
  roles: Role[];
  /** Matnda bo'lmagan, lekin odamlar yozadigan so'zlar (sinonimlar). */
  keywords: string[];
  body: Block[];
  related: string[];
  /** Bosh sahifadagi "Ko'p o'qiladigan" tartibi (1 — birinchi). */
  popular?: number;
}

export interface Faq {
  q: string;
  a: string;
  keywords?: string[];
}
