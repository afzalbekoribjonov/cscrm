/**
 * Buyurtma kartasiga havola — boshqa sahifalardan ham (bosh sahifa
 * ro'yxatlari, mijoz kartasi). Buyurtmalar sahifasining o'zini yuklamaydi.
 */
export const CARD_PARAM = 'buyurtma';

/**
 * Kartani ro'yxatdan ochganimizni bildiradi: yopilganda tarixdan
 * qaytamiz (telefonda "orqaga" bilan bir xil) — foydalanuvchi qaysi
 * ro'yxatdan kelgan bo'lsa, o'shanga qaytadi.
 */
export const FROM_LIST = { fromOrdersList: true } as const;

export function orderCardLink(id: number): { to: string; state: typeof FROM_LIST } {
  return { to: `/kabinet/buyurtmalar?${CARD_PARAM}=${id}`, state: FROM_LIST };
}
