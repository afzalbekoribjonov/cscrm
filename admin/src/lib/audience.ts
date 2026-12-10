/**
 * Xabar va qo'llanma videolari KIMGA ko'rinadi — panel tomoni.
 *
 * Server bilan bir xil guruhlar (`backend/src/services/audience.ts`):
 * boshqaruvchilar (biznes egasi) va ilovadagi ish bo'limlari. Kim qaysi
 * guruhda ekanini server bazadan aniqlaydi.
 */

export const AUDIENCE_GROUPS = [
  { id: 'managers', label: 'Boshqaruvchilar', hint: 'Biznes egalari' },
  { id: 'yangi', label: 'Qabul', hint: 'Buyurtma qabul qiluvchilar' },
  { id: 'yuvish', label: 'Yuvish', hint: 'Yuvuvchilar' },
  { id: 'qadoqlash', label: 'Qadoqlash', hint: 'Qadoqlovchilar' },
  { id: 'yetgazma', label: 'Yetgazma', hint: 'Dastavchiklar' },
  { id: 'ombor', label: 'Ombor', hint: 'Omborxona' },
] as const;

export type AudienceGroup = (typeof AUDIENCE_GROUPS)[number]['id'];

/** `'all'` — hammaga; aks holda tanlangan guruhlar. */
export type Audience = 'all' | AudienceGroup[];

const ORDER = AUDIENCE_GROUPS.map((g) => g.id) as AudienceGroup[];

export function audienceLabel(audience: Audience): string {
  if (audience === 'all') return 'Hammaga';
  if (audience.length === 0) return 'Hech kimga';
  return audience
    .map((id) => AUDIENCE_GROUPS.find((g) => g.id === id)?.label ?? id)
    .join(', ');
}

/**
 * Bitta guruhni yoqadi/o'chiradi. "Hammaga" holatidan guruh tanlansa —
 * faqat shu guruh qoladi; hamma guruh tanlansa — yana "Hammaga".
 */
export function toggleGroup(audience: Audience, group: AudienceGroup, on: boolean): Audience {
  const current = new Set<AudienceGroup>(audience === 'all' ? [] : audience);
  if (on) current.add(group);
  else current.delete(group);
  const next = ORDER.filter((g) => current.has(g));
  return next.length === ORDER.length ? 'all' : next;
}

/** Tanlov to'g'rimi: "hammaga" yoki kamida bitta guruh. */
export function isAudienceValid(audience: Audience): boolean {
  return audience === 'all' || audience.length > 0;
}

/** Video davomiyligi: 95 → "1:35", 3725 → "1:02:05". */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '';
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Fayl hajmi: 61 000 000 → "58,2 MB". */
export function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

/** Havola faqat `https://` bo'lishi kerak (server ham tekshiradi). */
export function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value.trim()).protocol === 'https:';
  } catch {
    return false;
  }
}
