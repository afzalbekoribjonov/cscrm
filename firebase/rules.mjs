/**
 * `database.rules.json` MANBASI.
 *
 * Nega generator: "biznes a'zosi" sharti o'ndan ortiq joyda takrorlanadi.
 * JSON'da uni qo'lda nusxalash — bir joyda tuzatib, boshqasida unutish
 * degani. Bu yerda shartlar BIR MARTA yoziladi.
 *
 *   node firebase/rules.mjs           — ikkala JSON'ni qayta yozadi
 *   node firebase/rules.mjs --check   — ular manba bilan mosligini tekshiradi
 *   npm test (firebase/ ichida)       — qoidalarni emulatorda sinaydi
 *
 * JSON'larni QO'LDA TAHRIRLAMANG — o'zgarish shu faylda qilinadi.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const T = "root.child('tenants').child($tenantId)";
const EMP = `${T}.child('employees').child(auth.token.employeeId)`;

/** Biznes a'zosi: ega YOKI mavjud va bloklanmagan xodim. */
export const MEMBER =
  'auth != null && auth.token.tenantId === $tenantId && ' +
  `(auth.token.role === 'owner' || (${EMP}.exists() && ${EMP}.child('active').val() !== false))`;

export const OWNER =
  "auth != null && auth.token.tenantId === $tenantId && auth.token.role === 'owner'";

/** To'xtatilgan biznes o'qiy oladi, lekin yoza olmaydi. */
export const NOT_SUSPENDED = `${T}.child('license').child('suspended').val() !== true`;

/*
 * OBUNA MUDDATI (2026-12-14). Muddati o'tgan biznes ham o'qiy oladi,
 * lekin yoza olmaydi — ilova qulfini chetlab o'tgan (o'zgartirilgan
 * ilova yoki to'g'ridan-to'g'ri so'rov) holatga qarshi.
 *
 * Qoida backenddagi `evaluate()` (services/license.ts) bilan bir xil,
 * IKKI farq bilan:
 *  * qo'shimcha kunlar (`plans.json` → `grace`) shu yerga yoziladi —
 *    o'zgarsa `node firebase/rules.mjs` qayta yig'iladi;
 *  * yana WRITE_TOLERANCE_MS (24 soat): telefon oflayn paytida, muddat
 *    TUGAMASDAN yozilgan buyurtmalar internet qaytganda ham saqlanadi.
 *    Ilova o'zi esa muddat tugagan lahzadan qulflanadi.
 *
 * Faqat yozuv ANIQ "muddati o'tgan" desa to'siladi: litsenziya yo'q yoki
 * sana raqam emas (eski/buzilgan yozuv) — to'smaymiz; bunday holatni
 * ilova serverdan olgan imzoli javob orqali hal qiladi.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
export const WRITE_TOLERANCE_MS = DAY_MS;
const PLANS = JSON.parse(readFileSync(new URL('../backend/src/data/plans.json', import.meta.url), 'utf8'));
const graceMs = (days) => {
  if (!Number.isInteger(days) || days < 0) throw new Error(`plans.json: grace noto'g'ri (${days})`);
  return days * DAY_MS;
};
export const SUB_GRACE_MS = graceMs(PLANS.grace.days);
export const FEE_GRACE_MS = graceMs(PLANS.grace.lifetimeAnnualFeeDays);

const L = `${T}.child('license')`;
const KIND = `${L}.child('kind').val()`;
const EXPIRES = `${L}.child('expiresAt')`;
const FEE_AT = `${L}.child('nextAnnualFeeAt')`;

/** Sinov — qo'shimcha kunsiz; obuna — `grace.days`; bir umrlik — yillik to'lov sanasi. */
const EXPIRED = [
  `(${KIND} === 'lifetime' && ${FEE_AT}.isNumber() && now > ${FEE_AT}.val() + ${FEE_GRACE_MS + WRITE_TOLERANCE_MS})`,
  SUB_GRACE_MS === 0
    ? `(${KIND} !== 'lifetime' && ${EXPIRES}.isNumber() && now > ${EXPIRES}.val() + ${WRITE_TOLERANCE_MS})`
    : `(${KIND} === 'trial' && ${EXPIRES}.isNumber() && now > ${EXPIRES}.val() + ${WRITE_TOLERANCE_MS}) || ` +
      `(${KIND} !== 'trial' && ${KIND} !== 'lifetime' && ${EXPIRES}.isNumber() && now > ${EXPIRES}.val() + ${SUB_GRACE_MS + WRITE_TOLERANCE_MS})`,
].join(' || ');

export const NOT_EXPIRED = `!(${EXPIRED})`;

/** Biznes ma'lumotini YOZISH sharti: to'xtatilmagan va muddati o'tmagan. */
export const CAN_WRITE = `${NOT_SUSPENDED} && ${NOT_EXPIRED}`;

/** Pul summasi: manfiy emas, aqlga sig'adigan chegara ichida. */
const MONEY = 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 1000000000';

/** O'lchov birligi kaliti (ilovadagi `MeasureUnit.key`). */
const UNIT_KEY =
  "($unit === 'm2' || $unit === 'metr' || $unit === 'kg' || $unit === 'dona' || $unit === 'kichik' || $unit === 'katta')";

/** Xizmat bo'yicha yig'indida o'lchanmagan xizmat ham sanaladi (`none`). */
const UNIT_OR_NONE =
  "($unit === 'm2' || $unit === 'metr' || $unit === 'kg' || $unit === 'dona' || $unit === 'kichik' || $unit === 'katta' || $unit === 'none')";

/** O'z yozuvi: xodim tokenidagi `employeeId` shu kalitga teng. */
const SELF = 'auth != null && auth.token.tenantId === $tenantId && auth.token.employeeId === $employeeId';

/** Joriy xodimning qo'shimcha vakolati (`employees/{e}/permissions/{key}`). */
const PERM = (key) => `${EMP}.child('permissions').child('${key}').val() === true`;

/**
 * KASSIR (2026-12-10): `kassa` vakolati berilgan FAOL xodim. Kassani
 * (qoldiq va jurnal) ko'radi va xodimlar qo'lidagi pulni kassaga qabul
 * qiladi. Boshqa kassa amallari (kirim, chiqim, maosh) — faqat EGA.
 */
const CASHIER =
  "auth != null && auth.token.tenantId === $tenantId && auth.token.role !== 'owner' && " +
  `${EMP}.exists() && ${EMP}.child('active').val() !== false && ${PERM('kassa')}`;

const NUM = { '.validate': 'newData.isNumber()' };

/**
 * Kassir yozuvi (2026-12-10) — faqat PULNI QABUL QILISH yo'nalishida:
 * kassa faqat OSHADI, boshqa xodim qo'lidagi pul faqat KAMAYADI. Kassani
 * kamaytirish, o'chirish yoki qo'ldagi pulni oshirish — faqat EGA.
 * Ruxsat faqat barg (naqd/karta) darajasida: yuqoriroqdan butun tugunni
 * o'chirib yoki almashtirib bo'lmaydi.
 */
const CASHIER_KASSA_IN = {
  '.write': `${CAN_WRITE} && (${CASHIER}) && newData.isNumber() && ((data.exists() && newData.val() >= data.val()) || (!data.exists() && newData.val() >= 0))`,
  '.validate': 'newData.isNumber()',
};
const CASHIER_HAND_OUT = {
  '.write': `${CAN_WRITE} && (${CASHIER}) && newData.isNumber() && ((data.exists() && newData.val() <= data.val()) || (!data.exists() && newData.val() <= 0))`,
  '.validate': 'newData.isNumber()',
};
const str = (max) => ({ '.validate': `newData.isString() && newData.val().length <= ${max}` });
const METHOD = { '.validate': "newData.val() === 'naqd' || newData.val() === 'karta'" };

/** Xizmat (mahsulot) bo'yicha yig'indi: xizmat → birlik → soni, hajm, summa, ishbayi. */
const PRODUCT_TALLY = {
  $productId: {
    $unit: {
      '.validate': UNIT_OR_NONE,
      n: NUM,
      q: NUM,
      s: NUM,
      p: NUM,
      $other: { '.validate': false },
    },
  },
};

/** Bitta xodimning kunlik yoki oylik ish yig'indisi (maydonlar qat'iy). */
const WORK_TALLY_FIELDS = {
  name: { '.validate': 'newData.isString() && newData.val().length <= 120' },
  wash: { $unit: { '.validate': `newData.isNumber() && ${UNIT_KEY}` } },
  pack: { $unit: { '.validate': `newData.isNumber() && ${UNIT_KEY}` } },
  ...Object.fromEntries(
    ['washN', 'washPay', 'packN', 'packPay', 'deliverN', 'deliverSum', 'deliverPay',
      'createN', 'createPay', 'dispatchN', 'dispatchSum', 'dispatchPay', 'rewashN', 'rewashPay',
      'pickupN', 'pickupSum', 'pickupPay', 'rewashFine']
      .map((k) => [k, NUM]),
  ),
  wp: PRODUCT_TALLY,
  pp: PRODUCT_TALLY,
  rp: PRODUCT_TALLY,
  $other: { '.validate': false },
};

/** Kassa harakati turlari. */
const MOVE_KINDS = ['collect', 'accept', 'income', 'withdraw', 'expense', 'expense_back', 'salary', 'salary_back'];

const backendOnly = (note, extra = {}) => ({
  '//': note,
  '.read': false,
  '.write': false,
  ...extra,
});

export const rules = {
  '//': [
    "CSCRM Realtime Database xavfsizlik qoidalari — KO'P IJARACHILI.",
    "MANBA: firebase/rules.mjs — bu faylni qo'lda tahrirlamang.",
    '',
    "ASOSIY G'OYA: har bir biznes = bitta `tenant`. Foydalanuvchi FAQAT o'z",
    "tenant'ining ma'lumotini ko'radi (`auth.token.tenantId` — uni faqat",
    "backend (Admin SDK) qo'ya oladi).",
    '',
    "A'ZO = ega YOKI mavjud va bloklanmagan xodim. Token da'vosining o'zi",
    "yetarli emas: o'chirilgan xodimning telefonidagi token yangilanishda",
    "davom etadi. `active !== false` — eski yozuvlarda maydon bo'lmasligi mumkin.",
    '',
    "MEROS QOIDASI: ota tugunda berilgan ruxsat bolalarga o'tadi va bola",
    "darajasida BEKOR QILIB BO'LMAYDI. Shu sababli yozish ruxsati ro'yxat",
    'tugunida emas, har bir YOZUV darajasida (`$orderId` va h.k.) beriladi.',
    '',
    "TO'XTATILGAN (`license/suspended`) yoki MUDDATI O'TGAN biznes o'qiy oladi,",
    "yoza olmaydi (2026-12-14). Muddat backenddagi `evaluate()` bilan bir xil,",
    "ustiga 24 soat: oflayn telefonda muddat tugamasdan yozilgan ma'lumot",
    "internet qaytganda ham saqlanadi. Litsenziya yo'q yoki sana raqam bo'lmasa",
    "— to'smaymiz (buni ilova serverning imzoli javobi orqali hal qiladi).",
  ],

  rules: {
    '.read': false,
    '.write': false,

    super_admins: {
      $uid: { '.read': 'auth != null && auth.uid === $uid', '.write': false },
    },

    admin_logins: {
      // Biznes o'chirilganda uning loginini topish uchun (faqat backend).
      '.indexOn': ['tenantId'],
      $login: { '.read': false, '.write': false },
    },

    employee_phone_index: backendOnly(
      "Telefon -> tenant xaritasi. Ochiq bo'lsa, barcha xodim raqamlarini yig'ib olish mumkin bo'lardi.",
    ),

    employee_secrets: backendOnly(
      "Xodimlarning PIN hashlari. Avval xodim yozuvi ichida `.read: false` bilan turardi — lekin ota `employees` ochiq bo'lgani uchun bu ishlamasdi (meros qoidasi). Endi alohida, mijozga butunlay berk tugunda.",
    ),

    user_tenants: {
      $uid: { '.read': 'auth != null && auth.uid === $uid', '.write': false },
    },

    tenant_directory: backendOnly("Bizneslar ID'lari — super-admin paneli uchun."),

    pending_payments: backendOnly("Ko'rib chiqilmagan to'lov so'rovlari navbati.", {
      '.indexOn': ['tenantId'],
    }),

    broadcasts: backendOnly(
      "CSCRM xabarlari. Ilova ularni `/license/messages` orqali oladi — u yerda ichki maydonlar (yuborgan admin UID'i) olib tashlanadi. Ilova bu tugunni hech qachon to'g'ridan-to'g'ri o'qimagan.",
      { '.indexOn': ['createdAt'] },
    ),

    push_tokens: backendOnly('Qurilma FCM tokenlari.', { '.indexOn': ['tenantId'] }),
    web_push_subs: backendOnly(
      "Veb-push obunalari (iPhone'dagi veb-ilova, 2026-12-14): brauzer manzili va shifrlash kalitlari. Faqat backend yozadi va yuboradi.",
    ),

    telegram: backendOnly(
      "Telegram bot: qo'llanma videolari va APK versiyalari (`file_id`), bot boshqaruvchilari, bir martalik bog'lash kodlari. Ilova bularni `/license/messages` orqali — faqat havola ko'rinishida oladi. Bog'lash kodi bilan bot boshqaruvchisi bo'lish mumkin, shuning uchun mijozga BUTUNLAY berk.",
    ),

    tenant_archive: backendOnly(
      "Arxivdagi bizneslar: qachon, kim, nega, qachon o'chiriladi. Mijozga BUTUNLAY berk — arxivlangan biznes buni 'to'xtatilgan' holat orqali ko'radi.",
    ),

    admin_audit: backendOnly(
      "Admin amallari jurnali (kim, nima, qachon). Mijozga BUTUNLAY berk; parol va tokenlar bu yerga hech qachon yozilmaydi.",
      { '.indexOn': ['at', 'tenantId'] },
    ),
    admin_roles: backendOnly(
      "Panel rollari va ularning vakolatlari. Faqat server o'qiydi va yozadi — mijoz o'ziga rol bera olmasligi kerak.",
    ),
    admin_members: backendOnly("Panel xodimlari (uid → rol). Faqat server."),
    plan_prices: backendOnly('Reja narxlari. Ilova ularni `/license/plans` orqali oladi.'),
    site_settings: backendOnly('Websayt sozlamalari.'),
    payments_log: backendOnly("Tasdiqlangan to'lovlar — daromad statistikasi.", {
      '.indexOn': ['at'],
    }),

    tenants: {
      $tenantId: {
        profile: {
          '//': "Mijoz YOZA OLMAYDI. `ownerUid` ni mijoz o'zgartira olishi hisobni egallash zanjiriga yo'l ochardi. Ilova profilga hech qachon yozmagan; tahrirlash backend orqali.",
          '.read': MEMBER,
          '.write': false,
        },

        license: { '.read': MEMBER, '.write': false },
        members: { '.read': MEMBER, '.write': false },

        employees: {
          '.read': MEMBER,
          '.write': `${OWNER} && ${CAN_WRITE}`,
          '.indexOn': ['phone', 'active'],
          $employeeId: {
            '//': "Xodim O'Z yozuvini bloklangan bo'lsa ham o'qiy oladi: ilova shu yozuvni kuzatib, `active: false` ni ko'rgach xodimni toza chiqarib yuboradi.",
            '.read':
              'auth != null && auth.token.tenantId === $tenantId && auth.token.employeeId === $employeeId',
          },
        },

        products: { '.read': MEMBER, '.write': `${OWNER} && ${CAN_WRITE}` },

        counters: {
          '.read': MEMBER,
          $counter: {
            '//': "Faqat O'SADI va o'chirilmaydi — aks holda keyingi buyurtma mavjud buyurtma raqamini olib, uning ustidan yozilardi. `!data.isNumber()` — eski matnli qiymatni ilova o'zi tuzatadi.",
            '.write': `${MEMBER} && ${CAN_WRITE} && newData.exists()`,
            '.validate':
              'newData.isNumber() && (!data.exists() || !data.isNumber() || newData.val() > data.val())',
          },
        },

        orders: {
          '//': "Yozish har bir BUYURTMA darajasida: butun ro'yxatni bitta so'rov bilan o'chirib bo'lmaydi. `customerPhone` indeksi — yangi buyurtmada doimiy mijozni telefon bo'yicha topish uchun (bitta yozuv so'raladi; indekssiz bunday so'rov butun ro'yxatni yuklardi).",
          '.read': MEMBER,
          '.indexOn': ['active', 'status', 'createdAt', 'deliveredAt', 'createdBy', 'debtAmount', 'customerPhone', 'pickedUpAt'],
          $orderId: { '.write': `${MEMBER} && ${CAN_WRITE}` },
        },

        settings: {
          '//': "Biznes sozlamalari (\"Ilova qonuniyatlari\" — `policies`). Hamma a'zo O'QIYDI (xodim ilovasi qoidaga amal qiladi), faqat EGA yozadi. Kalitlar ro'yxati qat'iy — boshqa narsa yozilmaydi.",
          '.read': MEMBER,
          '.write': `${OWNER} && ${CAN_WRITE}`,
          policies: {
            '.validate': 'newData.hasChildren()',
            deadlineDays: { '.validate': 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 30' },
            warehouseDays: { '.validate': 'newData.isNumber() && newData.val() >= 3 && newData.val() <= 90' },
            deadlineRequired: { '.validate': 'newData.isBoolean()' },
            addressRequired: { '.validate': 'newData.isBoolean()' },
            pickupGpsRequired: { '.validate': 'newData.isBoolean()' },
            debtAllowed: { '.validate': 'newData.isBoolean()' },
            measureBeforeWash: { '.validate': 'newData.isBoolean()' },
            measureBeforePackaging: { '.validate': 'newData.isBoolean()' },
            rewashReasonRequired: { '.validate': 'newData.isBoolean()' },
            partialHandoverEnabled: { '.validate': 'newData.isBoolean()' },
            warehouseEnabled: { '.validate': 'newData.isBoolean()' },
            '//': "2026-12-10: oldindan to'lov, qo'ldagi pul chegarasi, ishbayini xodimga ko'rsatish, qayta yuvish jarimasi.",
            prepaymentEnabled: { '.validate': 'newData.isBoolean()' },
            handLimitEnabled: { '.validate': 'newData.isBoolean()' },
            handLimit: { '.validate': MONEY },
            showPiecePay: { '.validate': 'newData.isBoolean()' },
            rewashFineEnabled: { '.validate': 'newData.isBoolean()' },
            rewashFine: { '.validate': MONEY },
            $other: { '.validate': false },
          },
          expense_categories: {
            '//': "Chiqim turkumlari (2026-12). Bo'sh bo'lsa ilova standart ro'yxatni ko'rsatadi.",
            $categoryId: {
              '.validate': "newData.hasChildren(['name'])",
              name: { '.validate': 'newData.isString() && newData.val().length > 0 && newData.val().length <= 60' },
              sort: NUM,
              $other: { '.validate': false },
            },
          },
          $other: { '.validate': false },
        },

        expenses: {
          '.read': MEMBER,
          '.indexOn': ['spentAt'],
          $expenseId: { '.write': `${MEMBER} && ${CAN_WRITE}` },
        },

        order_history: {
          '//': "O'zgarishlar jurnali — FAQAT QO'SHILADI. Mavjud yozuvni o'zgartirib yoki o'chirib bo'lmaydi. Ilova har doim yangi (push) kalitga yozadi.",
          '.read': MEMBER,
          '.indexOn': ['orderId', 'at'],
          $entryId: { '.write': `${MEMBER} && ${CAN_WRITE} && !data.exists()` },
        },

        payments: { '.read': MEMBER, '.write': false },
        payment_requests: { '.read': MEMBER, '.write': false },

        // ================= MAOSH (2026-11-20) =================
        payroll_rates: {
          '//': "Ishbayi narxlari va ulushlar. Hamma a'zo O'QIYDI — xodimning telefoni ish bajarilgan paytda shu narx bilan hisoblaydi. Faqat EGA yozadi. Kalitlar va chegaralar qat'iy.",
          '.read': MEMBER,
          '.write': `${OWNER} && ${CAN_WRITE}`,
          '.validate': 'newData.hasChildren()',
          products: {
            $productId: {
              wash: { '.validate': MONEY },
              pack: { '.validate': MONEY },
              washSmall: { '.validate': MONEY },
              washLarge: { '.validate': MONEY },
              packSmall: { '.validate': MONEY },
              packLarge: { '.validate': MONEY },
              noPack: { '.validate': 'newData.isBoolean()' },
              $other: { '.validate': false },
            },
          },
          courierPct: { '.validate': 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 50' },
          pickupPct: { '.validate': 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 50' },
          dispatcherMode: { '.validate': "newData.val() === 'percent' || newData.val() === 'fixed'" },
          dispatcherValue: { '.validate': MONEY },
          updatedAt: { '.validate': 'newData.isNumber()' },
          $other: { '.validate': false },
        },

        payroll_staff: {
          '//': "Har bir xodimning maosh turi va oyligi. FAQAT EGA o'qiydi va yozadi — xodimlar bir-birining oyligini ko'rmaydi.",
          '.read': OWNER,
          $employeeId: {
            '//': "Xodim O'Z maosh turini o'qiydi — \"Faoliyatim\"da hisoblanayotgan maoshini ko'rishi uchun.",
            '.read': SELF,
            '.write': `${OWNER} && ${CAN_WRITE}`,
            '.validate': "newData.hasChildren(['type'])",
            type: { '.validate': "newData.val() === 'piece' || newData.val() === 'fixed' || newData.val() === 'mixed'" },
            monthly: { '.validate': MONEY },
            pieces: {
              $kind: { '.validate': "newData.isBoolean() && ($kind === 'wash' || $kind === 'pack' || $kind === 'courier' || $kind === 'dispatch')" },
            },
            updatedAt: { '.validate': 'newData.isNumber()' },
            $other: { '.validate': false },
          },
        },

        payroll_payments: {
          '//': "Avans va oylik to'lovlari. FAQAT EGA. `month` indeksi — bir oyning to'lovlari bitta so'rov bilan.",
          '.read': OWNER,
          '.indexOn': ['month'],
          $paymentId: {
            '.write': `${OWNER} && ${CAN_WRITE}`,
            '.validate': "newData.hasChildren(['employeeId', 'amount', 'kind', 'month', 'at'])",
            employeeId: { '.validate': 'newData.isString() && newData.val().length > 0 && newData.val().length <= 128' },
            amount: { '.validate': 'newData.isNumber() && newData.val() > 0 && newData.val() <= 1000000000' },
            kind: { '.validate': "newData.val() === 'advance' || newData.val() === 'salary'" },
            month: { '.validate': 'newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}$/)' },
            at: { '.validate': 'newData.isNumber()' },
            note: { '.validate': 'newData.isString() && newData.val().length <= 300' },
            byName: { '.validate': 'newData.isString() && newData.val().length <= 120' },
            method: METHOD,
            $other: { '.validate': false },
          },
        },

        work_days: {
          '//': "Bajarilgan ish — kunlik YIG'INDI (`ServerValue.increment`): kun (yyyymmdd) → xodim → hajm, soni, ishbayi, xizmatlar bo'yicha (`wp` yuvish, `pp` qadoqlash, `rp` qayta yuvish). Ishni bajargan a'zoning telefoni yozadi; o'qish — EGA, xodim esa faqat O'ZINIKINI (Faoliyatim). Maydonlar qat'iy.",
          '.read': OWNER,
          $day: {
            $employeeId: {
              '.read': SELF,
              '.write': `${MEMBER} && ${CAN_WRITE} && $day.matches(/^[0-9]{8}$/)`,
              ...WORK_TALLY_FIELDS,
            },
          },
        },

        work_months: {
          '//': "work_days ning OYLIK nusxasi (yyyymm) — oylik hisob BITTA o'qish bilan (31 kun o'rniga). Aynan bir xil yozuv bilan birga yoziladi.",
          '.read': OWNER,
          $month: {
            $employeeId: {
              '.read': SELF,
              '.write': `${MEMBER} && ${CAN_WRITE} && $month.matches(/^[0-9]{6}$/)`,
              ...WORK_TALLY_FIELDS,
            },
          },
        },

        payroll_adjustments: {
          '//': "Bonus, mukofot (oylikka qo'shiladi) va jarima (ayiriladi). Pul harakati EMAS — kassaga tegmaydi. FAQAT EGA.",
          '.read': OWNER,
          '.indexOn': ['month'],
          $adjustmentId: {
            '.write': `${OWNER} && ${CAN_WRITE}`,
            '.validate': "newData.hasChildren(['employeeId', 'amount', 'kind', 'month', 'at'])",
            employeeId: { '.validate': 'newData.isString() && newData.val().length > 0 && newData.val().length <= 128' },
            amount: { '.validate': 'newData.isNumber() && newData.val() > 0 && newData.val() <= 1000000000' },
            kind: { '.validate': "newData.val() === 'bonus' || newData.val() === 'reward' || newData.val() === 'fine'" },
            month: { '.validate': 'newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}$/)' },
            at: NUM,
            note: str(300),
            byName: str(120),
            $other: { '.validate': false },
          },
        },

        payroll_closed: {
          '//': "Yopilgan oylar: oy (yyyy-mm) → xodim → yopilgan paytdagi hisob. Yopilgan oy kalendarda yashil. FAQAT EGA.",
          '.read': OWNER,
          $month: {
            '.validate': '$month.matches(/^[0-9]{4}-[0-9]{2}$/)',
            $employeeId: {
              '.write': `${OWNER} && ${CAN_WRITE}`,
              '.validate': "newData.hasChildren(['at', 'accrued', 'paid'])",
              at: NUM,
              accrued: NUM,
              paid: NUM,
              byName: str(120),
              $other: { '.validate': false },
            },
          },
        },

        payroll_self: {
          '//': "Xodimga ko'rinadigan oylik xulosasi (avans, bonus, jarima, yopilganmi). Ega to'lov bilan BIRGA yozadi; xodim faqat o'zinikini o'qiydi.",
          '.read': OWNER,
          $employeeId: {
            '.read': SELF,
            '.write': `${OWNER} && ${CAN_WRITE}`,
            $month: {
              '.validate': '$month.matches(/^[0-9]{4}-[0-9]{2}$/)',
              advance: NUM,
              salary: NUM,
              bonus: NUM,
              reward: NUM,
              fine: NUM,
              closedAt: NUM,
              $other: { '.validate': false },
            },
          },
        },

        cash_balance: {
          '//': "Kassa va xodimlar qo'lidagi pul — JORIY qoldiq (`ServerValue.increment`). Har bir o'zgarish `cash_moves` dagi yozuv bilan BITTA update'da. Kassani EGA va KASSIR (pulni qabul qilganda) o'zgartiradi; xodim o'z qo'lidagi pulni (olgan to'lovi, o'z pulidan chiqim) o'zgartiradi va faqat o'zinikini o'qiydi.",
          '.read': `${OWNER} || (${CASHIER})`,
          kassa: {
            '.write': `${OWNER} && ${CAN_WRITE}`,
            naqd: CASHIER_KASSA_IN,
            karta: CASHIER_KASSA_IN,
            $other: { '.validate': false },
          },
          hand: {
            $employeeId: {
              '.read': SELF,
              '.write': `${CAN_WRITE} && (${OWNER} || (${MEMBER} && auth.token.employeeId === $employeeId))`,
              naqd: CASHIER_HAND_OUT,
              karta: CASHIER_HAND_OUT,
              name: { ...str(120), '.write': `${CAN_WRITE} && (${CASHIER}) && newData.isString()` },
              $other: { '.validate': false },
            },
          },
          $other: { '.validate': false },
        },

        cash_moves: {
          '//': "Kassa jurnali — FAQAT QO'SHILADI. Xodim faqat O'Z nomidan va faqat ikki turdagi yozuv qo'sha oladi: olgan to'lovi (`collect`) va o'z qo'lidagi puldan chiqim (`expense`/`expense_back`, `source: hand` — `hand_expense` vakolati bilan). KASSIR (`kassa` vakolati) jurnalni o'qiydi va pulni kassaga qabul qiladi (`accept`). Qolgani (kirim, chiqim, maosh) — EGA.",
          '.read': `${OWNER} || (${CASHIER})`,
          '.indexOn': ['at', 'employeeId'],
          $moveId: {
            '.write': `${MEMBER} && ${CAN_WRITE} && !data.exists() && (${OWNER} || (newData.child('employeeId').val() === auth.token.employeeId && (newData.child('kind').val() === 'collect' || ((newData.child('kind').val() === 'expense' || newData.child('kind').val() === 'expense_back') && newData.child('source').val() === 'hand' && ${PERM('hand_expense')}))) || ((${CASHIER}) && newData.child('kind').val() === 'accept'))`,
            '.validate': "newData.hasChildren(['at', 'kind', 'amount', 'method', 'byId', 'byName'])",
            at: NUM,
            kind: { '.validate': MOVE_KINDS.map((k) => `newData.val() === '${k}'`).join(' || ') },
            amount: { '.validate': 'newData.isNumber() && newData.val() > 0 && newData.val() <= 10000000000' },
            method: METHOD,
            source: { '.validate': "newData.val() === 'kassa' || newData.val() === 'hand'" },
            employeeId: { '.validate': 'newData.isString() && newData.val().length > 0 && newData.val().length <= 128' },
            employeeName: str(120),
            byId: { '.validate': 'newData.isString() && (newData.val() === auth.uid || newData.val() === auth.token.employeeId)' },
            byName: str(120),
            orderId: NUM,
            expenseId: str(64),
            paymentId: str(64),
            category: str(60),
            note: str(300),
            $other: { '.validate': false },
          },
        },

        alerts: {
          '//': "Tezkor ogohlantirishlar (\"Mijoz qo'ng'iroq qildi\"): xodim → yozuvlar. Istalgan a'zo YARATADI; xodim faqat O'ZINIKINI o'qiydi, `seenAt` qo'yadi va o'qilganini o'chira oladi. Ega hammasini ko'radi.",
          '.read': OWNER,
          $employeeId: {
            '.read': `${MEMBER} && auth.token.employeeId === $employeeId`,
            '.indexOn': ['at'],
            $alertId: {
              '.write': `${MEMBER} && ${CAN_WRITE} && (!data.exists() || ${OWNER} || (auth.token.employeeId === $employeeId && !newData.exists()))`,
              '.validate': "newData.hasChildren(['at', 'type', 'orderId', 'byName'])",
              at: NUM,
              type: { '.validate': "newData.val() === 'call'" },
              orderId: NUM,
              customerName: str(120),
              note: str(300),
              byId: str(128),
              byName: { '.validate': 'newData.isString() && newData.val().length <= 120' },
              seenAt: {
                '.write': `${MEMBER} && ${CAN_WRITE} && auth.token.employeeId === $employeeId && data.parent().exists()`,
                '.validate': 'newData.isNumber()',
              },
              $other: { '.validate': false },
            },
          },
        },

        warnings: {
          '//': "Qayta yuvish ogohlantirishlari: xodim → yozuvlar. Yozuvni istalgan a'zo YARATADI (xizmatni qayta yuvishga qaytargan), mavjudini o'zgartira olmaydi. Xodim faqat O'ZINIKINI o'qiydi va faqat `seenAt` (tanishdim) belgisini qo'yadi. Ega hammasini ko'radi va o'chira oladi.",
          '.read': OWNER,
          $employeeId: {
            '.read': `${MEMBER} && auth.token.employeeId === $employeeId`,
            '.indexOn': ['at'],
            $warningId: {
              '.write': `${MEMBER} && ${CAN_WRITE} && (!data.exists() || ${OWNER})`,
              '.validate': "newData.hasChildren(['at', 'orderId', 'byName'])",
              at: { '.validate': 'newData.isNumber()' },
              orderId: { '.validate': 'newData.isNumber()' },
              itemKey: { '.validate': 'newData.isString() && newData.val().length <= 32' },
              productName: { '.validate': 'newData.isString() && newData.val().length <= 200' },
              reason: { '.validate': 'newData.isString() && newData.val().length <= 500' },
              byId: { '.validate': 'newData.isString() && newData.val().length <= 128' },
              byName: { '.validate': 'newData.isString() && newData.val().length <= 120' },
              deduction: { '.validate': 'newData.isNumber() && newData.val() >= 0' },
              fine: { '.validate': MONEY },
              seenAt: {
                '.write': `${MEMBER} && ${CAN_WRITE} && auth.token.employeeId === $employeeId && data.parent().exists()`,
                '.validate': 'newData.isNumber()',
              },
              $other: { '.validate': false },
            },
          },
        },

        $other: { '.validate': false },
      },
    },
  },
};

/**
 * `"//"` izoh kalitlarini olib tashlaydi.
 *
 * Firebase (CLI ham, emulator ham, REST ham) qoidalar faylida
 * noma'lum kalitni qabul qilmaydi: "Expected 'rules' property".
 */
export function stripComments(node) {
  if (Array.isArray(node)) return node.map(stripComments);
  if (node === null || typeof node !== 'object') return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => key !== '//')
      .map(([key, value]) => [key, stripComments(value)]),
  );
}

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Ikki fayl yig'iladi:
 *   database.rules.json        — IZOHLI, o'qish va ko'rib chiqish uchun;
 *   database.rules.deploy.json — izohsiz, Firebase qabul qiladigan nusxa
 *                                (`firebase.json` shunga qaraydi).
 */
const OUTPUTS = [
  [join(here, 'database.rules.json'), `${JSON.stringify(rules, null, 2)}\n`],
  [join(here, 'database.rules.deploy.json'), `${JSON.stringify(stripComments(rules), null, 2)}\n`],
];

const isMain = process.argv[1] === fileURLToPath(import.meta.url);

if (isMain && process.argv.includes('--check')) {
  for (const [file, expected] of OUTPUTS) {
    let current = '';
    try {
      current = readFileSync(file, 'utf8').split('\r\n').join('\n');
    } catch {
      // yo'q fayl ham farq hisoblanadi
    }
    if (current !== expected) {
      console.error(`${file} manbadan farq qiladi: node firebase/rules.mjs`);
      process.exit(1);
    }
  }
  console.log('qoidalar fayllari — manba bilan mos');
} else if (isMain) {
  for (const [file, content] of OUTPUTS) {
    writeFileSync(file, content);
    console.log(`yozildi: ${file}`);
  }
}
