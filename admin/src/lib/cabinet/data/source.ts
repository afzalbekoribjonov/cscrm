/**
 * Kabinet ma'lumot manbai — Firebase yoki namunaviy (ko'rib chiqish va
 * sinov uchun). Sahifalar faqat shu interfeysni biladi.
 *
 * Nega brauzerdan to'g'ridan-to'g'ri: ega ilovada ham aynan shu
 * ma'lumotni o'qiydi va bazaning QOIDALARI ikkala joyda bir xil amal
 * qiladi. Raqamlar jonli yangilanadi (dastavchik pul topshirsa, kassa
 * darhol o'zgaradi), server esa oraliq bo'g'in bo'lib qolmaydi.
 */

/** Biznes ildiziga (`tenants/{id}`) nisbatan so'rov. */
export interface QuerySpec {
  path: string;
  orderByChild?: string;
  orderByKey?: boolean;
  startAt?: number | string;
  endAt?: number | string;
  equalTo?: number | string | boolean;
  limitToLast?: number;
}

/** So'rovning barqaror kaliti — bir xil so'rov bir marta tinglanadi. */
export function specKey(s: QuerySpec): string {
  return [
    s.path,
    s.orderByKey ? 'k' : s.orderByChild ? `c:${s.orderByChild}` : '',
    s.startAt ?? '',
    s.endAt ?? '',
    s.equalTo ?? '',
    s.limitToLast ?? '',
  ].join('|');
}

export interface CabinetSource {
  /** Tinglaydi — birinchi qiymat va keyingi o'zgarishlar. Qaytgani to'xtatadi. */
  listen(spec: QuerySpec, onValue: (value: unknown) => void, onError: (error: unknown) => void): () => void;
  /** Ulanish holati (internet uzilsa — ogohlantirish). */
  onConnection(cb: (online: boolean) => void): () => void;
  /**
   * Biznes ildiziga nisbatan BITTA atomar yozuv (`update`): hamma yo'l
   * birga yoziladi yoki hech biri. Qiymatlarda server qiymatlari
   * (`{'.sv': 'timestamp'}`, `{'.sv': {increment: n}}`) bo'lishi mumkin.
   * Server tasdiqlaganda bajariladi; qoidalar rad etsa — xato.
   */
  update(updates: Record<string, unknown>): Promise<void>;
  /** Yangi push kalit (tarmoqsiz, vaqt bo'yicha tartiblanadi). */
  newKey(path: string): string;
}

/** Yozuv xatosi — egaga tushunarli matn. */
export function describeWriteError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error ?? '');
  if (/permission|denied|PERMISSION_DENIED/i.test(text)) {
    return 'Baza bu yozuvni qabul qilmadi. Obuna faolligini tekshiring yoki sahifani yangilab qayta urining.';
  }
  return 'Saqlab bo\'lmadi. Internetni tekshirib, qayta urinib ko\'ring.';
}

/** Bazadan kelgan xatoni egaga tushunarli matnga aylantiradi. */
export function describeError(error: unknown): { message: string; permission: boolean } {
  const text = error instanceof Error ? error.message : String(error ?? '');
  const permission = /permission|denied|PERMISSION_DENIED/i.test(text);
  return {
    permission,
    message: permission
      ? 'Bu ma\'lumotni o\'qishga ruxsat yo\'q. Sahifani yangilang; takrorlansa, ilovadan chiqib qayta kiring.'
      : 'Ma\'lumotni yuklab bo\'lmadi. Internetni tekshirib, qayta urinib ko\'ring.',
  };
}
