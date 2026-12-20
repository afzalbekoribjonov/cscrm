/**
 * CSCRM Instagram reklamasi (9:16) — matn.
 *
 * Qarorlar (foydalanuvchi, 2026-12-20):
 *  - «Rasm saqlash» mahsulotda yo'q — reklamaga KIRMAYDI;
 *  - oxirgi kadrda: cscrm.uz va +998 94 108 09 16;
 *  - narx: oyiga 450 000 so'm (jonli API'dagi 1 oylik reja).
 *
 * `say` — ovozda aytiladigan shakl (CSCRM → «Si-es-si-er-em», raqamlar so'z bilan),
 * `caption` — ekrandagi yozuv bo'laklari: [ko'rinishi, aytilishi?]; `*so'z*` — ajratib ko'rsatiladi.
 * Aytilishi berilmasa — ko'rinishining o'zi (yulduzchalarsiz).
 */

export const NARRATOR = {
  provider: 'gemini',
  model: 'gemini-3.8-flash-tts',
  voice: 'Despina',
  style:
    'Energetic, warm and upbeat female voice for a social media advertisement. Confident, positive, smiling tone; ' +
    'lively but very clear, medium-fast pace, short natural pauses between sentences. Native Uzbek (Tashkent) pronunciation.',
};

/** Mijozlar qo'ng'irog'i (telefon ovozi) — har biri alohida yoziladi. */
export const CALLERS = [
  {
    id: 'c1',
    provider: 'gemini',
    model: 'gemini-3.8-flash-tts',
    voice: 'Achird',
    style: 'A slightly impatient male customer speaking on a phone call. Casual, natural, quick. Native Uzbek pronunciation.',
    text: "Alo! Gilamim qachon tayyor bo'ladi?",
  },
  {
    id: 'c2',
    provider: 'gemini',
    model: 'gemini-3.8-flash-tts',
    voice: 'Gacrux',
    style: 'A middle-aged female customer on a phone call, a little worried, natural and quick. Native Uzbek pronunciation.',
    text: 'Gilamlarimni qachon olib kelasizlar?',
  },
];

export const LINES = [
  {
    id: 'turn',
    text: 'Tanish holatmi? Endi hammasi oson!',
    caption: [['Tanish holatmi?'], ['Endi hammasi *oson!*', 'Endi hammasi oson!']],
  },
  {
    id: 'reveal',
    text: 'CSCRM — gilam yuvish biznesingiz uchun aqlli yordamchi.',
    caption: [['CSCRM', 'Si-es-si-er-em'], ['gilam yuvish biznesingiz uchun'], ['aqlli yordamchi']],
  },
  {
    id: 'journey',
    text: "Gilamni mijozning uyidan olib ketishdan, toza holda qaytarib berishgacha — har bir qadam nazoratda.",
    caption: [
      ['Mijozning *uyidan* olib ketishdan', 'Gilamni mijozning uyidan olib ketishdan'],
      ['*toza holda* qaytarib berishgacha', 'toza holda qaytarib berishgacha'],
      ['har bir qadam *nazoratda*', 'har bir qadam nazoratda'],
    ],
  },
  {
    id: 'status',
    text: "Qaysi gilam yuvilyapti, qaysi biri tayyor, qaysi biri yo'lda — hammasi telefoningizda.",
    caption: [
      ['Qaysi gilam *yuvilyapti*', 'Qaysi gilam yuvilyapti'],
      ['qaysi biri *tayyor*', 'qaysi biri tayyor'],
      ["qaysi biri *yo'lda* —", "qaysi biri yo'lda"],
      ['hammasi *telefoningizda*', 'hammasi telefoningizda'],
    ],
  },
  {
    id: 'call',
    text: "Mijoz qo'ng'iroq qilsa — buyurtmasini bir zumda topasiz.",
    caption: [["Mijoz qo'ng'iroq qilsa —"], ['buyurtmasini *bir zumda* topasiz', 'buyurtmasini bir zumda topasiz']],
  },
  {
    id: 'pay',
    text: "Xodimlar maoshi esa ishbay: kim qancha ishlasa, shuncha oladi. Hisob-kitobni ilovaning o'zi qiladi.",
    caption: [
      ['Xodimlar maoshi esa'],
      ['*ishbay*', 'ishbay'],
      ['kim qancha ishlasa,'],
      ['*shuncha* oladi', 'shuncha oladi'],
      ["Hisob-kitobni ilovaning *o'zi* qiladi", "Hisob-kitobni ilovaning o'zi qiladi"],
    ],
  },
  {
    id: 'unlimited',
    text: 'Xodimlar ham, buyurtmalar ham — cheksiz!',
    caption: [['Xodimlar ham,'], ['buyurtmalar ham —'], ['cheksiz!']],
  },
  {
    id: 'price',
    text: "Bularning barchasi — oyiga atigi to'rt yuz ellik ming so'm!",
    say: "Bularning barchasi — oyiga atigi to'rt yuz ellik ming so'm!",
    caption: [['Bularning barchasi —'], ['oyiga atigi'], ["450 000 so'm", "to'rt yuz ellik ming so'm"]],
  },
  {
    id: 'outro',
    text: 'CSCRM bilan biznesingiz tartibda, siz esa xotirjam!',
    caption: [['CSCRM bilan', 'Si-es-si-er-em bilan'], ['biznesingiz *tartibda*,', 'biznesingiz tartibda'], ['siz esa *xotirjam!*', 'siz esa xotirjam']],
  },
];

export const CONTACT = {
  site: 'cscrm.uz',
  phone: '+998 94 108 09 16',
  price: "450 000 so'm",
};
