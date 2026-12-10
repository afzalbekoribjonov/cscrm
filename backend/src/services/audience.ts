/**
 * Xabar va qo'llanma videolari KIMGA ko'rinadi.
 *
 * Auditoriya — guruhlar to'plami: boshqaruvchilar (biznes egasi) va
 * ilovadagi ish bo'limlari (`WorkSection.key`). Yoki "hammaga".
 *
 * Kim qaysi guruhga kirishini SERVER aniqlaydi — ilova aytganiga
 * ishonilmaydi: ega tokenidagi `role`, xodim esa bazadagi
 * `employees/{e}/sections` bo'yicha. Aks holda xodim faqat
 * boshqaruvchilarga mo'ljallangan xabarni so'rab ola olardi.
 *
 * Bazada: `'all'` yoki `{ yuvish: true, managers: true }`. Eski
 * yozuvlarda maydon yo'q — ular hammaga yuborilgan, `'all'` deb o'qiladi.
 */

export const AUDIENCE_GROUPS = [
  'managers',
  'yangi',
  'yuvish',
  'qadoqlash',
  'yetgazma',
  'ombor',
] as const;

export type AudienceGroup = (typeof AUDIENCE_GROUPS)[number];

/** `'all'` — hammaga; aks holda kamida bitta guruh. */
export type Audience = 'all' | AudienceGroup[];

/** Panel, bot javoblari va jurnal uchun nomlar. */
export const AUDIENCE_LABELS: Record<AudienceGroup, string> = {
  managers: 'Boshqaruvchilar',
  yangi: 'Qabul',
  yuvish: 'Yuvish',
  qadoqlash: 'Qadoqlash',
  yetgazma: 'Yetgazma',
  ombor: 'Ombor',
};

export function isAudienceGroup(value: unknown): value is AudienceGroup {
  return (
    typeof value === 'string' &&
    (AUDIENCE_GROUPS as readonly string[]).includes(value)
  );
}

/** Guruhlarni doimiy tartibda, takrorsiz qaytaradi. */
function ordered(groups: Iterable<string>): AudienceGroup[] {
  const set = new Set(groups);
  return AUDIENCE_GROUPS.filter((g) => set.has(g));
}

/**
 * API'dan kelgan qiymat: `'all'` yoki guruhlar ro'yxati.
 *
 * Bo'sh ro'yxat yoki noma'lum guruh — `null` (xato): "hech kimga"
 * yuborilgan xabar ma'nosiz, noma'lum guruh esa yozuv xatosi.
 */
export function parseAudience(input: unknown): Audience | null {
  if (input === undefined || input === 'all') return 'all';
  if (!Array.isArray(input) || input.length === 0) return null;
  if (!input.every(isAudienceGroup)) return null;
  const groups = ordered(input);
  return groups.length === AUDIENCE_GROUPS.length ? 'all' : groups;
}

/** Bazadagi qiymatni o'qiydi. Tushunarsiz yoki yo'q bo'lsa — `'all'`. */
export function audienceFromDb(raw: unknown): Audience {
  if (raw === undefined || raw === null || raw === 'all') return 'all';
  if (typeof raw !== 'object') return 'all';
  const groups = ordered(
    Object.entries(raw as Record<string, unknown>)
      .filter(([, v]) => v === true)
      .map(([k]) => k),
  );
  return groups.length === 0 ? 'all' : groups;
}

export function audienceToDb(audience: Audience): 'all' | Record<string, true> {
  if (audience === 'all') return 'all';
  return Object.fromEntries(audience.map((g) => [g, true]));
}

/**
 * Foydalanuvchi qaysi guruhlarga kiradi.
 *
 * Ega — boshqaruvchi. Xodim — o'ziga berilgan bo'limlar. Ilovada ega
 * hamma bo'limga kira oladi, lekin bu yerda u faqat "Boshqaruvchilar":
 * "Yuvish"ga yuborilgan qo'llanma yuvuvchilar uchun. Egaga ham kerak
 * bo'lsa, panelda "Boshqaruvchilar" ham belgilanadi.
 */
export function viewerGroups(
  role: 'owner' | 'staff',
  sections?: Record<string, unknown> | null,
): AudienceGroup[] {
  if (role === 'owner') return ['managers'];
  if (!sections || typeof sections !== 'object') return [];
  return ordered(
    Object.entries(sections)
      .filter(([k, v]) => v === true && k !== 'managers')
      .map(([k]) => k),
  );
}

export function audienceMatches(
  audience: Audience,
  groups: readonly string[],
): boolean {
  if (audience === 'all') return true;
  return audience.some((g) => groups.includes(g));
}

/** "Hammaga" yoki "Boshqaruvchilar, Yuvish". */
export function audienceLabel(audience: Audience): string {
  if (audience === 'all') return 'Hammaga';
  return audience.map((g) => AUDIENCE_LABELS[g]).join(', ');
}
