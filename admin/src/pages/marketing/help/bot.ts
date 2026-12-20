import { branding } from '@/lib/branding';
import { formatPrice, monthlyPrice, plans, TRIAL_DAYS_TOKEN, warnBeforeDays } from '@/lib/plans';
import { foldWords } from '@/lib/text';

import { articleHref, findArticle } from './content';
import { editDistance, search } from './search';

/*
 * CSCRM yordamchisi — qoidaga asoslangan suhbatdosh.
 *
 * ATAYLAB sun'iy intellekt emas: har bir javob shu yordam markazidagi
 * tekshirilgan maqolalardan olingan va oldindan yozilgan. Yordamchi
 * "o'ylab topmaydi" — bilmagan narsasini aytmaydi, savolni maqolalardan
 * qidiradi yoki yordam xizmatiga yo'naltiradi. Server, baza va
 * Firebase o'qishlari yo'q: hammasi brauzerda ishlaydi.
 *
 * Savolni tanish: xabar buklanadi (kirill → lotin, apostrofsiz) va har
 * bir mavzuning "kalit o'zaklari" bilan solishtiriladi. Mavzu bir nechta
 * muqobil to'plamga ega — to'plamdagi BARCHA o'zaklar xabarda bo'lsa,
 * mavzu mos keladi. Ko'proq o'zakli (aniqroq) moslik g'olib.
 */

export interface BotLink {
  title: string;
  href: string;
  external?: boolean;
}

export interface BotReply {
  /** Qaysi mavzu tanildi — sinovlar va tahlil uchun. */
  intent: string;
  /** Asosiy javob (belgilash bilan — `inline.tsx`). */
  text: string;
  /** Qadamlar yoki ro'yxat. */
  list?: string[];
  links: BotLink[];
  /** Keyingi savol uchun tayyor variantlar. */
  quick: string[];
  /** Yordam xizmati tugmalarini ko'rsatish. */
  handoff: boolean;
}

type Draft = Omit<BotReply, 'intent' | 'links' | 'quick' | 'handoff'> & {
  articles?: string[];
  pages?: BotLink[];
  quick?: string[];
  handoff?: boolean;
};

interface Intent {
  id: string;
  /** Muqobil o'zak to'plamlari. */
  when: string[][];
  /** Salomlashish kabi "yengil" mavzular — boshqa mavzu topilsa, u yutadi. */
  weak?: boolean;
  reply: () => Draft;
}

const SUPPORT_PHONE = branding.supportPhone;
// Raqam panelda o'zgartiriladi — matnda belgi, chiqarishda almashtiriladi.
const trialText = `${TRIAL_DAYS_TOKEN} kunlik`;

function joinUz(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} va ${items[items.length - 1]}`;
}

function planLines(): string[] {
  return plans
    .filter((p) => p.kind !== 'trial')
    .map((p) => {
      if (p.kind === 'lifetime' && p.lifetimeAnnualFeeUsd) {
        return `**${p.name}** — ${formatPrice(p)} + yiliga $${p.lifetimeAnnualFeeUsd} baza to'lovi`;
      }
      const monthly = monthlyPrice(p);
      return `**${p.name}** — ${formatPrice(p)}${monthly && p.months && p.months > 1 ? ` (${monthly})` : ''}`;
    });
}

/** Suhbat boshidagi va "boshqa savol" uchun variantlar. */
export const STARTERS = [
  'Narxlar qancha?',
  "Xodimni qanday qo'shaman?",
  'Obunani qanday uzaytiraman?',
  "iPhone'da ishlaydimi?",
  'Excel hisobot',
  "Operator bilan bog'lanish",
];

const INTENTS: Intent[] = [
  /* ---------------- Obuna va to'lov ---------------- */
  {
    id: 'obuna_tolov',
    when: [
      ['obuna', 'tol'], ['obuna', 'uzay'], ['obuna', 'oplat'], ['obuna', 'karta'], ['tarif', 'tol'],
      ['tarif', 'uzay'], ['litsenz'], ['prodl'], ['uzaytir'], ['rekvizit'], ['obuna', 'xabar'],
    ],
    reply: () => ({
      text: 'Obuna uch qadamda uzaytiriladi:',
      list: [
        "Ilovada **«Boshqaruv paneli»** → **«Profilim»** → **«Tariflar»** (yoki kabinetda **«Obuna va to'lov»**) — tarifni tanlang.",
        "Ko'rsatilgan karta rekvizitlariga summani o'tkazing.",
        "**«To'lov haqida xabar berish»** ni bosing va rejani tanlang.",
      ],
      articles: ['obunani-uzaytirish', 'tariflar'],
      quick: ['Narxlar qancha?', 'Muddat tugasa nima bo\'ladi?'],
    }),
  },
  {
    id: 'muddat',
    when: [
      ['muddat', 'tug'], ['obuna', 'tug'], ['obuna', 'tamom'], ['obuna', 'blok'], ['ilova', 'blok'],
      ['bloklan'], ['tolov', 'oyna'], ['srok'], ['muddat', 'otib'], ['obuna', 'holat'],
    ],
    reply: () => ({
      text: `Muddat tugashiga ${joinUz(warnBeforeDays.map(String))} kun qolganda ilovada eslatma chiqadi. Muddat tugagach ilova to'lov oynasini ko'rsatadi, **ma'lumotlaringiz esa saqlanib qoladi**. To'lov tasdiqlangach to'lov oynasidagi **«Tekshirish»** tugmasi ilovani darhol ochadi.`,
      articles: ['muddat-tugasa', 'obunani-uzaytirish'],
      quick: ['Obunani qanday uzaytiraman?'],
    }),
  },
  {
    id: 'narx',
    when: [
      ['narx'], ['tarif'], ['qancha', 'tur'], ['qancha', 'pul'], ['necha', 'pul'], ['tsena'], ['stoim'],
      ['oylik', 'tarif'], ['obuna', 'narx'], ['bir', 'umrlik'],
    ],
    reply: () => ({
      text: "CSCRM tariflari — barchasida imkoniyatlar bir xil, xodim va buyurtmalar soni cheklanmaydi:",
      list: planLines(),
      articles: ['tariflar'],
      pages: [{ title: 'Narxlar sahifasi', href: '/narxlar' }],
      quick: ['Bepul sinov bormi?', 'Obunani qanday uzaytiraman?'],
    }),
  },
  {
    id: 'sinov',
    when: [['sinov'], ['sinab'], ['bepul'], ['tekin'], ['trial'], ['demo'], ['besplat']],
    reply: () => ({
      text: `Ha. Ro'yxatdan o'tgan har bir biznesga **${trialText} bepul sinov** beriladi — barcha imkoniyatlar ochiq, karta so'ralmaydi.`,
      articles: ['biznesni-royxatdan-otkazish', 'tariflar'],
      quick: ["Qanday ro'yxatdan o'taman?", 'Narxlar qancha?'],
    }),
  },

  /* ---------------- Boshlash ---------------- */
  {
    id: 'royxat',
    when: [['royxatdan'], ['registr'], ['hisob', 'och'], ['akkaunt'], ['biznes', 'och'], ['yangi', 'biznes']],
    reply: () => ({
      text: `Kirish oynasidagi **«Biznesni ro'yxatdan o'tkazish»** tugmasini bosing va biznes nomi, telefon raqami, login (lotin harflari va raqamlar) hamda parolni (kamida 6 belgi) kiriting. Shu zahoti ${trialText} bepul sinov boshlanadi.`,
      articles: ['biznesni-royxatdan-otkazish', 'birinchi-sozlash'],
      quick: ['Birinchi kun nimadan boshlayman?', 'Ilovani qayerdan yuklayman?'],
    }),
  },
  {
    id: 'sozlash',
    when: [['birinchi', 'kun'], ['nimadan', 'boshla'], ['sozlash', 'tartib'], ['qanday', 'boshla']],
    reply: () => ({
      text: 'Tavsiya etilgan tartib:',
      list: [
        '**Xizmatlar va narxlar** — har bir xizmat, hisoblash usuli va narxi.',
        "**Ishxonam qoidalari** — topshirish muddati, oldindan to'lov, qarz, o'lchash talablari.",
        '**Xodimlar** — bo\'limlar va vakolatlar.',
        '**Maosh sozlamasi** — ishbayi narxlari va foizlar.',
        "**Birinchi buyurtma** — jamoa bilan birga o'tkazing.",
      ],
      articles: ['birinchi-sozlash'],
    }),
  },
  {
    id: 'yuklab',
    when: [['ilova', 'yukla'], ['yuklab', 'ol'], ['ornat'], ['skach'], ['apk'], ['play', 'market'], ['android', 'ilova']],
    reply: () => ({
      text: "Android ilova rasmiy Telegram botdan olinadi: [yuklab olish sahifasida](/yuklab-olish) **«Telegram bot orqali yuklab olish»** ni, botda esa **«Start»** ni bosing — bot o'rnatish faylini yuboradi. Faylni bosib **«O'rnatish»** ni tanlang (telefon so'rasa, Telegram'ga ruxsat bering). Talab — Android 7.0 yoki yangiroq. iPhone'da ilova o'rnatish shart emas: Safari'da **work.cscrm.uz** ochiladi.",
      articles: ['android-ilovani-ornatish', 'iphone-da-ishlatish'],
      pages: [{ title: 'Yuklab olish sahifasi', href: '/yuklab-olish' }],
    }),
  },
  {
    id: 'iphone',
    when: [['iphone'], ['ayfon'], ['ios'], ['ipad'], ['apple'], ['safari'], ['work', 'cscrm']],
    reply: () => ({
      text: "iPhone uchun alohida ilova shart emas: Safari'da **work.cscrm.uz** ni oching va **«Ulashish»** → **«Bosh ekranga qo'shish»** ni bosing. Imkoniyatlari Android ilova bilan bir xil. Bildirishnomalar iOS 16.4 va yangiroqda, bosh ekranga qo'shilgan CSCRM'da ishlaydi.",
      articles: ['iphone-da-ishlatish', 'bildirishnomalar'],
    }),
  },

  /* ---------------- Kirish, parol, PIN ---------------- */
  {
    id: 'xodim_kirish',
    when: [['xodim', 'kir'], ['xodim', 'login'], ['pin', 'kir'], ['qaysi', 'biznes']],
    reply: () => ({
      text: "Xodim kirish oynasida **«Xodim»** bo'limini tanlab, rahbari bergan telefon raqami va PIN-kodni kiritadi. Raqam bir nechta biznesga bog'langan bo'lsa, **«Qaysi biznes?»** oynasida keraklisi tanlanadi. PIN-kod 5 marta ketma-ket xato kiritilsa, kirish 15 daqiqaga yopiladi — rahbar yangi PIN-kod bersa, darhol ochiladi.",
      articles: ['xodim-qanday-kiradi', 'pin-kod'],
    }),
  },
  {
    id: 'pin',
    when: [['pin'], ['pinkod'], ['pin', 'unut'], ['pin', 'yangila'], ['pin', 'almash']],
    reply: () => ({
      text: 'PIN-kodni almashtirish:',
      list: [
        "**Biznes egasi** — «Boshqaruv paneli» → «Xodimlar» → xodim → **«Ma'lumotlarni tahrirlash»** (yoki kabinetda «Xodimlar»).",
        "**Xodim o'zi** — «⋮» → «Sozlamalar» → «Xavfsizlik» → **«Kirish PIN-kodi»**.",
        'PIN-kod — 8 tadan 12 tagacha raqam; 12345678 kabi oson kodlar qabul qilinmaydi.',
      ],
      articles: ['pin-kod', 'parol-yoki-pin-unutildi'],
    }),
  },
  {
    id: 'parol',
    when: [['parol'], ['login', 'unut'], ['parol', 'unut'], ['parol', 'almash']],
    reply: () => ({
      text: `Parolni almashtirish: **«Boshqaruv paneli»** → **«Login va parol»**. Unutgan bo'lsangiz — CSCRM yordam xizmatiga Telegram yoki telefon (${SUPPORT_PHONE}) orqali murojaat qiling: biznes egasi ekaningiz tekshirilgach, kirish tiklanadi.`,
      articles: ['parol-yoki-pin-unutildi'],
      handoff: true,
    }),
  },
  {
    id: 'kira_olmayman',
    when: [['kira', 'olma'], ['kirolma'], ['kirmayapti'], ['kirish', 'muammo'], ['kirish', 'yopil'], ['vxod']],
    reply: () => ({
      text: "Xodim **«Xodim»** bo'limida telefon raqami va PIN-kod bilan, biznes egasi **«Boshqaruvchi»** bo'limida login va parol bilan kiradi. Qaysi biri sifatida kiryapsiz?",
      quick: ['Xodim sifatida kira olmayapman', 'Biznes egasi parolini unutdim'],
    }),
  },

  /* ---------------- Xodimlar ---------------- */
  {
    id: 'xodim_blok',
    when: [['xodim', 'blok'], ['ishdan', 'ket'], ['xodim', 'ochir'], ['xodim', 'chiqar'], ['xodim', 'yoqol']],
    reply: () => ({
      text: "**Bloklash** — xodim tizimdan darhol chiqariladi, keyin qayta faollashtirish mumkin. **O'chirish** — butunlay va ortga qaytarib bo'lmaydi. Ikkala holatda ham bajarilgan ish, kassa va hisobotlardagi ma'lumotlar saqlanadi. Ishdan ketgan xodimni avval bloklang.",
      articles: ['xodimni-bloklash-va-ochirish'],
    }),
  },
  {
    id: 'xodim_qoshish',
    when: [
      ['xodim', 'qosh'], ['ishchi', 'qosh'], ['xodim', 'yarat'], ['xodim', 'kirit'], ['yangi', 'xodim'],
      ['sotrudn'], ['xodim', 'ochish'],
    ],
    reply: () => ({
      text: "**«Boshqaruv paneli»** → **«Xodimlar»** → **«Xodim qo'shish»**. Uch qadam:",
      list: [
        "Ism, telefon raqami va PIN-kod (8–12 raqam).",
        "Bo'limlar va vakolatlar — lavozim andozasidan boshlash mumkin.",
        'Maosh turi — ixtiyoriy, keyin ham belgilanadi.',
      ],
      articles: ['xodim-qoshish', 'bolimlar-va-vakolatlar'],
      quick: ['Vakolatlar qanday beriladi?', 'Xodim qanday kiradi?'],
    }),
  },
  {
    id: 'vakolat',
    when: [['vakolat'], ['huquq'], ['ruxsat', 'xodim'], ['dostup'], ['bolim', 'ber'], ['lavozim']],
    reply: () => ({
      text: "Har bir xodimga faqat kerakli ish bo'limlari (Yangi, Yuvish, Qadoqlash, Yetgazma, Ombor) va qo'shimcha vakolatlar beriladi — berilmagani uning menyusida ko'rinmaydi. O'zgartirish: **«Xodimlar»** → xodim → **«Vakolatlarni o'zgartirish»** → **«Saqlash»**.",
      articles: ['bolimlar-va-vakolatlar', 'xodim-qoshish'],
    }),
  },

  /* ---------------- Buyurtmalar ---------------- */
  {
    id: 'buyurtma_tahrir',
    when: [
      ['buyurtma', 'ochir'], ['zakaz', 'ochir'], ['buyurtma', 'tahrir'], ['buyurtma', 'ozgar'], ['xato', 'buyurtma'],
      ['sana', 'ozgar'], ['izoh'],
    ],
    reply: () => ({
      text: "Buyurtmadagi amallar vakolatga bog'liq: mijoz ma'lumotlari va sana — **«Ma'lumotlarni tahrirlash»**, hajm va narx — **«O'lchash va narx»**, izoh — **«Izoh qoldirish»**, butunlay o'chirish — **«Buyurtmani o'chirish»**. O'chirilgan buyurtmani qaytarib bo'lmaydi.",
      articles: ['buyurtmani-tahrirlash-va-ochirish'],
    }),
  },
  {
    id: 'qongiroq',
    when: [['qongiroq'], ['mijoz', 'qidir'], ['buyurtma', 'top'], ['buyurtma', 'qidir'], ['zvon']],
    reply: () => ({
      text: "**«Yangi»** bo'limidagi qidiruvga mijoz raqamining oxirgi raqamlari yoki ismini yozing — buyurtma darhol chiqadi. **«Xodimlarga xabar»** tugmasi bilan mas'ul xodimlarga «Mijoz qo'ng'iroq qildi» xabarini yuborish mumkin. Kompyuterda buyurtmani kabinetning «Buyurtmalar» bo'limida ham topish mumkin.",
      articles: ['mijoz-qongiroq-qilsa', 'kabinetda-buyurtmalar'],
    }),
  },
  {
    id: 'buyurtma_yarat',
    when: [
      ['buyurtma', 'yarat'], ['buyurtma', 'qosh'], ['buyurtma', 'qabul'], ['buyurtma', 'kirit'], ['zakaz'],
      ['yangi', 'buyurtma'],
    ],
    reply: () => ({
      text: "**«Yangi»** bo'limida **«Yangi buyurtma»** tugmasini bosing:",
      list: [
        "Telefon raqami — doimiy mijozning ismi va manzili o'zi to'ldiriladi.",
        "Tur: **«Olib kelish»** (dastavchik olib keladi) yoki **«O'zi keldi»**.",
        "Xizmatlar — hajmi keyin sexda o'lchanishi mumkin.",
        "Kerak bo'lsa oldindan to'lov, izoh va topshirish sanasi.",
      ],
      articles: ['yangi-buyurtma', 'buyurtma-bosqichlari'],
    }),
  },
  {
    id: 'bosqich',
    when: [['bosqich'], ['holat'], ['status'], ['jarayon'], ['navbat']],
    reply: () => ({
      text: "Buyurtma yo'li: **Olib kelish → Yuvish → Qadoqlash → Tayyor → Topshirildi**. Xizmat holatlari: Navbatda, Yuvilmoqda, Qadoqlashda, Tayyor va Qayta yuvishda. Uzoq olib ketilmagan tayyor buyurtma Omborxonaga o'tadi.",
      articles: ['buyurtma-bosqichlari'],
    }),
  },
  {
    id: 'olchash',
    when: [
      ['olcha'], ['olchov'], ['metr'], ['kvadrat'], ['xizmat', 'narx'], ['narx', 'ozgar'], ['narx', 'belgila'],
      ['prays'], ['xizmat', 'qosh'],
    ],
    reply: () => ({
      text: "Xizmatlar **«Boshqaruv paneli»** → **«Xizmatlar va narxlar»** → **«Yangi xizmat»**da qo'shiladi: nomi, hisoblash usuli (m², metr, dona, kg yoki kichik/katta) va narxi. O'lchash **«Yuvish»** bo'limida **«O'lchash va narx»** vakolati bilan bajariladi — narx avtomatik hisoblanadi.",
      articles: ['olchash-va-narx', 'ishxonam-qoidalari'],
    }),
  },
  {
    id: 'qayta_yuvish',
    when: [['qayta', 'yuv'], ['brak'], ['sifat']],
    reply: () => ({
      text: "**«Qadoqlash»** bo'limida xizmatni oching, **«Qayta yuvish»** ni bosing va sababni yozing. Xizmatni avval yuvgan xodimning shu xizmat uchun olgan ishbayisi qaytarib olinadi; ishxona qoidalarida yoqilgan bo'lsa, jarima ham yoziladi.",
      articles: ['qayta-yuvish', 'maosh'],
    }),
  },
  {
    id: 'oldindan',
    when: [['oldindan'], ['avans', 'mijoz'], ['predoplat'], ['zaklad']],
    reply: () => ({
      text: "Oldindan to'lov **«Ishxonam qoidalari»**da yoqiladi va buyurtma yaratishda yoki mijozdan olib kelishda olinadi. Summa to'langan kunning tushumiga yoziladi, topshirishda esa faqat qolgan qismi so'raladi.",
      articles: ['oldindan-tolov'],
    }),
  },
  {
    id: 'topshirish',
    when: [
      ['mijoz', 'tol'], ['buyurtma', 'topshir'], ['topshir'], ['naqd'], ['skidka'], ['chegirma'],
      ['bolib', 'topshir'], ['yetkaz'], ['yetgaz'],
    ],
    reply: () => ({
      text: "Tayyor buyurtma **«Yetgazma»** → **«Tayyor»** ro'yxatidan **«Topshirish»** orqali beriladi: olingan summa va usul (**Naqd** yoki **Karta**) kiritiladi. Mijoz to'liq to'lamasa, farq **«Qarzga»** (ishxona qoidasida ruxsat bo'lsa) yoki **«Skidka»** (vakolat bo'lsa) qilib yoziladi.",
      articles: ['topshirish-tolov-va-qarz', 'qarzdorlar'],
    }),
  },
  {
    id: 'qarz',
    when: [['qarz'], ['nasiya'], ['dolg'], ['tolanma']],
    reply: () => ({
      text: "To'liq to'lanmagan buyurtmalar **«Boshqaruv paneli»** → **«Qarzdorlar»** ro'yxatida turadi. Mijoz to'laganda buyurtmadagi qarzni yoping — summa o'sha kunning tushumiga qo'shiladi. Qarzga topshirish uchun ishxona qoidalarida **«Qarzga topshirish»** yoqilgan bo'lishi kerak.",
      articles: ['qarzdorlar', 'topshirish-tolov-va-qarz'],
    }),
  },
  {
    id: 'ombor',
    when: [['ombor']],
    reply: () => ({
      text: "Tayyor buyurtma belgilangan muddatda olib ketilmasa, **Omborxona**ga o'tadi — necha kundan keyin o'tishi **«Ishxonam qoidalari»**da sozlanadi. **«Ombor»** bo'limi berilgan xodim bu buyurtmalarni ko'radi va topshiradi.",
      articles: ['buyurtma-bosqichlari', 'ishxonam-qoidalari'],
    }),
  },
  {
    id: 'qoidalar',
    when: [['qoida'], ['ishxona'], ['gps']],
    reply: () => ({
      text: "**«Boshqaruv paneli»** → **«Ishxonam qoidalari»** — biznes tartibi bir joyda: topshirish muddati, Omborxona, manzil, oldindan to'lov, qarzga va bo'lib topshirish, o'lchash talablari, qo'ldagi pul chegarasi va jarimalar. Qoidalarni faqat biznes egasi o'zgartiradi.",
      articles: ['ishxonam-qoidalari'],
    }),
  },

  /* ---------------- Moliya ---------------- */
  {
    id: 'kassa',
    when: [['kassa'], ['kassa', 'topshir'], ['inkass'], ['pul', 'topshir'], ['pul', 'qabul'], ['qolidagi', 'pul'], ['qoldiq']],
    reply: () => ({
      text: "Kassada pul naqd va karta bo'yicha alohida ko'rinadi. Xodim mijozdan olgan pul avval **uning qo'liga** yoziladi; kassada xodimni tanlab **«… so'mni qabul qilish»** bosilganda pul kassaga o'tadi. **«Kassa»** vakolatli xodim (kassir) ham pulni qabul qila oladi.",
      articles: ['kassa', 'chiqimlar'],
    }),
  },
  {
    id: 'chiqim',
    when: [['chiqim'], ['xarajat'], ['rasxod'], ['sarf'], ['benzin']],
    reply: () => ({
      text: "Chiqimlar **«Boshqaruv paneli»** → **«Chiqimlar»**da turkumlar bo'yicha yoziladi. Biznes egasining chiqimi kassadan ayiriladi; xodimniki — o'z qo'lidagi puldan (**«O'z pulidan chiqim»** vakolati bilan) yoki shaxsiy pulidan, kassaga tegmaydi.",
      articles: ['chiqimlar', 'kassa'],
    }),
  },
  {
    id: 'faoliyatim',
    when: [['faoliyat'], ['ish', 'haq'], ['qancha', 'ishla'], ['ulush']],
    reply: () => ({
      text: "Xodim o'z ishini **«Faoliyatim»** sahifasida ko'radi: bugungi va istalgan davrdagi ish, har buyurtmadan tushgan ulush va hisoblangan ish haqi. Biznes egasi **«Ishbayini xodimga ko'rsatish»** qoidasini o'chirsa, faqat bajarilgan ish ko'rinadi — summalarsiz.",
      articles: ['faoliyatim', 'maosh'],
    }),
  },
  {
    id: 'maosh',
    when: [['maosh'], ['oylik'], ['zarplat'], ['ishbay'], ['avans'], ['bonus'], ['jarima'], ['oy', 'yop']],
    reply: () => ({
      text: "Maosh turlari: **ishbayi**, **qat'iy oylik** yoki **aralash**. Ishbayi narxlari **«Boshqaruv paneli»** → **«Maosh sozlamasi»**da belgilanadi. Avans va oylik xodimning maosh sahifasida yoziladi va kassadan chiqim bo'ladi; oy oxirida oy yopiladi.",
      articles: ['maosh', 'faoliyatim'],
    }),
  },

  /* ---------------- Hisobotlar va kabinet ---------------- */
  {
    id: 'excel',
    when: [
      ['excel'], ['eksel'], ['pdf'], ['xlsx'], ['eksport'], ['chop', 'et'], ['pechat'], ['excel', 'hisobot'],
      ['excel', 'yukla'], ['hisobot', 'yukla'], ['hisobot', 'fayl'],
    ],
    reply: () => ({
      text: "Excel va PDF hisobotlar kabinetda olinadi:",
      list: [
        'cscrm.uz/kabinet → **«Hisobotlar»**.',
        'Davrni tanlang: kun, oraliq (62 kungacha) yoki oy.',
        "To'liq hisobot yoki kerakli bo'limni tanlab, **«Excel»** yoki **«PDF»** ni bosing.",
      ],
      articles: ['excel-va-pdf', 'kabinet'],
      quick: ['Kabinetga qanday kiraman?'],
    }),
  },
  {
    id: 'hisobot',
    when: [['hisobot'], ['otchet'], ['statist'], ['tushum'], ['daromad'], ['foyda']],
    reply: () => ({
      text: "Ilovada **«Boshqaruv paneli»** → **«Hisobotlar»** — tushum (naqd, karta, qarz, skidka), xizmatlar bo'yicha savdo, yuvilgan va qadoqlangan hajm, xodimlar faolligi — istalgan davr uchun. Excel va PDF fayllar — kompyuterdagi kabinetda.",
      articles: ['ilovadagi-hisobotlar', 'excel-va-pdf'],
    }),
  },
  {
    id: 'kabinet',
    when: [['kabinet'], ['kompyuter'], ['noutbuk'], ['brauzer'], ['veb', 'panel'], ['dashboard']],
    reply: () => ({
      text: "Kabinet — biznes egasi uchun kompyuterdagi boshqaruv. [cscrm.uz/kabinet](/kabinet) ni oching va ilovadagi **login va parol** bilan kiring: ko'rsatkichlar, buyurtmalar, kassa, xodimlar, maosh, hisobotlar va obuna — bir joyda.",
      articles: ['kabinet', 'kabinetda-buyurtmalar'],
      pages: [{ title: 'Kabinetga kirish', href: '/kabinet' }],
    }),
  },
  {
    id: 'mijozlar',
    when: [['mijozlar', 'baza'], ['mijoz', 'royxat'], ['mijozlar']],
    reply: () => ({
      text: "**«Boshqaruv paneli»** → **«Mijozlar»** — har bir mijozning buyurtmalari soni, summasi va qarzi. Xodimga bu ro'yxat **«Mijozlar bazasi»** vakolati bilan ochiladi.",
      articles: ['bolimlar-va-vakolatlar'],
    }),
  },

  /* ---------------- Ilova ---------------- */
  {
    id: 'bildirishnoma',
    when: [['bildirish'], ['push'], ['uvedoml'], ['notif'], ['xabar', 'kelma'], ['signal']],
    reply: () => ({
      text: "Telefon ekraniga CSCRM xabarlari (yangiliklar, eslatmalar, takliflar) va yangi versiya haqida xabar keladi; buyurtmalardagi o'zgarishlar ilovaning o'zida ko'rinadi.",
      list: [
        "**Android** — telefon sozlamalarida CSCRM bildirishnomalari yoqilganini va quvvatni tejash rejimi ilovani cheklamayotganini tekshiring.",
        "**iPhone** — CSCRM bosh ekranga qo'shilgan va iOS 16.4+ bo'lishi kerak; so'ng **«Sozlamalar»** → **«Bildirishnomalar»** → **«CSCRM xabarlari»**.",
      ],
      articles: ['bildirishnomalar', 'iphone-da-ishlatish'],
    }),
  },
  {
    id: 'qulf',
    when: [['qulf'], ['barmoq'], ['ilova', 'pin']],
    reply: () => ({
      text: "**«Sozlamalar»** → **«Xavfsizlik»** → **«Ilova qulfi»** yoqilsa, ilovani ochishda PIN-kod so'raladi. Android'da barmoq izi bilan ochishni ham yoqish mumkin (telefon qo'llasa). Bu PIN-kod faqat shu telefonda saqlanadi va tizimga kirish PIN-kodidan alohida.",
      articles: ['sozlamalar-qulf-va-korinish'],
    }),
  },
  {
    id: 'xavfsizlik',
    when: [['xavfsiz'], ['maxfiy'], ['himoya']],
    reply: () => ({
      text: "Ma'lumotlar serverda saqlanadi va har bir biznes faqat o'z ma'lumotini ko'radi. Xodim faqat unga berilgan bo'limlarni ko'radi, ilovani esa PIN-kod bilan qulflash mumkin.",
      articles: ['telefon-almashsa', 'sozlamalar-qulf-va-korinish'],
    }),
  },
  {
    id: 'yozuv',
    when: [['kirill'], ['lotin'], ['yozuv'], ['tungi'], ['qorongi'], ['dark'], ['mavzu'], ['shrift']],
    reply: () => ({
      text: "**«Sozlamalar»** → **«Yozuv»**: O'zbekcha (lotin) yoki Ўзбекча (kirill). **«Ko'rinish»**: Kunduzgi yoki Tungi rejim.",
      articles: ['sozlamalar-qulf-va-korinish'],
    }),
  },
  {
    id: 'telefon_almash',
    when: [
      ['telefon', 'almash'], ['telefon', 'yoqol'], ['yangi', 'telefon'], ['malumot', 'yoqol'], ['zaxira'], ['backup'],
      ['telefon', 'ogirl'],
    ],
    reply: () => ({
      text: "Ma'lumotlar telefonda emas, serverda saqlanadi — yangi telefonda o'sha login va parol (xodim — telefon raqami va PIN-kod) bilan kirish kifoya. Xodimning telefoni yo'qolsa, uni darhol bloklang; o'zingizniki yo'qolsa — boshqa qurilmadan parolni almashtiring.",
      articles: ['telefon-almashsa'],
    }),
  },
  {
    id: 'yangilash',
    when: [['yangila'], ['versiya'], ['obnovl'], ['update']],
    reply: () => ({
      text: "Yangi versiya chiqqanda ilova o'zi xabar beradi: qo'ng'iroq belgisi ostidagi **«Yangi versiya»** kartasida **«Yuklab olish»** ni bosing — Telegram'dagi CSCRM boti o'rnatish faylini yuboradi. Veb-versiya (work.cscrm.uz) esa o'zi yangilanadi.",
      articles: ['ilovani-yangilash'],
    }),
  },
  {
    id: 'video',
    when: [['video'], ['qollanma'], ['dars'], ['orgat']],
    reply: () => ({
      text: "Ilovadagi qo'ng'iroq belgisi ostida **«Qo'llanma videolari»** bo'limi bor — video Telegram'da ochiladi, ro'yxatda esa faqat sizning ishingizga tegishli videolar ko'rinadi. Shu yordam markazidagi maqolalar har bir bo'limni bosqichma-bosqich tushuntiradi.",
      articles: ['ilovani-yangilash', 'cscrm-qanday-ishlaydi'],
    }),
  },
  {
    id: 'internet',
    when: [['internet'], ['oflayn'], ['offline'], ['aloqa', 'uzil'], ['set', 'yoq']],
    reply: () => ({
      text: "Internet vaqtincha uzilsa, ilova ishlashda davom etadi: kiritilgan o'zgarishlar aloqa tiklanishi bilan serverga yuboriladi. Faol buyurtmalar qidiruvi internetsiz ham ishlaydi.",
      articles: ['cscrm-qanday-ishlaydi'],
    }),
  },
  {
    id: 'filial',
    when: [['filial'], ['nechta', 'sex'], ['tarmoq']],
    reply: () => ({
      text: "Har bir filial alohida biznes sifatida ro'yxatdan o'tkaziladi va alohida yuritiladi. Bitta xodim bir nechta filialda ishlasa, kirishda **«Qaysi biznes?»** oynasida keraklisini tanlaydi.",
      articles: ['biznesni-royxatdan-otkazish', 'xodim-qanday-kiradi'],
    }),
  },
  {
    id: 'imkoniyatlar',
    when: [['imkoniyat'], ['funksiya'], ['vozmojn'], ['nima', 'qila', 'ol']],
    reply: () => ({
      text: "CSCRM'da: buyurtmalar — qabuldan topshirishgacha, bo'limlar va vakolatlar, kassa va chiqimlar, maosh (ishbayi va oylik), qarzdorlar, hisobotlar, kompyuterdagi kabinet, Excel va PDF.",
      articles: ['cscrm-qanday-ishlaydi'],
      pages: [{ title: 'Imkoniyatlar sahifasi', href: '/imkoniyatlar' }],
    }),
  },
  {
    id: 'soha',
    when: [['gilam'], ['ximchist'], ['kimyoviy'], ['kir', 'yuv'], ['soha'], ['qaysi', 'biznes']],
    reply: () => ({
      text: "CSCRM gilam yuvish, kimyoviy tozalash, kir yuvish va shunga o'xshash xizmat bizneslari uchun: buyurtma qabul qilishdan topshirishgacha, kassa, xodimlar maoshi va hisobotlar.",
      articles: ['cscrm-qanday-ishlaydi'],
      pages: [
        { title: 'Gilam yuvish uchun', href: '/gilam-yuvish' },
        { title: 'Kimyoviy tozalash uchun', href: '/kimyoviy-tozalash' },
        { title: 'Kir yuvish uchun', href: '/kir-yuvish' },
      ],
    }),
  },
  {
    id: 'ishlamayapti',
    when: [['ishlamay'], ['xatolik'], ['oshibk'], ['muammo'], ['ochilmay'], ['qotib'], ['zavis']],
    reply: () => ({
      text: 'Quyidagilarni tekshiring:',
      list: [
        'Internet aloqasi bor-yo\'qligini — keyin ilovani qayta oching.',
        "Android ilova eski versiyada bo'lsa — [yangilang](maqola:ilovani-yangilash).",
        "Ilova to'lov oynasini ko'rsatsa — [obuna muddati tugagan](maqola:muddat-tugasa).",
      ],
      articles: ['ilovani-yangilash', 'muddat-tugasa'],
      quick: ["Operator bilan bog'lanish"],
    }),
  },

  /* Umumiy "to'lov" — aniqroq mavzu topilmasa, qaysi to'lov ekanini so'raydi.
     Ro'yxat oxirida: teng ballda yuqoridagi aniq mavzular yutadi. */
  {
    id: 'tolov_qaysi',
    when: [['tolov'], ['tola'], ['oplat']],
    reply: () => ({
      text: "Qaysi to'lov haqida so'rayapsiz?",
      quick: ["Obuna uchun to'lov", "Mijozdan to'lov olish", "Oldindan to'lov"],
    }),
  },

  /* ---------------- Aloqa va suhbat ---------------- */
  {
    id: 'aloqa',
    when: [
      ['aloqa'], ['operator'], ['odam', 'bilan'], ['boglan'], ['telegram'], ['murojaat'], ['support'],
      ['yordam', 'xizmat'], ['telefon', 'raqam', 'cscrm'],
    ],
    reply: () => ({
      text: `CSCRM yordam xizmati: Telegram — [@cscrm_uz](${branding.supportTelegram}), telefon — [${SUPPORT_PHONE}](tel:${SUPPORT_PHONE.replace(/\s/g, '')}). Savolingizni yozing, iloji bo'lsa ekran rasmini ham ilova qiling.`,
      handoff: true,
    }),
  },
  {
    id: 'bot',
    when: [['kimsan'], ['kim', 'san'], ['bot'], ['robot'], ['suniy'], ['chatgpt']],
    weak: true,
    reply: () => ({
      text: "Men CSCRM yordam markazining yordamchisiman: savollaringizga shu markazdagi tekshirilgan maqolalar asosida javob beraman. Javob topilmasa, yordam xizmati mutaxassisiga yo'naltiraman.",
      quick: STARTERS.slice(0, 4),
    }),
  },
  {
    id: 'rahmat',
    when: [['rahmat'], ['raxmat'], ['tashakkur'], ['spasib'], ['thank'], ['sps']],
    weak: true,
    reply: () => ({
      text: 'Arzimaydi! Yana savol bo\'lsa, bemalol yozing.',
    }),
  },
  {
    id: 'salom',
    when: [['salom'], ['assalom'], ['privet'], ['zdravst'], ['hello'], ['xayrli'], ['hayrli']],
    weak: true,
    reply: () => ({
      text: "Assalomu alaykum! Men CSCRM yordamchisiman. Ilova, kabinet, to'lov yoki sozlamalar bo'yicha savolingizni yozing.",
      quick: STARTERS,
    }),
  },
];

/* ------------------------------------------------------------------ */
/* Tanish                                                              */
/* ------------------------------------------------------------------ */

/**
 * Xabarda shu o'zak bilan boshlanadigan so'z bormi. Uzun (5+ harf)
 * o'zakda bitta xatoga ruxsat: harf tushib qolgan ("bildirshnoma"),
 * ortiqcha yoki almashgan bo'lsa ham tanilsin. So'z boshi uch xil
 * uzunlikda olinadi — tushib qolgan harf qolgan qismni surib yubormasin.
 */
function has(tokens: string[], stemText: string): boolean {
  const n = stemText.length;
  return tokens.some((t) => {
    if (t.startsWith(stemText)) return true;
    if (n < 5 || t.length < n - 1 || t[0] !== stemText[0]) return false;
    return [n - 1, n, n + 1].some((len) => len <= t.length && editDistance(t.slice(0, len), stemText, 1) <= 1);
  });
}

export function detectIntent(message: string): string | null {
  const tokens = foldWords(message);
  if (tokens.length === 0) return null;
  let best: { id: string; score: number } | null = null;
  for (const intent of INTENTS) {
    let score = 0;
    for (const set of intent.when) {
      if (set.every((s) => has(tokens, s))) score = Math.max(score, set.length);
    }
    if (score === 0) continue;
    if (intent.weak) score *= 0.5;
    // Teng ballda ro'yxatdagi birinchisi (aniqrog'i) qoladi.
    if (!best || score > best.score) best = { id: intent.id, score };
  }
  return best?.id ?? null;
}

function finish(intent: string, draft: Draft): BotReply {
  const links: BotLink[] = [];
  for (const slug of draft.articles ?? []) {
    const a = findArticle(slug);
    if (a) links.push({ title: a.title, href: articleHref(a) });
  }
  links.push(...(draft.pages ?? []));
  return {
    intent,
    text: draft.text,
    list: draft.list,
    links,
    quick: draft.quick ?? [],
    handoff: draft.handoff ?? false,
  };
}

export function answer(message: string): BotReply {
  const text = message.trim();
  const id = detectIntent(text);
  if (id) {
    const intent = INTENTS.find((i) => i.id === id)!;
    return finish(id, intent.reply());
  }

  // Tanish mavzu yo'q — maqolalardan qidiramiz (yumshoqroq talab bilan).
  const hits = search(text, { limit: 3, minCoverage: 0.5, kinds: ['article'] });
  if (hits.length > 0) {
    return {
      intent: 'search',
      text: "Shu maqolalarda javob bo'lishi mumkin:",
      links: hits.map((h) => ({ title: h.title, href: h.href })),
      quick: [],
      handoff: false,
    };
  }

  return {
    intent: 'unknown',
    text: "Kechirasiz, bu savolga tayyor javob topa olmadim. Savolni boshqacha yozib ko'ring yoki yordam xizmatiga murojaat qiling — mutaxassis javob beradi.",
    links: [],
    quick: STARTERS.slice(0, 4),
    handoff: true,
  };
}

/** Sinovlar uchun: barcha mavzular va ularning javoblari. */
export function allReplies(): BotReply[] {
  return INTENTS.map((i) => finish(i.id, i.reply()));
}

export const GREETING: BotReply = {
  intent: 'greeting',
  text: "Assalomu alaykum! Men CSCRM yordamchisiman — ilova, kabinet, to'lov va sozlamalar bo'yicha savolingizga yordam markazidagi maqolalar asosida javob beraman.",
  links: [],
  quick: STARTERS,
  handoff: false,
};
