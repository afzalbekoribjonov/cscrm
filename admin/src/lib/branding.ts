/**
 * CSCRM brend konstantalari — websayt uchun.
 * Mobil ilovadagi nusxasi: app/lib/branding/app_branding.dart
 * Ikkalasi bir xil bo'lishi kerak.
 */
export const branding = {
  name: 'CSCRM',
  fullName: 'CSCRM — Cleaning Service CRM',
  tagline: 'Xizmat biznesi uchun boshqaruv tizimi',
  shortDescription: 'Buyurtma, xodim va moliyani bitta joydan boshqaring',
  websiteUrl: 'https://cscrm.uz',
  supportPhone: '+998 94 108 09 16',
  supportTelegram: 'https://t.me/cscrm_uz',
  /** Rasmiy Telegram bot: Android ilovaning o'rnatish fayli shu yerda. */
  appBotUrl: 'https://t.me/cscrmuz_bot',
  /** Bosilganda bot ilovaning so'nggi versiyasini darhol yuboradi (`/start apk`). */
  appDownloadUrl: 'https://t.me/cscrmuz_bot?start=apk',
  /** iPhone (va istalgan brauzer) uchun veb-versiya — Android ilova bilan bir xil. */
  webAppUrl: 'https://work.cscrm.uz',
  supportEmail: 'oribjonovafzaliy@gmail.com',
  androidPackage: 'uz.cscrm.uzafo',
} as const;
