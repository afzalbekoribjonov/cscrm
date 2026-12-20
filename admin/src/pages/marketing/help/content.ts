import { branding } from '@/lib/branding';
import { formatPrice, monthlyPrice, plans, TRIAL_DAYS_TOKEN, warnBeforeDays } from '@/lib/plans';

import type { Article, Category, CategoryId, Faq } from './types';

/*
 * Yordam markazi kontenti.
 *
 * QOIDA: har bir tugma, bo'lim va maydon nomi ilovadagi bilan AYNAN bir
 * xil yoziladi (app/lib/...). Ilovada nom o'zgarsa — shu yerda ham.
 * Narx, sinov muddati va eslatma kunlari qo'lda yozilmaydi: ular
 * `plans.json` dan olinadi (narx o'zgarsa, maqola o'zi yangilanadi).
 */

// Raqam panelda o'zgartiriladi — matnda belgi, chiqarishda almashtiriladi.
const trialText = `${TRIAL_DAYS_TOKEN} kunlik`;
const lifetime = plans.find((p) => p.kind === 'lifetime');
const lifetimeFee = lifetime?.lifetimeAnnualFeeUsd;
const paidPlans = plans.filter((p) => p.kind !== 'trial');
const warnText = joinUz(warnBeforeDays.map(String)) + ' kun';
const supportPhone = branding.supportPhone;

function joinUz(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} va ${items[items.length - 1]}`;
}

export const CATEGORIES: Category[] = [
  {
    id: 'boshlash',
    title: 'Boshlash',
    description: "CSCRM bilan tanishuv, ro'yxatdan o'tish, o'rnatish va birinchi sozlamalar.",
    icon: 'sparkle',
  },
  {
    id: 'buyurtmalar',
    title: 'Buyurtmalar',
    description: "Qabuldan topshirishgacha: bosqichlar, o'lchash, to'lov, qarz va qayta yuvish.",
    icon: 'orders',
  },
  {
    id: 'xodimlar',
    title: 'Xodimlar va vakolatlar',
    description: "Xodim qo'shish, bo'limlar, vakolatlar, kirish va PIN-kod.",
    icon: 'people',
  },
  {
    id: 'moliya',
    title: 'Kassa, chiqim va maosh',
    description: "Pul harakati, xodimlar qo'lidagi pul, chiqimlar, maosh va qarzdorlar.",
    icon: 'wallet',
  },
  {
    id: 'hisobotlar',
    title: 'Hisobotlar va kabinet',
    description: 'Ilovadagi hisobotlar, kompyuterdagi kabinet, Excel va PDF fayllar.',
    icon: 'chart',
  },
  {
    id: 'obuna',
    title: "Obuna va to'lov",
    description: "Tariflar, to'lov tartibi va muddat tugaganda nima bo'ladi.",
    icon: 'card',
  },
  {
    id: 'ilova',
    title: 'Ilova va xavfsizlik',
    description: 'Bildirishnomalar, qulf, yozuv, yangilanish, parol va telefon almashganda.',
    icon: 'shield',
  },
];

export const ARTICLES: Article[] = [
  /* ------------------------------------------------------------ */
  /* Boshlash                                                      */
  /* ------------------------------------------------------------ */
  {
    slug: 'cscrm-qanday-ishlaydi',
    category: 'boshlash',
    title: 'CSCRM qanday ishlaydi',
    summary:
      "Biznes egasi, xodimlar va kabinet: kim qayerdan kiradi, nimani ko'radi va ma'lumotlar qayerda saqlanadi.",
    roles: ['owner', 'staff', 'iphone'],
    keywords: ['tanishuv', 'umumiy', 'tizim', 'rollar', 'kirish turlari', 'imkoniyatlar'],
    popular: 1,
    body: [
      {
        type: 'p',
        text: "CSCRM — gilam yuvish, kimyoviy tozalash va kir yuvish kabi xizmat bizneslari uchun boshqaruv tizimi. Buyurtma qabul qilingan paytdan mijozga topshirilgunicha bo'lgan butun jarayon, kassa, xodimlar maoshi va hisobotlar bitta joyda yuritiladi.",
      },
      { type: 'h', text: 'Kim qayerdan kiradi' },
      {
        type: 'table',
        head: ['Kim', 'Qanday ishlaydi'],
        rows: [
          [
            'Biznes egasi',
            "Android ilova yoki iPhone'da work.cscrm.uz — «Boshqaruvchi» bo'limida **login va parol** bilan. Barcha bo'limlar, sozlamalar va pul ko'rinadi. Kompyuterdan — [kabinet](maqola:kabinet).",
          ],
          [
            'Xodim',
            "O'z telefonida — «Xodim» bo'limida **telefon raqami va PIN-kod** bilan. Faqat unga berilgan bo'limlar va vakolatlar ochiladi.",
          ],
          [
            'iPhone foydalanuvchisi',
            "Alohida ilova shart emas: Safari'da [work.cscrm.uz](maqola:iphone-da-ishlatish) ochiladi va bosh ekranga qo'shiladi. Ko'rinishi Android ilova bilan bir xil.",
          ],
        ],
      },
      { type: 'h', text: "Ish bo'limlari" },
      {
        type: 'p',
        text: "Har bir xodimga faqat kerakli bo'limlar beriladi — qolganlari uning menyusida ko'rinmaydi.",
      },
      {
        type: 'table',
        head: ["Bo'lim", 'Nima qilinadi'],
        rows: [
          ['Yangi', "Yangi buyurtma yaratish, bugungi buyurtmalar, mijoz qo'ng'irog'i bo'yicha qidiruv"],
          ['Yuvish', "Xizmat qo'shish, o'lchash, yuvish va qadoqlashga o'tkazish"],
          ['Qadoqlash', '«Qadoqlandi» belgilash yoki qayta yuvishga qaytarish'],
          ['Yetgazma', "Mijozdan olib kelish, sexga qabul qilish, topshirish va to'lov"],
          ['Ombor', 'Uzoq olib ketilmagan buyurtmalar va ularni topshirish'],
        ],
      },
      { type: 'h', text: "Ma'lumotlar qayerda saqlanadi" },
      {
        type: 'p',
        text: "Barcha ma'lumot telefonda emas, serverda saqlanadi va jamoadagi barcha qurilmalarda bir zumda yangilanadi. Telefon almashsa yoki yo'qolsa ham hech narsa yo'qolmaydi. Har bir biznes faqat o'z ma'lumotini ko'radi.",
      },
      {
        type: 'note',
        tone: 'info',
        text: "Internet vaqtincha uzilsa, ilova ishlashda davom etadi: kiritilgan o'zgarishlar aloqa tiklanishi bilan serverga yuboriladi.",
      },
    ],
    related: ['birinchi-sozlash', 'bolimlar-va-vakolatlar', 'kabinet'],
  },
  {
    slug: 'biznesni-royxatdan-otkazish',
    category: 'boshlash',
    title: "Biznesni ro'yxatdan o'tkazish",
    summary:
      "Bir necha daqiqada hisob ochish: biznes nomi, telefon raqam, login va parol. Sinov muddati o'zi boshlanadi.",
    roles: ['owner'],
    keywords: ["ro'yxatdan o'tish", 'hisob ochish', 'registratsiya', 'akkaunt', 'yangi biznes', 'boshlash'],
    popular: 4,
    body: [
      {
        type: 'steps',
        items: [
          "Android'da ilovani [o'rnating](maqola:android-ilovani-ornatish), iPhone'da esa Safari'da [work.cscrm.uz](maqola:iphone-da-ishlatish) ni oching.",
          "Kirish oynasining pastidagi **«Biznesni ro'yxatdan o'tkazish»** tugmasini bosing.",
          "**Biznesingiz nomini** kiriting — ilovada sizga va xodimlaringizga shu nom ko'rinadi.",
          '**Telefon raqamingizni** kiriting.',
          "**Login** o'ylab toping — lotin harflari va raqamlardan. Tizimga shu bilan kirasiz.",
          '**Parol** yarating — kamida 6 ta belgi.',
        ],
      },
      {
        type: 'p',
        text: "Har bir qadamdan keyin **«Davom etish»**, oxirida **«Tayyor»** tugmasini bosing — hisob ochiladi va ilova ishga tayyor bo'ladi.",
      },
      {
        type: 'note',
        tone: 'tip',
        text: `Ro'yxatdan o'tishingiz bilan ${trialText} bepul sinov boshlanadi — barcha imkoniyatlar ochiq. Keyin [tariflardan birini](maqola:tariflar) tanlaysiz.`,
      },
      {
        type: 'note',
        tone: 'warning',
        text: "Login va parolni xavfsiz joyda saqlang: ular ilovaga ham, kompyuterdagi [kabinetga](maqola:kabinet) ham kirish uchun kerak.",
      },
      { type: 'h', text: 'Keyingi qadam' },
      {
        type: 'p',
        text: "Hisob ochilgach, [birinchi kun sozlamalari](maqola:birinchi-sozlash) bo'yicha xizmatlar, qoidalar va xodimlarni kiriting.",
      },
    ],
    related: ['birinchi-sozlash', 'android-ilovani-ornatish', 'tariflar'],
  },
  {
    slug: 'android-ilovani-ornatish',
    category: 'boshlash',
    title: "Android ilovani o'rnatish",
    summary: "CSCRM ilovasini rasmiy Telegram botdan yuklab olib o'rnatish — Android 7.0 va undan yangi telefonlar uchun.",
    roles: ['owner', 'staff'],
    keywords: ['yuklab olish', "o'rnatish", 'apk', 'android', 'play market', 'skachat', 'ilova', 'telegram', 'bot'],
    popular: 6,
    body: [
      {
        type: 'steps',
        items: [
          "Telefoningizda [yuklab olish sahifasini](/yuklab-olish) oching va **«Telegram bot orqali yuklab olish»** tugmasini bosing — Telegram'da CSCRM'ning rasmiy boti ochiladi.",
          "Pastdagi **«Start»** (Boshlash) tugmasini bosing — bot o'rnatish faylini darhol yuboradi.",
          "Faylni bosing. Telefon noma'lum manbadan o'rnatishga ruxsat so'rasa — Telegram'ga ruxsat bering. Bu odatiy hol: ilova hozircha Play Market'da emas.",
          "**«O'rnatish»** ni bosing va o'rnatish tugagach ilovani oching.",
          "Biznes egasi [ro'yxatdan o'tadi](maqola:biznesni-royxatdan-otkazish) yoki login va parol bilan kiradi; xodim — [telefon raqami va PIN-kod bilan](maqola:xodim-qanday-kiradi).",
        ],
      },
      {
        type: 'note',
        tone: 'info',
        text: "Talab: Android 7.0 yoki undan yangi versiya, Telegram va internet aloqasi.",
      },
      { type: 'h', text: 'Keyingi versiyalar' },
      {
        type: 'p',
        text: "Yangi versiya chiqqanda ilovaning o'zi xabar beradi — faylni qayta qidirish shart emas. Batafsil: [ilovani yangilash](maqola:ilovani-yangilash).",
      },
    ],
    related: ['ilovani-yangilash', 'iphone-da-ishlatish', 'xodim-qanday-kiradi'],
  },
  {
    slug: 'iphone-da-ishlatish',
    category: 'boshlash',
    title: "iPhone'da ishlatish: work.cscrm.uz",
    summary:
      "iPhone va iPad uchun CSCRM veb-versiyasi: bosh ekranga qo'shish, kirish va bildirishnomalarni yoqish.",
    roles: ['owner', 'staff', 'iphone'],
    keywords: ['iphone', 'ayfon', 'ios', 'ipad', 'safari', 'veb versiya', 'work.cscrm.uz', 'apple', 'bosh ekran'],
    popular: 3,
    body: [
      {
        type: 'p',
        text: "iPhone uchun alohida ilova o'rnatish shart emas. CSCRM'ning veb-versiyasi Safari'da ishlaydi va imkoniyatlari Android ilova bilan bir xil: buyurtmalar, bo'limlar, kassa, maosh va hisobotlar.",
      },
      { type: 'h', text: "Bosh ekranga qo'shish" },
      {
        type: 'steps',
        items: [
          "Safari'da **work.cscrm.uz** manzilini oching.",
          "Pastdagi **«Ulashish»** tugmasini bosing — yuqoriga qaragan strelkali kvadrat (Share / «Поделиться»).",
          "Ro'yxatdan **«Bosh ekranga qo'shish»** ni tanlang (Add to Home Screen / «На экран “Домой”») va **«Qo'shish»** ni bosing.",
          "Bosh ekranda CSCRM belgisi paydo bo'ladi — bundan buyon uni oddiy ilovadek shu belgidan oching.",
        ],
      },
      { type: 'h', text: 'Kirish' },
      {
        type: 'p',
        text: "Xodim «Xodim» bo'limida telefon raqami va PIN-kod bilan, biznes egasi «Boshqaruvchi» bo'limida login va parol bilan kiradi. Kirilgan holat saqlanadi — **«Tizimdan chiqish»** bosilmaguncha har safar qayta kirish shart emas.",
      },
      { type: 'h', text: 'Bildirishnomalarni yoqish' },
      {
        type: 'steps',
        items: [
          "CSCRM'ni bosh ekrandagi belgidan oching.",
          "**«Sozlamalar»** → **«Bildirishnomalar»** bo'limiga o'ting.",
          "**«CSCRM xabarlari»** kalitini yoqing va so'rov oynasida ruxsat bering (Allow / «Разрешить»).",
        ],
      },
      {
        type: 'note',
        tone: 'info',
        text: "Bildirishnoma iOS 16.4 va undan yangi versiyalarda ishlaydi — faqat bosh ekranga qo'shilgan CSCRM'da. Safari'ning oddiy varag'ida bu imkoniyat yo'q.",
      },
      { type: 'h', text: 'Android ilovadan farqi' },
      {
        type: 'list',
        items: [
          "Yangilash shart emas — ilova har ochilganda eng so'nggi versiya yuklanadi.",
          "Barmoq izi bilan ochish yo'q; [ilova qulfi](maqola:sozlamalar-qulf-va-korinish) PIN-kod bilan ishlaydi.",
        ],
      },
    ],
    related: ['bildirishnomalar', 'xodim-qanday-kiradi', 'sozlamalar-qulf-va-korinish'],
  },
  {
    slug: 'birinchi-sozlash',
    category: 'boshlash',
    title: 'Birinchi kun: sozlash tartibi',
    summary:
      "Xizmatlar va narxlar, ishxona qoidalari, xodimlar va maosh — to'g'ri tartibda sozlash bo'yicha qisqa reja.",
    roles: ['owner'],
    keywords: ['sozlash', 'birinchi kun', 'reja', 'tartib', "xizmat qo'shish", 'narx belgilash', 'boshlash'],
    popular: 2,
    body: [
      {
        type: 'p',
        text: "Quyidagi tartibda sozlasangiz, birinchi buyurtmadanoq narx, kassa va maosh to'g'ri hisoblanadi. Barcha sozlamalar **«Boshqaruv paneli»**da — bosh sahifaning yuqori o'ng burchagidagi tugma.",
      },
      {
        type: 'steps',
        items: [
          "**Xizmatlar va narxlar.** «Yangi xizmat» tugmasi bilan har bir xizmatni qo'shing: nomi, hisoblash usuli va narxi. Batafsil: [xizmatlar, o'lchash va narx](maqola:olchash-va-narx).",
          "**Ishxonam qoidalari.** Topshirish muddati, oldindan to'lov, qarzga va bo'lib topshirish, o'lchash talablari. Batafsil: [ishxona qoidalari](maqola:ishxonam-qoidalari).",
          "**Xodimlar.** Har bir xodimga bo'lim va vakolat bering. Batafsil: [xodim qo'shish](maqola:xodim-qoshish).",
          "**Maosh sozlamasi.** Xodimlar ishbayi olsa — har xizmat uchun yuvish va qadoqlash narxi, dastavchik foizlari. Batafsil: [maosh](maqola:maosh).",
          "**Birinchi buyurtma.** «Yangi» bo'limida buyurtma yarating va uni bosqichma-bosqich o'tkazing. Batafsil: [yangi buyurtma](maqola:yangi-buyurtma).",
        ],
      },
      {
        type: 'note',
        tone: 'tip',
        text: "Birinchi haqiqiy buyurtmani jamoa bilan birga o'tkazing: har bir xodim o'z bosqichini ko'radi va keyingi buyurtmalarda savol qolmaydi.",
      },
    ],
    related: ['ishxonam-qoidalari', 'xodim-qoshish', 'maosh'],
  },

  /* ------------------------------------------------------------ */
  /* Buyurtmalar                                                   */
  /* ------------------------------------------------------------ */
  {
    slug: 'yangi-buyurtma',
    category: 'buyurtmalar',
    title: 'Yangi buyurtma yaratish',
    summary:
      "«Yangi» bo'limida buyurtma qabul qilish: mijoz, olib kelish yoki o'zi kelgan, xizmatlar, oldindan to'lov va topshirish sanasi.",
    roles: ['owner', 'staff'],
    keywords: ["buyurtma qo'shish", 'zakaz', 'buyurtma kiritish', 'qabul qilish', 'mijoz', 'yangi zakaz'],
    popular: 5,
    body: [
      {
        type: 'p',
        text: "Buyurtma **«Yangi»** bo'limida **«Yangi buyurtma»** tugmasi orqali yaratiladi. Bu bo'lim berilgan har bir xodim buyurtma qabul qila oladi.",
      },
      {
        type: 'steps',
        items: [
          "**Telefon raqamini** kiriting. Doimiy mijoz bo'lsa, ismi va manzili oxirgi buyurtmasidan o'zi to'ldiriladi.",
          "**Ism** va **manzil**ni tekshiring. Manzil majburiy yoki ixtiyoriy ekanini [ishxona qoidalari](maqola:ishxonam-qoidalari) belgilaydi.",
          "Buyurtma turini tanlang: **«Olib kelish»** — dastavchik mijozdan olib keladi; **«O'zi keldi»** — mijoz buyumni o'zi olib kelgan.",
          "**«Xizmatlar»** bo'limida xizmatlarni qo'shing. Hajmini hozir bilmasangiz, u keyin sexda o'lchanadi.",
          "Kerak bo'lsa **oldindan to'lov**, **izoh** va **topshirish sanasi**ni kiriting va buyurtmani saqlang.",
        ],
      },
      {
        type: 'note',
        tone: 'info',
        text: "**«Dastavchik biriktirish»** vakolati bo'lsa, «Kim olib keladi?» maydonida dastavchikni tanlash mumkin. Biriktirilgan buyurtma faqat o'sha dastavchikka, biriktirilmagani — barcha dastavchiklarga ko'rinadi.",
      },
      { type: 'h', text: "Keyin nima bo'ladi" },
      {
        type: 'p',
        text: "«Olib kelish» buyurtmasi «Yetgazma» bo'limiga tushadi va dastavchik uni mijozdan olib keladi. Batafsil: [buyurtma bosqichlari](maqola:buyurtma-bosqichlari).",
      },
    ],
    related: ['buyurtma-bosqichlari', 'oldindan-tolov', 'mijoz-qongiroq-qilsa'],
  },
  {
    slug: 'buyurtma-bosqichlari',
    category: 'buyurtmalar',
    title: 'Buyurtma bosqichlari va holatlar',
    summary:
      "Olib kelishdan topshirishgacha: buyurtma qaysi bo'limda turadi, xizmatlar qanday holatlardan o'tadi va qachon omborga tushadi.",
    roles: ['owner', 'staff'],
    keywords: ['holat', 'status', 'jarayon', 'bosqich', 'yuvishda', 'tayyor', 'yetgazildi', 'navbatda', 'sex', 'omborxona'],
    body: [
      { type: 'h', text: "Buyurtma yo'li" },
      {
        type: 'steps',
        items: [
          "**Olib kelish.** Dastavchik «Yetgazma» bo'limida buyurtmani oladi va mijozdan olib keladi. Sexga yetkazilgach **«Qabul qilindi»** bosiladi.",
          "**Yuvish.** Xizmatlar o'lchanadi va yuviladi, so'ng qadoqlashga o'tkaziladi.",
          "**Qadoqlash.** Har bir xizmat **«Qadoqlandi»** deb belgilanadi yoki sifatsiz bo'lsa [qayta yuvishga](maqola:qayta-yuvish) qaytariladi.",
          "**Tayyor.** Barcha xizmatlar qadoqlangach buyurtma «Yetgazma» bo'limining «Tayyor» ro'yxatiga tushadi.",
          "**Topshirildi.** Buyurtma mijozga topshiriladi va to'lov olinadi. Batafsil: [topshirish, to'lov va qarz](maqola:topshirish-tolov-va-qarz).",
        ],
      },
      { type: 'h', text: 'Xizmat holatlari' },
      {
        type: 'table',
        head: ['Holat', "Ma'nosi"],
        rows: [
          ['Navbatda', 'Sexga kelgan, yuvish hali boshlanmagan'],
          ['Yuvilmoqda', "Yuvish jarayonida — qancha vaqtdan beri yuvilayotgani ko'rinadi"],
          ['Qadoqlashda', 'Yuvilgan, qadoqlashni kutmoqda'],
          ['Tayyor', 'Qadoqlangan, topshirishga tayyor'],
          ['Qayta yuvishda', 'Sifat sababli qadoqlashdan yuvishga qaytarilgan'],
        ],
      },
      { type: 'h', text: 'Yetgazma va Omborxona' },
      {
        type: 'p',
        text: "Yetgazma bo'limida uchta ro'yxat bor: **«Olib kelish»**, **«Deyarli tayyor»** va **«Tayyor»**. Tayyor buyurtma uzoq vaqt olib ketilmasa, **Omborxona**ga o'tadi — necha kundan keyin o'tishini [ishxona qoidalari](maqola:ishxonam-qoidalari) belgilaydi.",
      },
      {
        type: 'note',
        tone: 'info',
        text: "Xodim faqat o'ziga berilgan bo'limlarni ko'radi. Masalan, faqat «Yuvish» berilgan xodim boshqa bosqichlarni ko'rmaydi.",
      },
    ],
    related: ['yangi-buyurtma', 'topshirish-tolov-va-qarz', 'qayta-yuvish'],
  },
  {
    slug: 'olchash-va-narx',
    category: 'buyurtmalar',
    title: "Xizmatlar, o'lchash va narx",
    summary:
      "Xizmat qo'shish, hisoblash usullari (m², metr, dona, kg, kichik/katta) va sexda o'lchash — narx avtomatik hisoblanadi.",
    roles: ['owner', 'staff'],
    keywords: ["o'lchash", 'metr kvadrat', 'kvadrat metr', 'xizmat narxi', 'narx hisoblash', "xizmat qo'shish", "gilam o'lchami", 'kg', 'dona', 'prays'],
    body: [
      { type: 'h', text: "Xizmat va narx qo'shish" },
      { type: 'path', items: ['Boshqaruv paneli', 'Xizmatlar va narxlar', 'Yangi xizmat'] },
      {
        type: 'p',
        text: "Har bir xizmat uchun nomi, hisoblash usuli va bir birlik narxi kiritiladi. Xizmatlarni faqat biznes egasi qo'shadi va o'zgartiradi.",
      },
      {
        type: 'table',
        head: ['Hisoblash usuli', "Qanday o'lchanadi"],
        rows: [
          ['Metr kvadrat (m²)', "Eni va bo'yi kiritiladi — yuza va narx o'zi hisoblanadi (masalan, 2 × 3 m = 6 m²)"],
          ['Metriga (m)', 'Uzunligi, metrda'],
          ['Soniga (dona)', 'Soni'],
          ['Kilogramm (kg)', "Og'irligi"],
          ['Kichik/Katta', "Ikki o'lcham, har biri o'z narxi bilan"],
        ],
      },
      { type: 'h', text: "Sexda o'lchash" },
      {
        type: 'p',
        text: "O'lchash **«Yuvish»** bo'limida, buyurtmadagi xizmat ustida bajariladi. Buning uchun xodimda **«O'lchash va narx»** vakolati bo'lishi kerak. Buyurtma narxi — barcha xizmatlar summasi: o'lcham kiritilishi yoki o'zgarishi bilan narx, unga bog'liq xodimlar ulushi bilan birga, avtomatik qayta hisoblanadi.",
      },
      {
        type: 'note',
        tone: 'tip',
        text: "Ishxona qoidalarida **«Yuvishdan oldin o'lchash»** yoki **«Qadoqlashdan oldin o'lchash»** yoqilsa, o'lchanmagan xizmat keyingi bosqichga o'tmaydi — summa hech qachon «unutilmaydi».",
      },
    ],
    related: ['ishxonam-qoidalari', 'buyurtma-bosqichlari', 'maosh'],
  },
  {
    slug: 'topshirish-tolov-va-qarz',
    category: 'buyurtmalar',
    title: "Topshirish, to'lov va qarz",
    summary:
      "Tayyor buyurtmani topshirish: to'lovni naqd yoki karta bilan olish, skidka, qarz va bo'lib topshirish.",
    roles: ['owner', 'staff'],
    keywords: ['topshirish', "to'lov olish", 'naqd', 'karta', 'skidka', 'chegirma', 'qarz', 'nasiya', "bo'lib topshirish", 'yetkazish'],
    popular: 8,
    body: [
      {
        type: 'steps',
        items: [
          "«Yetgazma» bo'limida **«Tayyor»** ro'yxatidan buyurtmani oching va **«Topshirish»** ni bosing.",
          "Oynada buyurtma narxi va **olinishi kerak** bo'lgan summa ko'rinadi. Oldindan to'lov olingan bo'lsa — faqat qolgan qismi.",
          "**Olingan summa**ni kiriting va usulini tanlang: **Naqd** yoki **Karta**.",
          "Tasdiqlang — buyurtma topshirilgan bo'ladi, pul esa topshirgan xodimning [qo'lidagi pulga](maqola:kassa) yoziladi.",
        ],
      },
      { type: 'h', text: "Mijoz to'liq to'lamasa" },
      {
        type: 'p',
        text: "Olingan summa kerakligidan kam bo'lsa, farq ikki usulda yoziladi:",
      },
      {
        type: 'list',
        items: [
          "**Qarzga** — mijoz keyinroq to'laydi, buyurtma [Qarzdorlar](maqola:qarzdorlar) ro'yxatiga tushadi. Ishxona qoidalarida **«Qarzga topshirish»** yoqilgan bo'lishi kerak.",
          "**Skidka** — farq kechiriladi, mijozdan boshqa olinmaydi. Buning uchun xodimda **«Skidka berish»** vakolati bo'lishi kerak.",
        ],
      },
      {
        type: 'note',
        tone: 'warning',
        text: "Ikkalasiga ham ruxsat bo'lmasa, ilova to'liq summani olishni talab qiladi.",
      },
      { type: 'h', text: "Bo'lib topshirish" },
      {
        type: 'p',
        text: "Ishxona qoidalarida **«Bo'lib topshirish»** yoqilgan bo'lsa, tayyor xizmatlarni qolganlarini kutmasdan berish mumkin. Shu paytda olingan pul o'sha kunning tushumiga qo'shiladi, oxirgi topshirishda esa faqat qolgan qismi so'raladi.",
      },
    ],
    related: ['oldindan-tolov', 'qarzdorlar', 'kassa'],
  },
  {
    slug: 'oldindan-tolov',
    category: 'buyurtmalar',
    title: "Oldindan to'lov",
    summary:
      "Buyurtma yaratishda yoki mijozdan olib kelishda avans olish: summa o'z kunida tushumga yoziladi, topshirishda faqat qolgani so'raladi.",
    roles: ['owner', 'staff'],
    keywords: ['avans', 'oldindan', 'predoplata', 'zaklad', "oldindan to'lov"],
    body: [
      {
        type: 'p',
        text: "Oldindan to'lov — mijoz buyurtma uchun topshirishdan oldin to'lagan pul. U ishxona qoidalarida **«Oldindan to'lov»** yoqilganda ishlaydi.",
      },
      { type: 'path', items: ['Boshqaruv paneli', 'Ishxonam qoidalari', "Oldindan to'lov"] },
      { type: 'h', text: 'Qachon olinadi' },
      {
        type: 'list',
        items: [
          "**Buyurtma yaratishda** — «Oldindan to'lov» maydoniga summa va usul (naqd yoki karta) kiritiladi.",
          "**Mijozdan olib kelishda** — dastavchik buyurtmani **«Qabul qilindi»** qilayotganda.",
        ],
      },
      { type: 'h', text: "Hisobda qanday ko'rinadi" },
      {
        type: 'list',
        items: [
          "Summa to'langan kunning tushumiga yoziladi — ilovada ham, kabinetda ham.",
          "Pul olgan xodimning qo'liga tushadi va keyin [kassaga qabul qilinadi](maqola:kassa).",
          "Topshirishda mijozdan faqat **qolgan qismi** so'raladi.",
        ],
      },
    ],
    related: ['topshirish-tolov-va-qarz', 'kassa', 'ishxonam-qoidalari'],
  },
  {
    slug: 'qayta-yuvish',
    category: 'buyurtmalar',
    title: 'Qayta yuvish',
    summary:
      "Sifatsiz yuvilgan xizmatni qadoqlashdan yuvishga qaytarish: sabab, xodimga ogohlantirish va maoshga ta'siri.",
    roles: ['owner', 'staff'],
    keywords: ['qayta yuvish', 'brak', 'sifat', 'qaytarish', 'jarima', 'ushlanma'],
    body: [
      {
        type: 'steps',
        items: [
          "«Qadoqlash» bo'limida xizmatni oching va **«Qayta yuvish»** ni bosing.",
          "Sababni yozing. Ishxona qoidalarida **«Qayta yuvish sababi»** majburiy bo'lsa, sababsiz qaytarib bo'lmaydi.",
          "Xizmat **«Qayta yuvishda»** holatiga o'tadi va yana «Yuvish» bo'limida ko'rinadi.",
        ],
      },
      {
        type: 'note',
        tone: 'info',
        text: "Buning uchun xodimda «Qadoqlash» bo'limi va **«Qayta yuvishga qaytarish»** vakolati bo'lishi kerak.",
      },
      { type: 'h', text: "Maoshga ta'siri" },
      {
        type: 'list',
        items: [
          "Xizmatni avval yuvgan xodimning shu xizmat uchun olgan **ishbayisi qaytarib olinadi** — qaytarilgan kun hisobidan.",
          "Ishxona qoidalarida **«Qayta yuvishda jarima»** yoqilgan bo'lsa, qo'shimcha jarima ham yoziladi.",
          "Xodimga ogohlantirish boradi — ilovada qo'ng'iroq belgisi oldida qizil «!» chiqadi.",
        ],
      },
    ],
    related: ['maosh', 'ishxonam-qoidalari', 'buyurtma-bosqichlari'],
  },
  {
    slug: 'buyurtmani-tahrirlash-va-ochirish',
    category: 'buyurtmalar',
    title: "Buyurtmani tahrirlash yoki o'chirish",
    summary:
      "Mijoz ma'lumotlari, topshirish sanasi va xizmatlarni o'zgartirish, izoh qoldirish va buyurtmani o'chirish — kimga ruxsat beriladi.",
    roles: ['owner', 'staff'],
    keywords: ['tahrirlash', "o'zgartirish", "o'chirish", 'xato buyurtma', 'izoh', 'komment', "sanani o'zgartirish"],
    body: [
      {
        type: 'p',
        text: "Buyurtma ustidagi amallar xodimning vakolatlariga bog'liq. Biznes egasida barcha amallar ochiq.",
      },
      {
        type: 'table',
        head: ['Amal', 'Kerakli vakolat'],
        rows: [
          ["Mijoz ismi, telefoni, manzili va topshirish sanasini o'zgartirish", "Ma'lumotlarni tahrirlash"],
          ["Xizmat turini almashtirish yoki xizmatni o'chirish", 'Xizmatlarni boshqarish'],
          ["Hajm va narxni o'zgartirish", "O'lchash va narx"],
          ['Buyurtma va xizmatlarga izoh yozish', "Izoh qoldirish (izohlarni o'qish hammaga ochiq)"],
          ["Buyurtmani butunlay o'chirish", "Buyurtmani o'chirish"],
        ],
      },
      {
        type: 'note',
        tone: 'warning',
        text: "O'chirilgan buyurtmani qaytarib bo'lmaydi, shuning uchun bu vakolatni faqat ishonchli xodimga bering. Buyurtma uchun yozilgan dispetcher va olib kelish ulushlari o'chirilganda avtomatik qaytariladi.",
      },
    ],
    related: ['bolimlar-va-vakolatlar', 'olchash-va-narx', 'yangi-buyurtma'],
  },
  {
    slug: 'mijoz-qongiroq-qilsa',
    category: 'buyurtmalar',
    title: "Mijoz qo'ng'iroq qilsa: buyurtmani topish",
    summary:
      "Buyurtmani telefon raqami yoki ism bo'yicha bir zumda topish va mas'ul xodimlarga «Mijoz qo'ng'iroq qildi» xabarini yuborish.",
    roles: ['owner', 'staff'],
    keywords: ["qo'ng'iroq", 'qidirish', 'topish', 'xabar yuborish', 'dispetcher', 'tezroq', 'mijoz qayerda'],
    body: [
      {
        type: 'steps',
        items: [
          "«Yangi» bo'limidagi qidiruvga mijoz telefon raqamining oxirgi raqamlarini yoki ismini yozing — buyurtma darhol chiqadi.",
          "Topilgan buyurtmada **«Xodimlarga xabar»** tugmasini bosing.",
          "Tayyor sabablardan birini tanlang (masalan, «Tezroq olib kelinsin» yoki «Manzil o'zgardi») yoki mijoz nima deganini yozing.",
          "Qabul qiluvchilarni tekshiring — buyurtma hozir turgan bosqichning xodimlari oldindan belgilangan — va **«Xabar yuborish»** ni bosing.",
        ],
      },
      {
        type: 'p',
        text: "Xabar xodim ilovasining tepasida qizil banner bo'lib chiqadi. Faol buyurtmalar internetsiz ham topiladi; to'liq raqam yozilsa, topshirilgan eski buyurtmalar ham chiqadi.",
      },
      {
        type: 'note',
        tone: 'info',
        text: "Bu xabar faqat ilova ichida ko'rinadi — telefon bildirishnomasi bilan kelmaydi.",
      },
    ],
    related: ['yangi-buyurtma', 'kabinetda-buyurtmalar', 'bildirishnomalar'],
  },
  {
    slug: 'ishxonam-qoidalari',
    category: 'buyurtmalar',
    title: 'Ishxonam qoidalari',
    summary:
      "Biznes tartibi bir joyda: topshirish muddati, omborxona, oldindan to'lov, qarz, o'lchash talablari, kassa chegarasi va jarimalar.",
    roles: ['owner'],
    keywords: ['qoidalar', 'sozlamalar', 'tartib', 'muddat', 'ombor', 'gps', 'qarzga', 'chegara', 'jarima'],
    body: [
      { type: 'path', items: ['Boshqaruv paneli', 'Ishxonam qoidalari'] },
      {
        type: 'p',
        text: "Qoidalarni faqat biznes egasi o'zgartiradi; o'zgarish butun jamoaga darhol qo'llanadi.",
      },
      {
        type: 'table',
        head: ['Qoida', 'Nima qiladi'],
        rows: [
          ['Topshirish muddati', "Qabul qilingandan keyin necha kunda topshirilishi — yoki har safar qo'lda belgilanadi"],
          ['Omborxona', "Uzoq olib ketilmagan tayyor buyurtmalarni Omborxonaga o'tkazadi; muddati sozlanadi"],
          ['Manzil', 'Yangi buyurtmada manzil majburiy yoki ixtiyoriy'],
          ["Oldindan to'lov", 'Yaratishda yoki olib kelishda avans olish'],
          ['Olib kelishda GPS manzil', 'GPS manzil saqlanmaguncha buyurtma qabul qilinmaydi'],
          ['Qabul qilishda topshirish sanasi', "Sexga qabul qilishda topshirish sanasi majburiy bo'ladi"],
          ['Qarzga topshirish', "To'lanmagan qismni qarz qilib yozishga ruxsat"],
          ["Bo'lib topshirish", 'Tayyor xizmatlarni qolganlarini kutmasdan berish'],
          ["Yuvishdan / qadoqlashdan oldin o'lchash", "O'lchanmagan xizmat keyingi bosqichga o'tmaydi"],
          ['Qayta yuvish sababi', 'Qaytarishda sabab yozish majburiy'],
          ["Qo'ldagi pul chegarasi", "Xodim qo'lidagi pul chegaradan oshsa — sizga ogohlantirish, xodimga eslatma"],
          ["Ishbayini xodimga ko'rsatish", "O'chirilsa, xodim «Faoliyatim»da faqat bajargan ishini ko'radi — summalarsiz"],
          ['Qayta yuvishda jarima', 'Qaytarilgan xizmatni yuvgan xodimga qo\'shimcha jarima'],
        ],
      },
    ],
    related: ['birinchi-sozlash', 'topshirish-tolov-va-qarz', 'olchash-va-narx'],
  },

  /* ------------------------------------------------------------ */
  /* Xodimlar                                                      */
  /* ------------------------------------------------------------ */
  {
    slug: 'xodim-qoshish',
    category: 'xodimlar',
    title: "Xodim qo'shish",
    summary: "Uch qadamda yangi xodim: ism, telefon va PIN-kod; bo'limlar va vakolatlar; maosh (ixtiyoriy).",
    roles: ['owner'],
    keywords: ["xodim qo'shish", "ishchi qo'shish", 'yangi xodim', 'xodim yaratish', 'sotrudnik', 'pin berish'],
    popular: 7,
    body: [
      { type: 'path', items: ['Boshqaruv paneli', 'Xodimlar', "Xodim qo'shish"] },
      {
        type: 'p',
        text: "Xodimni kompyuterdan ham qo'shish mumkin — [kabinet](maqola:kabinet)ning «Xodimlar» bo'limida. Qadamlar bir xil.",
      },
      { type: 'h', text: "1. Ma'lumotlar" },
      {
        type: 'list',
        items: [
          "**Ism** — ilovada va hisobotlarda shu ism ko'rinadi.",
          "**Telefon raqami** — xodim shu raqam bilan kiradi. Bitta biznesda bir raqam faqat bitta xodimga beriladi.",
          '**PIN-kod** — 8 tadan 12 tagacha raqam. 11111111 yoki 12345678 kabi oson kodlar qabul qilinmaydi.',
        ],
      },
      { type: 'h', text: '2. Vakolatlar' },
      {
        type: 'p',
        text: "Lavozim andozasini tanlang — Yuvuvchi, Qadoqlovchi, Dastavchik, Dispetcher, Kassir yoki Menejer — va kerak bo'lsa belgilarni o'zgartiring. Andoza faqat boshlang'ich tanlov: xodimga aynan siz belgilagan bo'limlar va vakolatlar beriladi. Batafsil: [bo'limlar va vakolatlar](maqola:bolimlar-va-vakolatlar).",
      },
      { type: 'h', text: '3. Maosh' },
      {
        type: 'p',
        text: "Maosh turini darhol belgilash yoki keyinroq qo'shish mumkin: **ishbayi**, **qat'iy oylik** yoki **aralash**. Batafsil: [maosh](maqola:maosh).",
      },
      {
        type: 'note',
        tone: 'tip',
        text: "Saqlangach xodimga telefon raqami va PIN-kodni ayting. U ilovani o'z telefoniga o'rnatib, [«Xodim» bo'limidan kiradi](maqola:xodim-qanday-kiradi).",
      },
    ],
    related: ['bolimlar-va-vakolatlar', 'xodim-qanday-kiradi', 'maosh'],
  },
  {
    slug: 'bolimlar-va-vakolatlar',
    category: 'xodimlar',
    title: "Bo'limlar va vakolatlar",
    summary:
      "Xodim nimani ko'rishi va nima qila olishi: beshta ish bo'limi, qo'shimcha vakolatlar va lavozim andozalari.",
    roles: ['owner'],
    keywords: ['vakolat', 'huquq', 'ruxsat', 'dostup', "bo'lim berish", 'rol', 'lavozim', 'andoza', 'kassir', 'dispetcher'],
    body: [
      { type: 'path', items: ['Boshqaruv paneli', 'Xodimlar', 'Xodim', "Vakolatlarni o'zgartirish"] },
      {
        type: 'p',
        text: "Belgilar faqat ekranda o'zgaradi va **«Saqlash»** bosilganda bir martada yoziladi. Saqlanmagan o'zgarish bilan chiqmoqchi bo'lsangiz, ilova so'raydi.",
      },
      { type: 'h', text: "Ish bo'limlari" },
      {
        type: 'p',
        text: "Bo'lim xodim qaysi sahifada ishlashini belgilaydi. Berilmagan bo'lim xodimning menyusida umuman ko'rinmaydi.",
      },
      {
        type: 'table',
        head: ["Bo'lim", 'Nima beradi'],
        rows: [
          ['Yangi', 'Yangi buyurtma yaratish, bugungi buyurtmalar'],
          ['Yuvish', "Xizmat qo'shish, o'lchash, yuvish, qadoqlashga o'tkazish"],
          ['Qadoqlash', 'Qadoqlandi belgilash, qayta yuvishga qaytarish'],
          ['Yetgazma', "Olib kelish, qabul qilish, topshirish va to'lov"],
          ['Ombor', 'Uzoq olib ketilmagan buyurtmalar va ularni topshirish'],
        ],
      },
      { type: 'h', text: "Qo'shimcha vakolatlar" },
      {
        type: 'table',
        head: ['Vakolat', 'Nima beradi'],
        rows: [
          ['Skidka berish', "To'lov summasini buyurtma narxidan kam kiritish"],
          ["O'lchash va narx", "Xizmat hajmini o'lchash va narxini o'zgartirish"],
          ["Hisobotlarni ko'rish", "Daromad va faollik bo'limini ochish"],
          ["Buyurtmani o'chirish", "Buyurtmani butunlay o'chirib yuborish"],
          ["Ma'lumotlarni tahrirlash", 'Mijoz ismi, telefoni, manzili va topshirish sanasi'],
          ['Qayta yuvishga qaytarish', 'Qadoqlashdagi xizmatni yuvishga qaytarish'],
          ['Mijoz telefon raqami', "Raqamni to'liq ko'rish va unga qo'ng'iroq qilish"],
          ['Izoh qoldirish', "Buyurtma va xizmatlarga izoh yozish (o'qish hammaga ochiq)"],
          ['Dastavchik biriktirish', 'Buyurtmaga dastavchik biriktirish va almashtirish'],
          ['Chiqimlar', "Chiqimlarni ko'rish, qo'shish, tahrirlash va o'chirish"],
          ["O'z pulidan chiqim", "Qo'lidagi naqd yoki kartadagi puldan chiqim yozish (benzin va h.k.)"],
          ['Qarzdorlar', "Qarzdorlar ro'yxatini ko'rish va qarzni yopish"],
          ['Kassa', "Kassani ko'rish va xodimlardan pulni kassaga qabul qilish"],
          ['Mijozlar bazasi', "Mijozlar ro'yxati: buyurtmalar soni, summasi, qarzi"],
          ['Xizmatlarni boshqarish', "Buyurtmadagi xizmat turini almashtirish va o'chirish"],
        ],
      },
      {
        type: 'note',
        tone: 'warning',
        text: "Pulga yoki qaytarib bo'lmaydigan o'zgarishga tegadigan vakolatlar ekranda **«Muhim»** belgisi bilan ajratilgan. Ularni faqat ishonchli xodimlarga bering.",
      },
    ],
    related: ['xodim-qoshish', 'buyurtmani-tahrirlash-va-ochirish', 'kassa'],
  },
  {
    slug: 'xodim-qanday-kiradi',
    category: 'xodimlar',
    title: 'Xodim ilovaga qanday kiradi',
    summary:
      "Xodim o'z telefonida telefon raqami va PIN-kod bilan kiradi; bir nechta biznesda ishlasa — keraklisini tanlaydi.",
    roles: ['staff', 'iphone'],
    keywords: ['xodim kirish', 'pin bilan kirish', 'login', 'kira olmayapman', 'qaysi biznes', 'kirish yopildi'],
    body: [
      {
        type: 'steps',
        items: [
          "Android'da CSCRM ilovasini [o'rnating](maqola:android-ilovani-ornatish), iPhone'da [work.cscrm.uz](maqola:iphone-da-ishlatish) ni oching.",
          "Kirish oynasida **«Xodim»** bo'limini tanlang.",
          "Rahbaringiz bergan **telefon raqami** va **PIN-kod**ni kiriting va **«Kirish»** ni bosing.",
          "Raqamingiz bir nechta biznesga bog'langan bo'lsa, **«Qaysi biznes?»** oynasida keraklisini tanlang.",
        ],
      },
      {
        type: 'p',
        text: "Xodimda ilova **«Faoliyatim»** sahifasida ochiladi — bugungi ishi va hisoblangan ish haqi. Pastki menyuda faqat unga berilgan bo'limlar bo'ladi.",
      },
      {
        type: 'note',
        tone: 'warning',
        text: "PIN-kod ketma-ket 5 marta xato kiritilsa, kirish 15 daqiqaga yopiladi. Rahbar yangi PIN-kod bersa, kirish darhol ochiladi.",
      },
      {
        type: 'p',
        text: "PIN-kodni unutgan bo'lsangiz — rahbaringiz [yangisini beradi](maqola:pin-kod).",
      },
    ],
    related: ['pin-kod', 'faoliyatim', 'iphone-da-ishlatish'],
  },
  {
    slug: 'pin-kod',
    category: 'xodimlar',
    title: 'PIN-kodni almashtirish',
    summary:
      'Xodim o\'z PIN-kodini Sozlamalarda almashtiradi, biznes egasi esa istalgan xodimga yangi PIN-kod beradi.',
    roles: ['owner', 'staff'],
    keywords: ['pin', 'pin kod', 'pin almashtirish', 'pin unutdim', 'eski pin', 'xodim paroli'],
    body: [
      { type: 'h', text: "Xodim o'zi" },
      { type: 'path', items: ['⋮', 'Sozlamalar', 'Xavfsizlik', 'Kirish PIN-kodi'] },
      { type: 'h', text: 'Biznes egasi' },
      { type: 'path', items: ['Boshqaruv paneli', 'Xodimlar', 'Xodim', "Ma'lumotlarni tahrirlash"] },
      {
        type: 'p',
        text: "Kompyuterdan — [kabinet](maqola:kabinet)da «Xodimlar» → xodim → PIN-kod. Kabinetda yangi PIN-kod faqat bir marta ko'rsatiladi — uni xodimga darhol yetkazing.",
      },
      { type: 'h', text: 'PIN-kod talablari' },
      {
        type: 'list',
        items: [
          '8 tadan 12 tagacha raqam.',
          '11111111, 12345678, 12121212 kabi oson kodlar qabul qilinmaydi.',
          "Ilgari qo'yilgan qisqa (4–7 raqamli) PIN-kod bilan kirish ishlayveradi, lekin xodimlar ro'yxatida **«Eski PIN»** belgisi chiqadi — uni yangilash tavsiya etiladi.",
        ],
      },
    ],
    related: ['xodim-qanday-kiradi', 'parol-yoki-pin-unutildi', 'xodimni-bloklash-va-ochirish'],
  },
  {
    slug: 'xodimni-bloklash-va-ochirish',
    category: 'xodimlar',
    title: "Xodimni bloklash yoki o'chirish",
    summary:
      "Ishdan ketgan yoki vaqtincha ishlamaydigan xodimning kirishini yopish: bloklash qaytariladi, o'chirish — yo'q.",
    roles: ['owner'],
    keywords: ['bloklash', "o'chirish", 'ishdan ketdi', 'xodimni chiqarish', 'kirishni yopish', 'faollashtirish'],
    body: [
      { type: 'path', items: ['Boshqaruv paneli', 'Xodimlar', 'Xodim'] },
      {
        type: 'table',
        head: ['Amal', 'Natija'],
        rows: [
          ['Bloklash', 'Xodim tizimdan darhol chiqariladi va qayta kira olmaydi. Keyin yana faollashtirish mumkin.'],
          ["O'chirish", "Xodim butunlay o'chiriladi va kira olmaydi. Bu amalni ortga qaytarib bo'lmaydi."],
        ],
      },
      {
        type: 'note',
        tone: 'info',
        text: "Ikkala holatda ham xodimning bajargan ishi, kassa harakatlari va hisobotlardagi ma'lumotlar saqlanib qoladi.",
      },
      {
        type: 'note',
        tone: 'tip',
        text: "Ishdan ketgan xodimni avval bloklang. Qo'lidagi pulni kassaga qabul qilib, maosh hisobini yopganingizdan keyin o'chirishingiz mumkin.",
      },
    ],
    related: ['kassa', 'maosh', 'telefon-almashsa'],
  },

  /* ------------------------------------------------------------ */
  /* Kassa, chiqim va maosh                                        */
  /* ------------------------------------------------------------ */
  {
    slug: 'kassa',
    category: 'moliya',
    title: "Kassa: naqd, karta va xodimlar qo'lidagi pul",
    summary:
      "Kassa qoldig'i naqd va karta bo'yicha alohida; xodimlar mijozdan olgan pul kassaga qanday qabul qilinadi; kassir vakolati.",
    roles: ['owner', 'staff'],
    keywords: ['kassa', 'qoldiq', 'inkassatsiya', 'pul topshirish', "qo'lidagi pul", 'naqd', 'karta', 'kassir', 'kirim'],
    popular: 9,
    body: [
      { type: 'path', items: ['Boshqaruv paneli', 'Kassa'] },
      {
        type: 'p',
        text: "Kassada pul **naqd** va **karta** bo'yicha alohida va jami ko'rinadi. Har bir harakat — kirim, chiqim, xodimdan qabul qilish, maosh — kassa jurnaliga yoziladi.",
      },
      { type: 'h', text: "Xodim qo'lidagi pul" },
      {
        type: 'p',
        text: "Xodim mijozdan pul olganda, u avval **xodimning qo'liga** yoziladi. Pul kassaga topshirilganda:",
      },
      {
        type: 'steps',
        items: [
          "Kassa sahifasida xodimni tanlang — qo'lidagi naqd va karta puli ko'rinadi.",
          "**«… so'mni qabul qilish»** tugmasini bosing.",
          "Pul xodim qo'lidan kassaga o'tadi va jurnalga yoziladi.",
        ],
      },
      {
        type: 'p',
        text: "Qabul qilinmagan pul xodimda qoladi va keyingi kunlarga qo'shilib boradi.",
      },
      { type: 'h', text: 'Kassir' },
      {
        type: 'p',
        text: "**«Kassa»** vakolati berilgan xodim kassani va jurnalni ko'radi hamda xodimlardan pulni qabul qiladi. Kirim, chiqim va maosh berish — faqat biznes egasida.",
      },
      { type: 'h', text: "Qo'ldagi pul chegarasi" },
      {
        type: 'p',
        text: "[Ishxona qoidalarida](maqola:ishxonam-qoidalari) chegara belgilansa, xodim qo'lidagi naqd va karta puli undan oshganda sizga ogohlantirish, xodimga esa «kassaga topshiring» eslatmasi chiqadi.",
      },
      {
        type: 'note',
        tone: 'info',
        text: "Kompyuterdan: [kabinet](maqola:kabinet) → «Kassa» — qoldiq, kunlik oqim, jurnal va chiqimlar. Xodimdan pulni shu yerdan ham qabul qilish mumkin.",
      },
    ],
    related: ['chiqimlar', 'topshirish-tolov-va-qarz', 'maosh'],
  },
  {
    slug: 'chiqimlar',
    category: 'moliya',
    title: 'Chiqimlar va turkumlar',
    summary:
      "Xarajatlarni turkumlar bo'yicha yozish: biznes egasining chiqimi kassadan, xodimning chiqimi o'z qo'lidagi puldan.",
    roles: ['owner', 'staff'],
    keywords: ['chiqim', "chiqim qo'shish", 'chiqim yozish', 'xarajat', 'rasxod', 'turkum', 'kategoriya', 'benzin', 'sarf'],
    body: [
      { type: 'path', items: ['Boshqaruv paneli', 'Chiqimlar'] },
      {
        type: 'list',
        items: [
          "**Biznes egasi** chiqimni kassadan yozadi — summa naqd yoki karta qoldig'idan ayiriladi.",
          "**Xodim** chiqimni o'z qo'lidagi puldan (**«O'z pulidan chiqim»** vakolati bilan) yoki shaxsiy pulidan yozadi — kassaga tegmaydi.",
          "Chiqimlar ro'yxatini ko'rish va boshqarish — **«Chiqimlar»** vakolati bilan.",
        ],
      },
      { type: 'h', text: 'Turkumlar' },
      {
        type: 'p',
        text: "Har bir chiqim turkumga biriktiriladi — hisobotda qaysi yo'nalishga qancha sarflangani ko'rinadi. Turkumlarni biznes egasi boshqaradi; turkumsiz chiqimlar «Boshqa»da hisoblanadi.",
      },
      {
        type: 'note',
        tone: 'info',
        text: "Chiqim tahrirlansa yoki o'chirilsa, kassa qoldig'i avtomatik to'g'rilanadi.",
      },
    ],
    related: ['kassa', 'ilovadagi-hisobotlar', 'excel-va-pdf'],
  },
  {
    slug: 'maosh',
    category: 'moliya',
    title: 'Maosh: ishbayi, oylik va oy yopish',
    summary:
      'Maosh turlari, ishbayi narxlari, avans va oylik berish, bonus va jarimalar hamda oyni yopish tartibi.',
    roles: ['owner'],
    keywords: ['maosh', 'oylik', 'ishbayi', 'zarplata', 'avans', 'bonus', 'jarima', 'mukofot', 'oy yopish', 'foiz'],
    popular: 10,
    body: [
      { type: 'h', text: 'Maosh turlari' },
      {
        type: 'table',
        head: ['Tur', 'Qanday hisoblanadi'],
        rows: [
          ['Ishbayi', 'Bajarilgan ish uchun: yuvilgan va qadoqlangan hajm, yetkazish va olib kelish foizi, dispetcher ulushi'],
          ["Qat'iy oylik", 'Oyiga belgilangan summa'],
          ['Aralash', "Qat'iy oylik va ishbayi birga"],
        ],
      },
      { type: 'h', text: 'Ishbayi narxlari' },
      { type: 'path', items: ['Boshqaruv paneli', 'Maosh sozlamasi'] },
      {
        type: 'list',
        items: [
          'Har bir xizmat uchun **1 birlikni yuvish** va **qadoqlash** narxi.',
          'Dastavchik uchun **yetkazish** va **olib kelish** foizi.',
          "Dispetcher ulushi — topshirilgan buyurtma narxidan foiz yoki har buyurtmaga qat'iy summa.",
        ],
      },
      {
        type: 'note',
        tone: 'info',
        text: "Ish bajarilgan paytdagi narx bilan hisoblanadi. Narxni o'zgartirsangiz, o'tgan kunlar qayta hisoblanmaydi.",
      },
      { type: 'h', text: 'Oy hisobi' },
      {
        type: 'p',
        text: "**Hisoblangan** = qat'iy oylik + ishbayi + bonus + mukofot − jarima − qayta yuvish jarimasi. **Qoldiq** = hisoblangan − berilgan (avans va oylik).",
      },
      { type: 'h', text: 'Avans va oylik berish' },
      {
        type: 'p',
        text: "Xodimning maosh sahifasida avans yoki oylikni yozing — summa kassadan chiqim bo'lib yoziladi. Xato yozilgan to'lov o'chirilsa, pul kassaga qaytadi.",
      },
      { type: 'h', text: 'Bonus, mukofot va jarima' },
      {
        type: 'p',
        text: "Har biri oy hisobiga alohida qator bo'lib qo'shiladi; xodim ularni o'z hisobida ko'radi.",
      },
      { type: 'h', text: 'Oyni yopish' },
      {
        type: 'p',
        text: "Oy oxirida qolgan oylik berilgach, oyni yoping: hisob muzlatiladi va kalendarda yashil bo'lib ko'rinadi. Yopilgan oyda to'lov va tuzatishlarni o'chirib bo'lmaydi; zarur bo'lsa **«Qayta ochish»** mumkin.",
      },
      {
        type: 'note',
        tone: 'tip',
        text: "Kompyuterda [kabinet](maqola:kabinet) → «Maosh» — barcha xodimlarning oy hisobi bitta jadvalda, har bir xodim bo'yicha batafsil hisob va to'lovlar.",
      },
    ],
    related: ['faoliyatim', 'qayta-yuvish', 'kassa'],
  },
  {
    slug: 'faoliyatim',
    category: 'moliya',
    title: "Faoliyatim: xodimning o'z hisobi",
    summary:
      'Xodim bugungi va istalgan davrdagi ishini, har bir buyurtmadan tushgan ulushini va hisoblangan ish haqini ko\'radi.',
    roles: ['staff'],
    keywords: ['faoliyatim', 'mening ishim', 'ish haqi', 'ulush', 'qancha ishladim', 'statistika'],
    body: [
      {
        type: 'p',
        text: "Xodimda ilova **«Faoliyatim»** sahifasida ochiladi. Bu yerda faqat o'z ishi va o'z hisobi ko'rinadi.",
      },
      { type: 'h', text: "Kasblar bo'yicha kartalar" },
      {
        type: 'table',
        head: ['Karta', "Ko'rsatkichlar"],
        rows: [
          ['Buyurtma qabul qilish', 'Qabul qildim · Topshirildi'],
          ['Yetkazish', 'Olib keldim · Yetgazdim'],
          ['Yuvish', 'Yuvdim · Qayta yuvish'],
          ['Qadoqlash', 'Qadoqladim'],
        ],
      },
      {
        type: 'p',
        text: "Ko'rsatkichni bossangiz, tanlangan davrdagi buyurtmalar va har biridan qancha ulush tushgani chiqadi. Narxi hali aniqlanmagan buyurtma (masalan, o'lchanmagan) «tez orada» deb ko'rsatiladi.",
      },
      { type: 'h', text: 'Ish haqi' },
      {
        type: 'p',
        text: "Pastdagi **«Hisoblangan ish haqi»** — kasblar bo'yicha taqsimoti bilan. Bir necha kasbda ishlasangiz, shu davrda ishingiz bor kartalar birinchi turadi.",
      },
      {
        type: 'note',
        tone: 'info',
        text: "Biznes egasi **«Ishbayini xodimga ko'rsatish»** qoidasini o'chirgan bo'lsa, faqat bajarilgan ish (soni, hajmi) ko'rinadi — summalarsiz.",
      },
    ],
    related: ['maosh', 'xodim-qanday-kiradi', 'qayta-yuvish'],
  },
  {
    slug: 'qarzdorlar',
    category: 'moliya',
    title: 'Qarzdorlar',
    summary: "To'lanmagan buyurtmalar ro'yxati: kim, qancha va qachondan beri qarz; qarzni yopish.",
    roles: ['owner', 'staff'],
    keywords: ['qarz', 'qarzdor', 'nasiya', 'dolg', "to'lanmagan", 'qarzni yopish'],
    body: [
      { type: 'path', items: ['Boshqaruv paneli', 'Qarzdorlar'] },
      {
        type: 'p',
        text: "Mijoz to'liq to'lamasdan olib ketgan buyurtmalar oylar bo'yicha ro'yxatda turadi. Mijoz qarzini to'laganda buyurtmadagi qarzni yoping — summa o'sha kunning tushumiga qo'shiladi va buyurtma ro'yxatdan chiqadi.",
      },
      {
        type: 'list',
        items: [
          "Xodimga bu ro'yxat **«Qarzdorlar»** vakolati bilan ochiladi.",
          "Kabinetda: «Buyurtmalar» → **«Qarzdorlar»** — qarz summasi va necha kundan beri to'lanmagani; uzoq muddatli qarzlar alohida ko'rsatiladi.",
        ],
      },
    ],
    related: ['topshirish-tolov-va-qarz', 'kabinetda-buyurtmalar', 'excel-va-pdf'],
  },

  /* ------------------------------------------------------------ */
  /* Hisobotlar va kabinet                                         */
  /* ------------------------------------------------------------ */
  {
    slug: 'ilovadagi-hisobotlar',
    category: 'hisobotlar',
    title: 'Ilovadagi hisobotlar',
    summary:
      'Tushum (naqd, karta, qarz, skidka), xizmatlar bo\'yicha savdo, yuvilgan va qadoqlangan hajm, xodimlar faolligi — istalgan davr uchun.',
    roles: ['owner', 'staff'],
    keywords: ['hisobot', 'statistika', 'tushum', 'daromad', 'otchet', 'foyda', 'faollik'],
    body: [
      { type: 'path', items: ['Boshqaruv paneli', 'Hisobotlar'] },
      {
        type: 'p',
        text: "Yuqoridagi kalendardan davrni tanlang — kun, oy yoki ixtiyoriy oraliq. Hisobot shu davr uchun qayta hisoblanadi.",
      },
      {
        type: 'list',
        items: [
          "**Asosiy ko'rsatkichlar** — yalpi tushum, yangi buyurtmalar, chiqimlar, maosh va foyda marjasi.",
          "**Tushum tafsiloti** — pul qanday olingan: naqd, karta, qarzga qolgan va berilgan skidka.",
          "**Xizmatlar bo'yicha** — qaysi xizmat qancha keltirdi.",
          "**Yuvilgan va qadoqlangan hajm** — sexda bajarilgan ish, o'lchov birliklari bo'yicha.",
          '**Faollik** — xodimlar kesimida kim nima qildi.',
        ],
      },
      {
        type: 'p',
        text: "Ko'z belgisini (**«Tafsilotlarni ko'rish»**) bossangiz — summa qaysi buyurtmalardan yig'ilgani chiqadi.",
      },
      {
        type: 'note',
        tone: 'info',
        text: "Xodimga hisobotlar **«Hisobotlarni ko'rish»** vakolati bilan ochiladi. Maosh xarajati faqat biznes egasiga ko'rinadi.",
      },
      {
        type: 'note',
        tone: 'tip',
        text: "Hisobotni Excel yoki PDF fayl qilib olish kerak bo'lsa — [kabinetdan yuklab oling](maqola:excel-va-pdf).",
      },
    ],
    related: ['excel-va-pdf', 'kabinet', 'chiqimlar'],
  },
  {
    slug: 'kabinet',
    category: 'hisobotlar',
    title: 'Kabinet: biznesni kompyuterdan boshqarish',
    summary:
      "cscrm.uz/kabinet — biznes egasi uchun katta ekrandagi boshqaruv: ko'rsatkichlar, buyurtmalar, kassa, xodimlar, maosh va hisobotlar.",
    roles: ['owner'],
    keywords: ['kabinet', 'kompyuter', 'noutbuk', 'brauzer', 'veb panel', 'dashboard', 'boshqaruv'],
    popular: 11,
    body: [
      {
        type: 'steps',
        items: [
          'Kompyuter brauzerida [cscrm.uz/kabinet](/kabinet) ni oching.',
          'Ilovadagi **login va parol** bilan kiring.',
        ],
      },
      {
        type: 'note',
        tone: 'info',
        text: 'Kabinet faqat biznes egasi uchun. Xodimlar ilovadan foydalanadi.',
      },
      { type: 'h', text: "Bo'limlar" },
      {
        type: 'table',
        head: ["Bo'lim", 'Nima bor'],
        rows: [
          ['Biznes boshqaruvi', "Tanlangan davr bo'yicha asosiy ko'rsatkichlar: tushum, buyurtmalar, kassa, xodimlar va qarzlar"],
          ['Buyurtmalar', 'Ishdagi buyurtmalar, istalgan davr va qarzdorlar; aqlli qidiruv va buyurtma kartasi — tarixi bilan'],
          ['Kassa', "Qoldiq, xodimlar qo'lidagi pul, kunlik oqim, jurnal va chiqimlar; kirim, chiqim va puldan qabul qilish"],
          ['Xodimlar', "Jamoa ko'rsatkichlari, xodim qo'shish, PIN-kod, vakolatlar, maosh turi, bloklash"],
          ['Maosh', 'Oy hisobi, avans va oylik, bonus va jarimalar, oyni yopish'],
          ['Hisobotlar', 'Istalgan kun, oraliq yoki oy uchun Excel va PDF'],
          ["Obuna va to'lov", "Obuna holati, to'lov rekvizitlari va to'lovlar tarixi"],
        ],
      },
      {
        type: 'p',
        text: "Buyurtma holati va to'lovlari ilovada o'zgartiriladi — kabinet ularni ko'rsatadi va hisoblaydi. Kassa, xodimlar va maosh bo'yicha amallar kabinetda ham bajariladi; natija ilovada bir zumda ko'rinadi.",
      },
      {
        type: 'note',
        tone: 'tip',
        text: "Umumiy kompyuterdan foydalansangiz, ishni tugatgach **«Chiqish»** tugmasini bosing.",
      },
    ],
    related: ['excel-va-pdf', 'kabinetda-buyurtmalar', 'kassa'],
  },
  {
    slug: 'kabinetda-buyurtmalar',
    category: 'hisobotlar',
    title: 'Kabinetda buyurtmalarni topish',
    summary:
      "Raqam, telefon yoki ism bo'yicha qidiruv (kirillda ham), ishdagilar, davr va qarzdorlar ko'rinishlari, buyurtma kartasi va Excel.",
    roles: ['owner'],
    keywords: ['buyurtma qidirish', 'qidiruv', 'topish', "buyurtmalar ro'yxati", 'buyurtma tarixi', 'buyurtma kartasi'],
    body: [
      { type: 'path', items: ['Kabinet', 'Buyurtmalar'] },
      { type: 'h', text: "Uchta ko'rinish" },
      {
        type: 'table',
        head: ["Ko'rinish", "Nima ko'rsatadi"],
        rows: [
          ['Ishda', 'Hali topshirilmagan buyurtmalar — muddati o\'tganlari birinchi'],
          ['Davr', 'Tanlangan kunlardagi buyurtmalar — qabul qilingan yoki topshirilgan sana bo\'yicha'],
          ['Qarzdorlar', "Qarzi bor buyurtmalar: summasi va necha kundan beri to'lanmagani"],
        ],
      },
      { type: 'h', text: 'Qidiruv' },
      {
        type: 'list',
        items: [
          '**Buyurtma raqami** — masalan, 1024 yoki № 1024.',
          "**Telefon raqami** — to'liq raqam yozilsa, mijozning barcha buyurtmalari va umumiy ko'rsatkichlari chiqadi.",
          '**Ism, manzil, xizmat yoki xodim** — lotin yoki kirill yozuvida, apostrofsiz ham: «Ғолиб», «G\'olib» va «golib» bir xil topiladi.',
        ],
      },
      {
        type: 'p',
        text: "Qidiruv maydoniga tez o'tish uchun klaviaturada **/** tugmasini bosing.",
      },
      { type: 'h', text: 'Buyurtma kartasi' },
      {
        type: 'p',
        text: "Buyurtmani bossangiz, karta ochiladi: mijoz, sanalar, xizmatlar va ularning holati, to'lov, izohlar va to'liq tarix — kim qachon nima qilgani.",
      },
      { type: 'h', text: 'Excel' },
      {
        type: 'p',
        text: "Ekrandagi ro'yxatni **«Excel»** tugmasi bilan faylga oling — joriy ko'rinish va qidiruv natijasi bo'yicha.",
      },
    ],
    related: ['kabinet', 'excel-va-pdf', 'qarzdorlar'],
  },
  {
    slug: 'excel-va-pdf',
    category: 'hisobotlar',
    title: 'Excel va PDF hisobotlar',
    summary:
      'Kabinetda istalgan kun, oraliq yoki oy uchun to\'liq hisobot yoki alohida bo\'limlarni Excel va PDF ko\'rinishida yuklab olish.',
    roles: ['owner'],
    keywords: ['excel', 'eksel', 'pdf', 'yuklab olish', 'hisobot fayl', 'eksport', 'chop etish', 'pechat', 'xlsx'],
    popular: 12,
    body: [
      { type: 'path', items: ['Kabinet', 'Hisobotlar'] },
      {
        type: 'steps',
        items: [
          'Davrni tanlang: **kun**, **oraliq** yoki **oy**.',
          "**To'liq hisobot** (barcha bo'limlar bitta faylda) yoki kerakli bo'lim hisobotini tanlang.",
          "**Excel** yoki **PDF** tugmasini bosing — fayl kompyuteringizga yuklanadi.",
        ],
      },
      { type: 'h', text: "Hisobotlar ro'yxati" },
      {
        type: 'table',
        head: ['Hisobot', 'Tarkibi'],
        rows: [
          ['Umumiy hisobot', "Tushum, chiqim, ishbayi, sof tushum va foyda — kunlar bo'yicha"],
          ['Tushumlar', "Har bir to'lov: qachon, qaysi buyurtma, qanday usulda"],
          ['Chiqimlar', "Turkumlar bo'yicha va har bir chiqim alohida"],
          ['Buyurtmalar', 'Topshirilgan va qabul qilingan buyurtmalar, chegirma va qarz'],
          ['Xizmatlar', "Qaysi xizmatdan qancha savdo bo'ldi"],
          ['Xodimlar ishi', 'Kim qancha yuvdi, qadoqladi, yetkazdi va ishbayisi'],
          ['Kassa jurnali', "Kassaga kirgan va chiqqan har bir so'm"],
          ['Maosh', 'Oylik hisob, avans va oyliklar, bonus va jarimalar'],
          ['Qarzdorlar', 'Hozirgi qarzlar — kim, qancha, qachondan beri'],
        ],
      },
      {
        type: 'note',
        tone: 'info',
        text: "Excel faylida summalar raqam ko'rinishida — ularni qo'shish, saralash va formulalarda ishlatish mumkin. PDF — A4 formatida, chop etishga tayyor.",
      },
      {
        type: 'note',
        tone: 'tip',
        text: "Ixtiyoriy oraliq 62 kungacha tanlanadi. Uzoqroq davr uchun oylar bo'yicha alohida hisobot oling.",
      },
    ],
    related: ['kabinet', 'ilovadagi-hisobotlar', 'kabinetda-buyurtmalar'],
  },

  /* ------------------------------------------------------------ */
  /* Obuna va to'lov                                               */
  /* ------------------------------------------------------------ */
  {
    slug: 'tariflar',
    category: 'obuna',
    title: 'Tariflar va narxlar',
    summary:
      "CSCRM tariflari: muddat va narxlar. Barcha tariflarda imkoniyatlar bir xil — xodim va buyurtmalar soni cheklanmaydi.",
    roles: ['owner'],
    keywords: ['narx', 'tarif', 'qancha turadi', 'obuna narxi', 'tsena', 'oylik tarif', 'yillik', 'bir umrlik'],
    popular: 13,
    body: [
      {
        type: 'p',
        text: "Barcha tariflarda imkoniyatlar bir xil — xodimlar va buyurtmalar soni cheklanmaydi. Farq faqat muddat va narxda.",
      },
      {
        type: 'table',
        head: ['Tarif', 'Narxi'],
        rows: paidPlans.map((p): [string, string] => {
          const monthly = monthlyPrice(p);
          if (p.kind === 'lifetime' && p.lifetimeAnnualFeeUsd) {
            return [p.name, `${formatPrice(p)} + yiliga $${p.lifetimeAnnualFeeUsd} baza to'lovi`];
          }
          return [p.name, monthly && p.months && p.months > 1 ? `${formatPrice(p)} (${monthly})` : formatPrice(p)];
        }),
      },
      {
        type: 'note',
        tone: 'tip',
        text: `Ro'yxatdan o'tgan har bir biznesga ${trialText} bepul sinov beriladi — barcha imkoniyatlar ochiq, karta so'ralmaydi.`,
      },
      {
        type: 'p',
        text: "Batafsil taqqoslash — [narxlar sahifasida](/narxlar).",
      },
      ...(lifetimeFee
        ? [
            { type: 'h', text: 'Bir umrlik tarif' } as const,
            {
              type: 'p',
              text: `Bir marta to'lanadi va muddatsiz ishlaydi. Har yili faqat ma'lumotlar bazasi uchun $${lifetimeFee} to'lanadi — to'lov kunidagi kurs bo'yicha so'mda.`,
            } as const,
          ]
        : []),
    ],
    related: ['obunani-uzaytirish', 'muddat-tugasa', 'biznesni-royxatdan-otkazish'],
  },
  {
    slug: 'obunani-uzaytirish',
    category: 'obuna',
    title: "Obunani uzaytirish: to'lov tartibi",
    summary:
      "Tarifni tanlash, kartaga o'tkazish va to'lov haqida xabar berish — tasdiqlangach obuna o'zi uzayadi.",
    roles: ['owner'],
    keywords: ["to'lov", 'obuna', 'uzaytirish', "to'lash", 'karta', 'rekvizit', 'oplata', 'prodlit', 'tarif almashtirish'],
    popular: 14,
    body: [
      { type: 'h', text: 'Ilovada' },
      { type: 'path', items: ['Boshqaruv paneli', 'Profilim', 'Tariflar'] },
      {
        type: 'steps',
        items: [
          'Tarifni tanlang.',
          "Ko'rsatilgan karta rekvizitlariga summani o'tkazing.",
          "**«To'lov haqida xabar berish»** ni bosing: rejani tanlang va kerak bo'lsa izoh yozing (masalan, to'lov vaqti yoki chek raqami).",
        ],
      },
      { type: 'h', text: 'Kabinetda' },
      { type: 'path', items: ['Kabinet', "Obuna va to'lov"] },
      {
        type: 'p',
        text: "Uch qadam: rejani tanlang → kartaga o'tkazing → shu yerdan xabar bering. To'lovlar tarixi ham shu sahifada.",
      },
      { type: 'h', text: "Keyin nima bo'ladi" },
      {
        type: 'list',
        items: [
          "Xabar CSCRM jamoasiga boradi va bank ko'chirmasi bilan solishtiriladi — odatda bir necha soat ichida.",
          "Tasdiqlangach obuna o'zi uzayadi, ilova ham avtomatik yangilanadi.",
          "Xabar rad etilsa, sababi ilovada va kabinetda ko'rsatiladi.",
        ],
      },
      {
        type: 'note',
        tone: 'warning',
        text: "Avval pulni o'tkazing, keyin xabar bering. Rekvizitlar ko'rinmasa — [biz bilan bog'laning](/aloqa).",
      },
    ],
    related: ['tariflar', 'muddat-tugasa', 'kabinet'],
  },
  {
    slug: 'muddat-tugasa',
    category: 'obuna',
    title: 'Obuna muddati tugasa',
    summary:
      "Muddat tugashidan oldin eslatmalar keladi; tugagach ilova to'lov oynasini ko'rsatadi, ma'lumotlar esa saqlanib qoladi.",
    roles: ['owner', 'staff'],
    keywords: ['muddat tugadi', 'bloklandi', 'ilova ochilmayapti', "to'lov oynasi", 'obuna tugadi', 'ilova yopildi', 'blok'],
    body: [
      {
        type: 'list',
        items: [
          `Muddat tugashiga ${warnText} qolganda ilovada eslatma chiqadi.`,
          "Muddat tugashi bilan ilova to'lov oynasini ko'rsatadi — biznes egasiga ham, xodimlarga ham.",
          "Xodim to'lov qilmaydi: unga rahbariga xabar berish so'raladi.",
        ],
      },
      {
        type: 'note',
        tone: 'info',
        text: "Ma'lumotlaringiz o'chmaydi. To'lov tasdiqlangach hammasi avvalgidek ochiladi.",
      },
      { type: 'h', text: "To'lovdan keyin" },
      {
        type: 'p',
        text: "To'lov oynasidagi **«Tekshirish»** tugmasi obuna holatini darhol yangilaydi — to'lov tasdiqlangan bo'lsa, ilova ochiladi. Bu tugma xodimlarda ham bor.",
      },
      ...(lifetimeFee
        ? [
            {
              type: 'note',
              tone: 'info',
              text: "Bir umrlik tarifda yillik baza to'lovi muddati o'tsa ham shunday bo'ladi.",
            } as const,
          ]
        : []),
    ],
    related: ['obunani-uzaytirish', 'tariflar', 'parol-yoki-pin-unutildi'],
  },

  /* ------------------------------------------------------------ */
  /* Ilova va xavfsizlik                                           */
  /* ------------------------------------------------------------ */
  {
    slug: 'bildirishnomalar',
    category: 'ilova',
    title: 'Bildirishnomalar',
    summary:
      'Telefon ekraniga qanday xabarlar keladi, Android va iPhone\'da ularni qanday yoqish va kelmayotgan bo\'lsa nima qilish kerak.',
    roles: ['owner', 'staff', 'iphone'],
    keywords: ['bildirishnoma', 'push', 'uvedomlenie', 'xabar kelmayapti', 'notification', 'ovoz', 'signal'],
    popular: 15,
    body: [
      { type: 'h', text: 'Nima keladi' },
      {
        type: 'p',
        text: "Telefon ekraniga **CSCRM xabarlari** — yangiliklar, eslatmalar va takliflar — hamda yangi versiya haqida xabar keladi. Buyurtmalardagi har bir o'zgarish bildirishnoma bilan kelmaydi: ular ilovaning o'zida ko'rinadi, aks holda telefon tinimsiz jiringlardi.",
      },
      {
        type: 'p',
        text: "Barcha xabarlar ilovadagi qo'ng'iroq belgisi ostida ham saqlanadi — bildirishnoma o'chiq bo'lsa ham hech narsa yo'qolmaydi.",
      },
      { type: 'h', text: 'Android' },
      {
        type: 'p',
        text: "Ilova birinchi ochilganda ruxsat so'raydi (Android 13 va yangilarida). Xabar kelmayotgan bo'lsa:",
      },
      {
        type: 'steps',
        items: [
          'Telefon **Sozlamalari** → **Ilovalar** → **CSCRM** → **Bildirishnomalar** yoqilganini tekshiring.',
          "Quvvatni tejash rejimi CSCRM'ni cheklamayotganini tekshiring.",
          'CSCRM ilovasini oching — u har ochilishda bildirishnoma manzilini yangilaydi.',
        ],
      },
      { type: 'h', text: 'iPhone va kompyuter (work.cscrm.uz)' },
      {
        type: 'steps',
        items: [
          "iPhone'da CSCRM [bosh ekranga qo'shilgan](maqola:iphone-da-ishlatish) va iOS 16.4 yoki yangiroq bo'lishi kerak.",
          'Ilovada **«Sozlamalar»** → **«Bildirishnomalar»** → **«CSCRM xabarlari»** ni yoqing.',
          "So'rov oynasida ruxsat bering (Allow / «Разрешить»).",
        ],
      },
      {
        type: 'note',
        tone: 'warning',
        text: "Avval rad etgan bo'lsangiz: iPhone **Sozlamalari** → **Bildirishnomalar** → **CSCRM** → ruxsatni yoqing. Kompyuterda — manzil qatoridagi qulf belgisi → Bildirishnomalar → «Ruxsat».",
      },
    ],
    related: ['iphone-da-ishlatish', 'ilovani-yangilash', 'sozlamalar-qulf-va-korinish'],
  },
  {
    slug: 'sozlamalar-qulf-va-korinish',
    category: 'ilova',
    title: "Ilova qulfi, yozuv va ko'rinish",
    summary:
      'Ilovani PIN-kod yoki barmoq izi bilan qulflash, lotin yoki kirill yozuvi, kunduzgi yoki tungi ko\'rinish.',
    roles: ['owner', 'staff', 'iphone'],
    keywords: ['qulf', 'barmoq izi', 'pin qulf', 'xavfsizlik', 'kirill', 'lotin', 'tungi rejim', "qorong'i", 'mavzu', 'sozlamalar'],
    body: [
      {
        type: 'p',
        text: "Sozlamalar biznes egasida **«Boshqaruv paneli»** → **«Sozlamalar»**, xodimda **«⋮»** menyusi → **«Sozlamalar»** orqali ochiladi.",
      },
      { type: 'h', text: 'Ilova qulfi' },
      {
        type: 'p',
        text: "**«Xavfsizlik»** → **«Ilova qulfi»** yoqilsa, ilovani ochishda PIN-kod so'raladi — telefon boshqa birovning qo'liga tushsa ham ma'lumotlar himoyalangan. Bu PIN-kod faqat shu telefonda saqlanadi va tizimga kirish PIN-kodidan alohida.",
      },
      {
        type: 'p',
        text: "Android'da qulf yoqilgach **«Barmoq izi»** ham yoqilishi mumkin (telefon qo'llasa). Barmoq izi tanilmasa — PIN-kod bilan ochiladi.",
      },
      { type: 'h', text: 'Yozuv' },
      {
        type: 'p',
        text: "**«Yozuv»** bo'limida **O'zbekcha** (lotin) yoki **Ўзбекча** (kirill) ni tanlang — barcha yozuvlar, kalendar va xabarlar tanlangan yozuvda ko'rinadi.",
      },
      { type: 'h', text: "Ko'rinish" },
      {
        type: 'p',
        text: "**«Ko'rinish»** bo'limida **Kunduzgi** yoki **Tungi** rejimni tanlang. Tungi rejim kechqurun ko'zni toliqtirmaydi.",
      },
    ],
    related: ['telefon-almashsa', 'bildirishnomalar', 'pin-kod'],
  },
  {
    slug: 'ilovani-yangilash',
    category: 'ilova',
    title: 'Ilovani yangilash',
    summary:
      "Yangi versiya chiqqanda ilova o'zi xabar beradi: Android'da fayl Telegram orqali keladi, veb-versiya esa o'zi yangilanadi.",
    roles: ['owner', 'staff', 'iphone'],
    keywords: ['yangilash', 'yangi versiya', 'obnovlenie', 'update', 'versiya', 'eski versiya', "qo'llanma video", 'video dars'],
    body: [
      { type: 'h', text: 'Android' },
      {
        type: 'steps',
        items: [
          "Yangi versiya chiqqanda bildirishnoma keladi, ilovadagi qo'ng'iroq belgisi ostida esa **«Yangi versiya»** kartasi chiqadi.",
          "**«Yuklab olish»** ni bosing — Telegram'dagi CSCRM boti o'rnatish faylini yuboradi.",
          "Faylni oching va o'rnating. Ma'lumotlar va kirish saqlanib qoladi.",
        ],
      },
      {
        type: 'note',
        tone: 'info',
        text: "Telegram'dan foydalanmasangiz, [biz bilan bog'laning](/aloqa) — o'rnatish faylini boshqa yo'l bilan yuboramiz.",
      },
      { type: 'h', text: 'iPhone va kompyuter' },
      {
        type: 'p',
        text: "Veb-versiya (work.cscrm.uz) har ochilganda eng so'nggi versiyani yuklaydi — hech narsa qilish shart emas.",
      },
      { type: 'h', text: "Qo'llanma videolari" },
      {
        type: 'p',
        text: "Qo'ng'iroq belgisi ostidagi **«Qo'llanma videolari»** bo'limida ilovadan foydalanish bo'yicha qisqa videolar bor. Video Telegram'da ochiladi; ro'yxatda faqat sizning ishingizga tegishli videolar ko'rinadi.",
      },
    ],
    related: ['android-ilovani-ornatish', 'bildirishnomalar', 'iphone-da-ishlatish'],
  },
  {
    slug: 'parol-yoki-pin-unutildi',
    category: 'ilova',
    title: 'Parol yoki PIN-kodni unutdim',
    summary:
      "Xodim PIN-kodini rahbari yangilaydi; biznes egasi parolini o'zi almashtiradi yoki unutganda CSCRM yordam xizmati orqali tiklaydi.",
    roles: ['owner', 'staff'],
    keywords: ['parol unutdim', 'pin unutdim', 'kira olmayapman', 'parolni tiklash', 'login unutdim', 'parol almashtirish'],
    popular: 16,
    body: [
      { type: 'h', text: 'Xodim PIN-kodini unutdi' },
      {
        type: 'p',
        text: "Rahbaringizga ayting — u [yangi PIN-kod beradi](maqola:pin-kod). Ko'p marta xato kiritilgani uchun kirish yopilgan bo'lsa, yangi PIN-kod uni darhol ochadi.",
      },
      { type: 'h', text: 'Biznes egasi parolini almashtirmoqchi' },
      { type: 'path', items: ['Boshqaruv paneli', 'Login va parol'] },
      { type: 'h', text: 'Biznes egasi parolini unutdi' },
      {
        type: 'p',
        text: `CSCRM yordam xizmatiga [Telegram](${branding.supportTelegram}) yoki telefon ([${supportPhone}](tel:${supportPhone.replace(/\s/g, '')})) orqali murojaat qiling. Biznes egasi ekaningiz tekshirilgach, kirish tiklanadi.`,
      },
      {
        type: 'note',
        tone: 'warning',
        text: "Parol va PIN-kodni hech kimga aytmang. Kirishni tiklash uchun eski parol kerak emas.",
      },
    ],
    related: ['pin-kod', 'xodim-qanday-kiradi', 'telefon-almashsa'],
  },
  {
    slug: 'telefon-almashsa',
    category: 'ilova',
    title: "Telefon almashsa yoki yo'qolsa",
    summary:
      "Ma'lumotlar serverda saqlanadi — yangi telefonda kirish kifoya. Telefon yo'qolsa, kirishni darhol yoping.",
    roles: ['owner', 'staff'],
    keywords: ['telefon almashdi', 'yangi telefon', "telefon yo'qoldi", "ma'lumotlar yo'qoladimi", 'zaxira', 'backup', 'xavfsizlik'],
    body: [
      {
        type: 'p',
        text: "CSCRM ma'lumotlari telefonda emas, serverda saqlanadi. Yangi telefonga ilovani o'rnatib, o'sha login va parol (xodim — telefon raqami va PIN-kod) bilan kirsangiz, hammasi joyida bo'ladi.",
      },
      { type: 'h', text: "Xodimning telefoni yo'qolsa" },
      {
        type: 'steps',
        items: [
          "**«Boshqaruv paneli»** → **«Xodimlar»** → xodim → **«Xodimni bloklash»** — u tizimdan darhol chiqariladi.",
          "Xodim yangi telefon olgach, uni qayta faollashtiring va [yangi PIN-kod bering](maqola:pin-kod).",
        ],
      },
      { type: 'h', text: "Biznes egasining telefoni yo'qolsa" },
      {
        type: 'p',
        text: "Boshqa qurilmadan kirib, **«Login va parol»** bo'limida parolni darhol almashtiring. Kira olmasangiz — [yordam xizmatiga yozing](/aloqa).",
      },
      {
        type: 'note',
        tone: 'tip',
        text: "[Ilova qulfini](maqola:sozlamalar-qulf-va-korinish) yoqib qo'ying: telefon begona qo'lga tushsa ham, ilovani PIN-kodsiz ochib bo'lmaydi.",
      },
    ],
    related: ['xodimni-bloklash-va-ochirish', 'sozlamalar-qulf-va-korinish', 'parol-yoki-pin-unutildi'],
  },
];

/** Bosh sahifadagi savol-javob. Javoblar qisqa — batafsili maqolada. */
export const FAQ: Faq[] = [
  {
    q: 'CSCRM qaysi bizneslar uchun?',
    a: "Gilam yuvish, kimyoviy tozalash, kir yuvish va shunga o'xshash xizmat bizneslari uchun: buyurtma qabul qilishdan topshirishgacha, kassa, xodimlar maoshi va hisobotlar. [Qanday ishlaydi](maqola:cscrm-qanday-ishlaydi).",
    keywords: ['soha', 'kimlar uchun', 'gilam', 'ximchistka'],
  },
  {
    q: 'Bepul sinab ko\'rsa bo\'ladimi?',
    a: `Ha. Ro'yxatdan o'tgan har bir biznesga ${trialText} bepul sinov beriladi — barcha imkoniyatlar ochiq, karta so'ralmaydi. [Ro'yxatdan o'tish](maqola:biznesni-royxatdan-otkazish).`,
    keywords: ['sinov', 'bepul', 'tekin', 'trial', 'demo'],
  },
  {
    q: "iPhone'da ishlaydimi?",
    a: "Ha — work.cscrm.uz orqali. Safari'da ochib, bosh ekranga qo'shiladi va ilovadek ishlaydi. [Batafsil](maqola:iphone-da-ishlatish).",
    keywords: ['iphone', 'ios', 'ayfon', 'safari'],
  },
  {
    q: "Nechta xodim qo'shish mumkin?",
    a: "Cheklov yo'q: barcha tariflarda xodimlar va buyurtmalar soni cheklanmaydi. [Tariflar](maqola:tariflar).",
    keywords: ['limit', 'cheklov', 'xodimlar soni'],
  },
  {
    q: "Ma'lumotlarim xavfsizmi?",
    a: "Ma'lumotlar serverda saqlanadi va har bir biznes faqat o'z ma'lumotini ko'radi. Xodim faqat unga berilgan bo'limlarni ko'radi, ilovani esa PIN-kod bilan qulflash mumkin. [Telefon almashsa](maqola:telefon-almashsa).",
    keywords: ['xavfsizlik', 'maxfiylik', 'himoya'],
  },
  {
    q: "Internet uzilsa nima bo'ladi?",
    a: "Ilova ishlashda davom etadi: kiritilgan o'zgarishlar aloqa tiklanishi bilan serverga yuboriladi. Faol buyurtmalar qidiruvi internetsiz ham ishlaydi.",
    keywords: ['internet', 'oflayn', 'aloqa uzildi', 'offline'],
  },
  {
    q: 'Bir nechta filialni yuritsa bo\'ladimi?',
    a: "Har bir filial alohida biznes sifatida ro'yxatdan o'tkaziladi va alohida yuritiladi. Bitta xodim bir nechta filialda ishlasa, kirishda keraklisini tanlaydi.",
    keywords: ['filial', 'bir nechta sex', 'tarmoq'],
  },
  {
    q: "Ma'lumotlarni Excel'ga olsa bo'ladimi?",
    a: "Ha. Kabinetda istalgan kun, oy yoki oraliq uchun Excel va PDF hisobotlar, buyurtmalar ro'yxatini esa Excel faylga olish mumkin. [Excel va PDF](maqola:excel-va-pdf).",
    keywords: ['excel', 'eksport', 'pdf', 'yuklab olish'],
  },
  {
    q: "Obuna uchun qanday to'lanadi?",
    a: "Tarifni tanlab kartaga o'tkazasiz va ilovada yoki kabinetda «To'lov haqida xabar berish» ni bosasiz. Tasdiqlangach obuna o'zi uzayadi. [To'lov tartibi](maqola:obunani-uzaytirish).",
    keywords: ["to'lov", 'oplata', 'uzaytirish'],
  },
  {
    q: 'Parolni unutdim, nima qilay?',
    a: "Xodim PIN-kodini rahbari yangilaydi. Biznes egasi esa CSCRM yordam xizmatiga murojaat qiladi. [Batafsil](maqola:parol-yoki-pin-unutildi).",
    keywords: ['parol', 'pin', 'unutdim', 'kira olmayapman'],
  },
];

/* ------------------------------------------------------------------ */
/* Qidirish va yo'llar                                                 */
/* ------------------------------------------------------------------ */

const BY_SLUG = new Map(ARTICLES.map((a) => [a.slug, a]));
const BY_CATEGORY = new Map(CATEGORIES.map((c) => [c.id, c]));

export function findArticle(slug: string | undefined): Article | undefined {
  return slug ? BY_SLUG.get(slug) : undefined;
}

export function findCategory(id: string | undefined): Category | undefined {
  return id ? BY_CATEGORY.get(id as CategoryId) : undefined;
}

export function articlesIn(category: CategoryId): Article[] {
  return ARTICLES.filter((a) => a.category === category);
}

export function articleHref(a: Pick<Article, 'slug' | 'category'>): string {
  return `/yordam/${a.category}/${a.slug}`;
}

export function categoryHref(id: CategoryId): string {
  return `/yordam/${id}`;
}

export function popularArticles(limit = 8): Article[] {
  return ARTICLES.filter((a) => a.popular)
    .sort((x, y) => (x.popular ?? 0) - (y.popular ?? 0))
    .slice(0, limit);
}

export const ROLE_LABEL: Record<Article['roles'][number], string> = {
  owner: 'Biznes egasi',
  staff: 'Xodim',
  iphone: 'iPhone',
};
