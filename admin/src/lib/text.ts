/**
 * Qidiruv uchun matnni "buklash": kirill → lotin, kichik harf, tutuq
 * belgilarining har xil shakli (ʻ ʼ ' ` ‘ ’) olib tashlanadi, diakritika
 * yo'qoladi. Shunda "Ғолиб", "G'olib", "Gʻolib" va "golib" bir xil
 * qidiriladi — foydalanuvchi qaysi klaviaturada yozganidan qat'i nazar.
 *
 * Buyurtmalar qidiruvi, yordam markazi va yordamchi (chatbot) — hammasi
 * SHU funksiyadan foydalanadi.
 */

const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', ғ: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z',
  и: 'i', й: 'y', к: 'k', қ: 'q', л: 'l', м: 'm', н: 'n', о: 'o', ў: 'o', п: 'p',
  р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ҳ: 'h', ц: 's', ч: 'ch', ш: 'sh',
  щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

const APOSTROPHES = /[ʻʼ'`‘’ʹ′]/g;

export function foldText(input: string): string {
  const lower = input.toLocaleLowerCase('uz');
  let out = '';
  for (const ch of lower) out += CYRILLIC[ch] ?? ch;
  return out
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(APOSTROPHES, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Buklangan so'zlar (bo'sh joy va tinish belgilari bo'yicha). */
export function foldWords(input: string): string[] {
  return foldText(input)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** Matnda so'rovdagi HAR BIR so'z bor (tartibi muhim emas). */
export function includesAllWords(haystack: string, query: string): boolean {
  const hay = foldText(haystack);
  const words = foldWords(query);
  return words.length > 0 && words.every((w) => hay.includes(w));
}
