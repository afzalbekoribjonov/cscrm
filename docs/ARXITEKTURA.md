# CSCRM arxitekturasi

## Ko'p ijarachilik (multi-tenancy)

Har bir biznes = bitta **tenant**. Ma'lumot to'liq ajratilgan:

```
/tenants/{tenantId}/
    profile/        biznes nomi, telefon, manzil
    license/        obuna holati   (FAQAT backend yozadi)
    members/{uid}   egalar
    employees/{id}  xodimlar       (PIN hashi bu yerda EMAS — pastga qarang)
    products/{id}   xizmat turlari
    orders/{id}     buyurtmalar  (tarixsiz - pastga qarang)
    order_history/  o'zgarishlar jurnali (TEKIS, indeks: orderId + at)
    expenses/{id}   chiqimlar
    payments/{id}   to'lovlar tarixi  (FAQAT backend yozadi)
    payment_requests/{id}  "men to'ladim" so'rovlari (FAQAT backend yozadi)
    counters/       buyurtma raqami hisoblagichi
    settings/policies       ilova qonuniyatlari (a'zo o'qiydi, ega yozadi)
    payroll_rates   ishbayi narxlari va ulushlar (a'zo o'qiydi, ega yozadi)
    payroll_staff/{e}       xodim maoshi turi va oyligi (FAQAT ega)
    payroll_payments/{id}   avans va oylik to'lovlari (FAQAT ega, indeks: month)
    work_days/{yyyymmdd}/{e}  kunlik ish yig'indisi (a'zo yozadi, ega o'qiydi)
    warnings/{e}/{id}       qayta yuvish ogohlantirishlari (xodim o'zinikini)

/admin_logins/{login}       → {uid, tenantId}   (mijozga berk)
/user_tenants/{uid}         → tenantId
/employee_phone_index/{tel} → {tenantId, employeeId, tenantName}  (berk)
/employee_secrets/{t}/{e}   → {pinHash, strong?}   (berk — faqat backend)
/super_admins/{uid}         → true
/tenant_directory/{id}      → createdAt   (bizneslar ro'yxati, berk)
/pending_payments/{id}      → ko'rib chiqilmagan to'lov so'rovi (berk)
/payments_log/{id}          → tasdiqlangan to'lov, indeks: at (berk)
```

### Nega uchta ildiz tugun qo'shildi

RTDB'da tugunni o'qish uning **butun daraxtini** yuklab olish demak.
Super-admin paneli avval `ref('tenants').get()` qilardi — ya'ni har bir
biznesning har bir buyurtmasi va tarixini ham tortib olardi.

* `tenant_directory` — faqat ID'lar. Admin SDK'da "faqat kalitlarni ber"
  (shallow) so'rovi yo'q, shuning uchun ro'yxat alohida turishi kerak.
  Panel shu ID'lar bo'yicha har bir biznesdan faqat `profile` va
  `license` ni o'qiydi.
* `pending_payments` — ko'rib chiqilmagan so'rovlar. Hal bo'lishi bilan
  yozuv o'chiriladi, shuning uchun tugun hech qachon kattalashmaydi.
* `payments_log` — daromad statistikasi. `at` indeksi tufayli "oxirgi 30
  kun" so'rovi butun to'lovlar tarixini emas, faqat kerakli qismini
  o'qiydi.

Ajratish **token da'volari** (custom claims) orqali amalga oshadi:
qoidalar `auth.token.tenantId === $tenantId` shartini tekshiradi. Da'voni
faqat Admin SDK yoza oladi, shuning uchun ilova uni soxtalashtira olmaydi.

Ilova tomonida barcha yo'llar [`TenantScope`](../app/lib/services/tenant_scope.dart)
orqali o'tadi — servislar bazaga to'g'ridan-to'g'ri murojaat qilmaydi.

---

## Kirish oqimlari

### Biznes egasi — ro'yxatdan o'tish

```
Ilova ──POST /api/v1/auth/register──▶ Backend
                                       │ Auth foydalanuvchi yaratadi
                                       │ tenant + sinov litsenziyasi
                                       │ setCustomUserClaims{tenantId, role:owner}
                                       ▼
Ilova ◀────── customToken ─────────────┘
  │
  └─▶ signInWithCustomToken()
```

### Biznes egasi — kirish

```
Ilova ──signInWithEmailAndPassword──▶ Firebase Auth
  │                                     (parolni faqat Auth tekshira oladi)
  ├─ tokendagi da'volar bormi?
  │    yo'q ──▶ POST /api/v1/auth/claims/sync ──▶ tokenni majburiy yangilash
  ▼
TenantScope faollashadi
```

### Xodim — kirish

```
Ilova ──POST /api/v1/auth/employee/login {phone, pin}──▶ Backend
                                                          │ telefon indeksi
                                                          │ bcrypt.compare
                                                          │ urinishlar hisobi
                                                          │ createCustomToken
                                                          ▼
Ilova ◀──── customToken + vakolatlar ─────────────────────┘
```

**PIN hech qachon qurilmada tekshirilmaydi va hash qurilmaga
yuborilmaydi.** Eski versiyada aksincha edi — batafsil:
[KAMCHILIKLAR.md](KAMCHILIKLAR.md) X1 bandi.

Himoya qatlamlari:

| Qatlam | Nima beradi |
|---|---|
| bcrypt (cost 10) | Har bir tekshiruv ~100 ms, har hash o'z tuzi bilan |
| 5 xato → 15 daq blok | Hisob darajasida |
| 10 XATO urinish / 10 daq | IP darajasida (`loginLimiter`); muvaffaqiyatli kirish sanalmaydi |
| `employee_secrets` (berk tugun) | Hash mijozga umuman yuborilmaydi |
| PIN qoidasi (2026-12-11 dan) | YANGI PIN 8–12 raqam, oson PIN'lar (11111111, 12345678, 12121212) rad etiladi — `services/pin.ts` `newPinProblem`; ilovada ham xuddi shu (`utils/pin_rules.dart`) |

**Eski qisqa PIN'lar.** Talabdan oldin qo'yilgan 4–7 xonali PIN'lar bilan
kirish ishlayveradi (kirishda 4–12 raqam qabul qilinadi). PIN uzunligini
bcrypt hash'idan bilib bo'lmaydi, shuning uchun yangi PIN qo'yilganda
(yaratish, ega almashtirishi, xodim o'zi almashtirishi) yoki xodim 8+
raqamli PIN bilan kirganda berk tugunga `strong: true` yoziladi. Belgisiz
faol xodimlar — "Eski PIN": egasi ularni `GET /employees/pin-status`
orqali (faqat ID'lar) ko'radi, ilovadagi ro'yxatda belgi va eslatma
chiqadi. `employees` tuguniga yozilmaydi — uni biznesning hamma a'zosi
o'qiydi, hamkasblar kimning PIN'i zaifligini ko'rmasin.

---

## Cheklangan so'rovlar

Ilgari `ref('orders')` butun tarixni o'qirdi va `keepSynced(true)` uni
qurilmada saqlardi. Endi har bir ekran o'ziga kerakli qismni so'raydi:

| So'rov | Indeks | Kim ishlatadi |
|---|---|---|
| `streamActiveOrders()` | `active` | Yangi / Yuvish / Qadoqlash / Yetgazma |
| `streamOrdersForPeriod(from, to)` | `createdAt` + `deliveredAt` + `active` | hisobotlar |
| `streamDebtors()` | `debtAmount` | Qarzdorlar |
| `streamRecentOrders(limit)` | `createdAt` | boshqaruv ro'yxati |

Natijada kundalik yuklama biznesning **umumiy tarixiga** emas, **joriy ish
hajmiga** bog'liq bo'ladi.

---

## API

Barcha yo'llar `/api/v1` ostida. Avtorizatsiya: `Authorization: Bearer <ID token>`.

| Metod | Yo'l | Kim | Vazifasi |
|---|---|---|---|
| GET | `/health` | ochiq | Render sog'liq tekshiruvi |
| POST | `/auth/register` | ochiq | biznes + ega yaratish |
| POST | `/auth/employee/login` | ochiq | telefon + PIN → token |
| POST | `/auth/claims/sync` | kirgan | da'volarni tiklash |
| POST | `/auth/credentials/login` | ega | loginni almashtirish |
| GET | `/license/plans` | ochiq | rejalar ro'yxati |
| GET | `/license/status` | kirgan | obuna holati (imzolangan) |
| POST | `/license/payment-request` | ega | "men to'ladim" xabari |
| GET | `/license/payment-request` | kirgan | so'rov holati (xodimga ham) |
| POST | `/employees` | ega | xodim qo'shish — vakolatlari va (ixtiyoriy) maosh turi bilan, bitta atomik yozuvda |
| POST | `/employees/:id/pin` | ega | PIN almashtirish (8–12 raqam) |
| GET | `/employees/pin-status` | ega | "Eski PIN"li xodimlar ID'lari |
| DELETE | `/employees/:id` | ega | xodimni o'chirish |
| GET | `/admin/me` | super-admin | ruxsatni tasdiqlash |
| GET | `/admin/overview?range=7d\|30d\|90d\|12m` | super-admin | "Umumiy" sahifasi bitta so'rovda: ko'rsatkichlar, chartlar, e'tibor ro'yxati (Toshkent vaqti bo'yicha) |
| GET | `/admin/badges` | super-admin | menyu hisoblagichlari (kutilayotgan to'lovlar) |
| GET | `/admin/tenants` | `tenants.read` | bizneslar ro'yxati (arxiv holati va oxirgi faollik bilan) |
| GET | `/admin/tenants/:id` | `tenants.read` | biznes kartasi |
| PATCH | `/admin/tenants/:id/profile` | `tenants.edit` | nom, telefon, manzilni tahrirlash |
| PUT | `/admin/tenants/:id/license` | `subscriptions.manage` | reja / muddatni TO'LOVSIZ o'zgartirish (sabab majburiy, tushumga yozilmaydi) |
| POST | `/admin/tenants/:id/confirm-payment` | `payments.manage` | to'lovni tasdiqlash (`idempotencyKey` — takroriy bosishdan himoya) |
| POST | `/admin/tenants/:id/suspend` | `tenants.suspend` | to'xtatish (sabab majburiy) / qayta ochish |
| POST | `/admin/tenants/:id/archive` | `tenants.archive` | arxivlash (sabab majburiy) |
| POST | `/admin/tenants/:id/restore` | `tenants.archive` | arxivdan qaytarish |
| DELETE | `/admin/tenants/:id` | `tenants.delete` | butunlay o'chirish — faqat arxivdagi, tanada `confirmName` |
| GET/POST | `/admin/tenants/:id/credentials` | `credentials.manage` | egasining logini / yangi parol |
| GET | `/admin/tenants/:id/audit` | `audit.read` | shu biznes bo'yicha amallar jurnali |
| GET | `/admin/audit` | `audit.read` | umumiy amallar jurnali |
| GET | `/admin/payment-requests` | `payments.manage` | to'lov so'rovlari navbati |
| POST | `/admin/tenants/:id/payment-requests/:reqId/reject` | `payments.manage` | so'rovni rad etish |
| GET | `/cabinet/me` | ega | kabinet: biznes, login, obuna holati |
| GET | `/cabinet/employees` | ega | xodimlar (PINsiz) va oxirgi faollik |
| GET | `/cabinet/payments` | ega | tasdiqlangan to'lovlar (admin UID'isiz) |
| GET | `/admin/users` | `users.read` | egalar va xodimlar (hali kirmaganlari ham) |
| POST | `/admin/users/:uid/signout` | `users.manage` | barcha qurilmalardan chiqarish |
| GET | `/admin/access` | `admins.manage` | rollar, panel xodimlari, bosh administratorlar |
| POST/PATCH/DELETE | `/admin/access/roles[/:id]` | `admins.manage` | rol yaratish / tahrirlash / o'chirish |
| POST/PATCH/DELETE | `/admin/access/members[/:uid]` | `admins.manage` | xodim qo'shish / rolini almashtirish / chiqarish |

Panel yo'llarida "Kim" ustunidagi nom — vakolat (`backend/src/lib/permissions.ts`).
`/admin/me` hamma panel xodimiga ochiq — u kimligini va vakolatlarini
qaytaradi, panel menyu va tugmalarni shunga qarab ko'rsatadi.

`/license/status` **tenantId'ni so'rovdan olmaydi** — faqat tokendagi
da'vodan. Aks holda istalgan foydalanuvchi boshqa biznesning obuna
holatini ko'ra olardi.

---

## Litsenziya imzosi

Imzolanadigan matn:

```
tenantId|state|planId|kind|expiresAt|daysLeft|checkedAt|ttlSeconds|blocked
```

Javobda ikkita imzo (2026-12-11 dan):

| Maydon | Algoritm | Kim tekshiradi | Kalit |
|---|---|---|---|
| `ed25519Signature` | Ed25519 | yangi APK va veb-versiya | ilovada faqat OCHIQ kalit (`LICENSE_PUBLIC_KEY`), maxfiysi faqat serverda (`LICENSE_ED25519_PRIVATE_KEY`) |
| `signature` | HMAC-SHA256 | 2026-12 gacha chiqqan APK'lar | `LICENSE_SIGNING_SECRET` — ilova ichida turardi |

Nega almashtirildi: HMAC kaliti ilova ichida turishi shart edi — uni
APK'dan, veb-versiyada esa brauzerdan oddiygina o'qib olish mumkin, ya'ni
"obuna faol" degan soxta javob yasash mumkin bo'lardi. Ed25519'da ilova
faqat tekshiradi, imzo yasay olmaydi. Kalit juftligi:
`backend/` da `npm run license-keys`. Ishlab chiqarishda maxfiy kalitsiz
server ishga tushmaydi (Render sog'liq tekshiruvidan o'tkazmaydi — eski
versiya ishlayveradi). Eski APK'lar yo'qolgach `signature` olib
tashlanadi va `LICENSE_SIGNING_SECRET` almashtiriladi. Ikki tomon bir xil
ekanini qotirilgan vektor tekshiradi (`license.test.ts` ↔
`license_signature_test.dart`, RFC 8032 1-kaliti).

Maydonlar aniq tartibda birlashtiriladi (`JSON.stringify` emas) — kalitlar
tartibi o'zgarib, ilova va server turli natija olmasligi uchun.

Muddat **doim serverda** hisoblanadi: ilova hech qachon o'z
`DateTime.now()` iga tayanib qaror qabul qilmaydi, shuning uchun qurilma
soatini orqaga surib bloklashni chetlab o'tib bo'lmaydi.

---

## Obuna va bloklash

### Oqim

```
Ilova ochiladi
   │
   ├─ LicenseGate ──▶ GET /api/v1/license/status
   │                    (tenantId TOKENDAN, so'rovdan emas)
   │                          │
   │                    imzo tekshiriladi (Ed25519; eski APK — HMAC)
   │                          │
   │                    keshga yoziladi (6 soat)
   ▼
 blocked?
   ├─ ha  ──▶ SubscriptionBlockedScreen  (ega ham, xodim ham ko'radi)
   └─ yo'q ─▶ HomeShell
                 └─ SubscriptionBanner (muddat yaqin bo'lsa)
```

Holat yangilanadi: ilova ochilganda · old planga qaytganda · har 15
daqiqada · "Tekshirish" tugmasi bosilganda.

### Nega xodim ham to'lov ekranini ko'radi

Xodim to'lovni o'zi qilmaydi, lekin nima bo'layotganini bilishi kerak —
aks holda u "ilova buzildi" deb o'ylaydi va rahbarga aytmaydi. Shu sabab
unga ham ekran ko'rsatiladi, lekin rekvizitlar o'rniga "boshqaruvchiga
xabar bering" deb yoziladi. **"Tekshirish" tugmasi ikkalasiga ham ochiq** —
to'lov o'tganini xodim ham tekshira olsin.

### Oflayn ishlash

Javob 6 soat yaroqli. Bu vaqt ichida internet bo'lmasa ham ilova
ishlayveradi — sexda aloqa uzilib turishi odatiy hol.

Qurilma soatini **orqaga surib** bu oynani cho'zib bo'lmaydi: oxirgi
ko'rilgan server vaqti saqlanadi va undan orqaga qaytilmaydi
(`utils/license_clock.dart`). Oldinga surish esa foyda bermaydi — u keshni
tezroq eskirtiradi.

### Xavfsiz sukut: shubhada BLOKLAMAYMIZ

Holat umuman aniqlanmasa (birinchi ishga tushirish, tarmoq muammosi,
kesh muddati tugagan) ilova **ochiq qoladi**.

Bu ataylab shunday: tarmoq nosozligi tufayli ishlab turgan biznesni
to'xtatib qo'yish — xatolikdan ko'ra qimmatroq. Chetlab o'tish xavfi past,
chunki holatni faqat server hisoblaydi va `license` tuguniga mijoz yoza
olmaydi (Database qoidalari). Server javob berishi bilan haqiqiy holat
qo'llanadi.

Aksincha, serverdan TUSHUNARSIZ javob kelsa (`blocked` maydoni yo'q)
xavfsiz tomonga og'amiz va bloklaymiz.

### To'lov rekvizitlari

Kodda emas, server sozlamasida (`PAYMENT_*`). Karta almashsa ilovani
qayta yig'ish shart emas — Render'da qiymatni o'zgartirish kifoya.
Sozlanmagan bo'lsa ilova soxta karta ko'rsatmaydi, aloqaga yo'naltiradi.

### Baza qoidalarida (2026-12-15)

Ilovadagi blok mijozda ishlaydi — kodni o'zgartirgan odam (ayniqsa
veb-versiyada) uni chetlab o'tishi mumkin edi. Endi **baza o'zi** yozishni
to'xtatadi (`firebase/rules.mjs`):

| Qism | Qanday |
|---|---|
| Qoida | `CAN_WRITE = NOT_SUSPENDED && NOT_EXPIRED` — biznesdagi 27 ta yozish qoidasining hammasida (buyurtma, chiqim, kassa, maosh, xodim, sozlama…). O'qish ochiq: ega ma'lumotini ko'radi va to'lay oladi |
| Muddat | Backenddagi `evaluate()` bilan bir xil: sinov — qo'shimcha kunsiz; obuna — `plans.json` → `grace.days`; bir umrlik — yillik to'lov sanasi + `lifetimeAnnualFeeDays` |
| Oflayn zaxira | Ustiga **24 soat** (`WRITE_TOLERANCE_MS`): telefon internetsiz turganda muddat tugashidan OLDIN yozilgan ma'lumot internet qaytganda ham saqlanadi. Ilova o'zi muddat lahzasida qulflanadi |
| Xavfsiz sukut | Faqat yozuv ANIQ "muddati o'tgan" desa to'siladi. Litsenziya yo'q yoki sana raqam emas — to'silmaydi (ilova imzoli javob orqali hal qiladi) |
| Backend | Obunasi to'xtagan biznes API orqali ham xodim qo'sha olmaydi |
| Sinov | Emulyatorda: sinov/obuna/bir umrlik, oflayn zaxira chegarasi, litsenziyasiz va buzilgan yozuv, kabinetning barcha yozuvlari |

Qoidalarni Firebase'ga **foydalanuvchi joylaydi** (`firebase/database.rules.deploy.json`).

---

## Bildirishnomalar

Qo'ng'iroq app bar'ning o'ng yuqori burchagida, o'qilmaganlar soni bilan.

### Nega bazaga yozilmaydi

Kerakli ma'lumot allaqachon buyurtmada bor. Alohida `notifications`
tuguni yaratilsa:

* har bir amalda qo'shimcha yozuv ketardi
* tugun yillar davomida cheksiz o'sardi (aynan T1 dagi muammo)
* amal yozilib, bildirishnomasi yozilmay qolishi mumkin edi

Tarixdan hisoblash bularning hammasidan xoli va **oflayn ham ishlaydi** —
ma'lumot allaqachon qurilmada.

`buildNotifications()` buyurtmaning O'ZIDAGI hodisa belgilaridan
(`pickedUp`, `ready`, `delivered`, `lastRewash`, `lastDebtPayment`)
quriladi — tarix endi alohida tugunda va ro'yxat so'roviga tushmaydi.
"O'qilgan" holati qurilmada saqlanadi (oxirgi ko'rilgan vaqt) — bu
"menga ko'rsatildimi" degan savol, u qurilmaga tegishli.

### Nima ro'yxatga tushadi

| Tushadi | Tushmaydi |
|---|---|
| Yangi buyurtma | O'lchash va narx tuzatish |
| Qabul qilindi (sexga kirdi) | Xizmatni qadoqlashga o'tkazish |
| Yetgazishga tayyor | Xizmatni o'chirish |
| Yetgazildi | Mijoz ma'lumotini tahrirlash |
| Qayta yuvishga qaytarildi | |
| Qarz to'landi | |

O'z harakati hech qachon qaytmaydi — tarixdagi `byEmployeeId` tekshiriladi.

### Veb-push (2026-12-15)

work.cscrm.uz (iPhone'da bosh ekranga qo'shilgan veb-ilova — iOS 16.4+;
kompyuter brauzeri) CSCRM xabarlarini Android ilova bilan bir xil oladi.

| Qism | Qanday |
|---|---|
| Protokol | Standart Web Push, FCM'siz: RFC 8291 (`aes128gcm` shifrlash) va RFC 8292 (VAPID imzo) — `backend/src/services/webpush.ts`, rasmiy RFC namunasi bilan bayt-baytigacha sinovda |
| Kalit | VAPID kaliti litsenziya kalitidan (`LICENSE_ED25519_PRIVATE_KEY`) HKDF bilan hosil qilinadi — yangi sozlama kerak emas |
| SSRF himoyasi | So'rov faqat ma'lum push xizmatlariga: `web.push.apple.com`, `fcm.googleapis.com`, `*.push.services.mozilla.com`, `*.notify.windows.com` |
| API | `GET /license/web-push/key`, `POST /license/web-push` (obuna), `POST /license/web-push/remove` |
| Saqlash | `web_push_subs` — faqat backend o'qiydi va yozadi (qoidalar mijozga yopiq) |
| Yuborish | `sendPush`: FCM tokenlari va veb obunalarga birga, bir xil auditoriya filtri bilan; bekor bo'lgan obuna (404/410) o'chiriladi; APK yangilanishi vebga yuborilmaydi |
| Ilova | `web/push-sw.js` (faqat bildirishnoma, hech narsani keshlamaydi), `push_bridge.js`; Sozlamalar → «Bildirishnomalar»: iPhone'da avval «Bosh ekranga qo'shish» yo'riqnomasi, ruxsat rad etilgan bo'lsa — qanday yoqish. Chiqishda obuna o'chiriladi |

---

## Super-admin paneli

Websaytda `/admin`. Uch qatlamli himoya:

1. **Ko'rinish** — `RequireAdmin` marshrutni yopadi, menyu va tugmalar
   vakolatga qarab ko'rsatiladi
2. **Kirish** — har bir `/api/v1/admin/*` so'rovi `requireAdmin` dan
   o'tadi: bosh administrator yoki rolga ega panel xodimi
3. **Vakolat** — har yo'l o'z `requirePermission` ini tekshiradi

Firebase'ga kirish o'zi yetarli emas: har qanday hisob kira oladi, lekin
panelga faqat bosh administrator (`SUPER_ADMIN_UIDS` — bazada emas,
**serverda**) va `admin_members` dagi xodimlar.

### Rollar

| | Bosh administrator | Panel xodimi |
|---|---|---|
| Qayerda | server sozlamasi `SUPER_ADMIN_UIDS` | `admin_members/{uid}` → `admin_roles/{roleId}` |
| Vakolat | hammasi | roli bergan vakolatlar |
| Panel xodimlari va rollar (`admins.manage`) | bor | **hech qachon** — rolga berib bo'lmaydi |
| Panel orqali olib tashlash | mumkin emas | mumkin (seanslari yopiladi) |

* Vakolatlar bazada **ro'yxat** sifatida saqlanadi — nuqtali nom
  (`tenants.read`) bazada kalit bo'la olmaydi.
* Huquq 30 soniya keshlanadi; shu server jarayonidagi o'zgarish darhol
  kuchga kiradi.
* Biznesga bog'langan hisob (ilova egasi/xodimi) panelga qo'shilmaydi,
  panel xodimining hisobi esa biznes egasi sifatida tiklanmaydi — bir
  admin boshqasining hisobini egallab olmasligi uchun.
* Yangi xodimga hisob yaratilsa, vaqtinchalik parol faqat javobda bir
  marta qaytadi (jurnalga ham, logga ham tushmaydi); xodim uni panelda
  o'zi almashtiradi.

### Qoidalar joylanmagan paytda

Ba'zi so'rovlar `.indexOn` ga tayanadi (`admin_audit.tenantId`,
`admin_logins.tenantId`, `push_tokens.tenantId`). Indeks jonli bazada
hali yo'q bo'lsa, `whereEquals` tugunni to'liq o'qib saralaydi (logda
ogohlantirish). Umumiy jurnal push-kalit tartibida o'qiladi — indeks
kerak emas. Emulatorda jonli qoidalar nusxasi va yangi qoidalar bilan
ikkala holat ham sinalgan.

Ruxsati yo'q hisob bilan kirilsa, panel oddiy "ruxsat yo'q" deydi — UID
va sozlama nomi ko'rsatilmaydi (ular hujumchiga ma'lumot beradi).

### To'lov oqimi (qo'lda karta o'tkazma)

```
Mijoz kartaga o'tkazadi
   │
   └─▶ ilovada "To'lov qildim" (so'rov → pending_payments)
          │
          ▼
    Panel: "To'lov so'rovlari" (menyuda hisoblagich)
          │
          ├─ "Tasdiqlash" — reja va summa so'rovdan olinadi
          │     ├─▶ litsenziya uzayadi
          │     ├─▶ payments_log ga yoziladi (tushum)
          │     └─▶ so'rov yopiladi, jurnalga yoziladi
          │
          └─ "Rad etish" — sabab majburiy, mijoz ilovada ko'radi
                       │
                       ▼
             Ilova 15 daqiqada o'zi ochiladi
             (yoki mijoz "Tekshirish" ni bosadi)
```

So'rovsiz kelgan to'lov (masalan, naqd) — biznes kartasidagi "To'lov
qabul qilish" bilan. Bir xil kalit (`idempotencyKey`) bilan qayta kelgan
so'rov ikkinchi to'lov yozmaydi.

### To'lov va "obunani o'zgartirish" — ikki xil amal

| | To'lov qabul qilish | Obunani o'zgartirish |
|---|---|---|
| Qachon | Mijoz pul to'ladi | Xato tuzatish, sovg'a kunlar, kompensatsiya |
| Tushumga | yoziladi (`payments_log`) | **yozilmaydi** |
| Muddat | reja bo'yicha avtomatik | sana qo'lda tanlanadi |
| Sabab | ixtiyoriy izoh | **majburiy** |
| Jurnal | `payment.confirm` | `license.update` (oldingi → yangi qiymat) |

Aralashtirilsa "Umumiy" sahifasidagi tushum yolg'on bo'lib qoladi.

### Biznesning hayot yo'li: arxiv va o'chirish

```
Faol / Sinovda / Bloklangan
   │  "Arxivlash" (sabab + nomni qo'lda yozish)
   ▼
Arxivda — ilova yopiq, ma'lumot 30 kun saqlanadi
   │                              │
   │ "Arxivdan qaytarish"         │ 30 kun o'tdi (avtomatik)
   ▼                              │ yoki "Hozir o'chirish" (nomni yozish)
oldingi holatiga qaytadi          ▼
                          Butunlay o'chiriladi
```

* Butunlay o'chirishda biznes tuguni, xodimlarning PIN yozuvlari,
  login, telefon indekslari, push tokenlar va egasi + xodimlarning
  kirish hisoblari o'chadi. **`payments_log` saqlanadi** — o'tgan
  davrlar tushumi o'zgarmasligi kerak.
* Faqat arxivdagi biznes o'chiriladi (server tekshiradi) — faol biznes
  bitta bosishda yo'qolmaydi.
* Arxivdagi biznesga to'lov, obuna o'zgarishi va to'xtatish qo'llanmaydi
  (409): aks holda to'lagan mijoz 30 kundan keyin o'chib ketardi.
* Avtomatik tozalash faqat prod serverda ishlaydi (ishga tushgach 1
  daqiqa, keyin har 6 soatda); mahalliy ishga tushirish hech narsani
  o'chirmaydi.

### Amallar jurnali (`admin_audit`)

Panel orqali qilingan har bir o'zgarish (to'lov, rad etish, tahrirlash,
obuna, to'xtatish, arxiv, o'chirish, login/parol, tarif narxi, xabar,
sayt sozlamalari) kim, qachon va nima o'zgargani bilan yoziladi.
Asosiy o'zgarish bilan BITTA atomar yozuvda — jurnalsiz o'zgarish
bo'lmaydi. Parol, PIN, kalit kabi qiymatlar jurnalga tushmaydi
(`[yashirilgan]`). Tugun faqat serverga ochiq.

### Muddat uzaytirish qoidasi

Muddat **hali tugamagan** bo'lsa yangisi mavjudining ustiga qo'shiladi —
oldindan to'lagan mijoz qolgan kunlarini yo'qotmaydi. Tugagan bo'lsa
bugundan boshlanadi. Bir umrlikka o'tganda muddat bekor bo'ladi va
yillik baza to'lovi sanasi qo'yiladi.

### "Umumiy" sahifasi qayerdan oladi

| Ko'rsatkich | Manba | Izoh |
|---|---|---|
| Tushum, chart | `payments_log` (`at` indeksi) | faqat davr + oldingi davr o'qiladi |
| Yangi bizneslar | `tenant_directory` + `profile.createdAt` | |
| Obuna holatlari, e'tibor ro'yxati | har biznesning `license` i → `evaluate()` | ilova ko'radigan holat bilan aynan bir xil |
| To'lov so'rovlari | `pending_payments` | faqat hal qilinmaganlar |
| Ilovadan foydalanish | Firebase **Auth** `lastRefreshTime` | bazaga yozilmaydi; olinmasa sahifa "aniqlab bo'lmadi" deydi |

Vaqt Toshkent bo'yicha (UTC+5): server Singapurda, lekin "bugun" va
"bu oy" mijozlar uchun hisoblanadi.

## Websayt: yuklash hajmi

Sayt va panel bitta React ilovasi, lekin **alohida bo'laklarda**:

| Bo'lak | Qachon yuklanadi | Tarkibi |
|---|---|---|
| asosiy (~234 KB, gzip ~76 KB) | har qanday sahifa | React, marshrutlar, bosh sahifa, soha sahifalari, sayt uslublari |
| sahifa bo'laklari (1–10 KB) | shu sahifaga o'tganda | Narxlar, Imkoniyatlar, Aloqa va h.k. |
| `HelpArea` (~121 KB, gzip ~37 KB) + `help.css` | `/yordam/*` | Yordam markazi: maqolalar, qidiruv, yordamchi |
| `AdminArea` + `auth` + `AdminRoutes` | faqat `/kirish` va `/admin` | Firebase Auth SDK, panel komponentlari va uslublari (`ui.css`) |

Ya'ni saytga reklamadan kelgan mijoz Firebase SDK'ni ham, panel kodini ham
umuman yuklamaydi (ilgari hammasi bitta 558 KB faylda edi).

## Websayt: tayyor sahifalar — prerender (2026-12-15)

Ochiq sahifalar yig'ishda **tayyor HTML** bo'ladi: mazmun JavaScript'siz
ko'rinadi, Google va Telegram/Facebook kartochkasi har sahifaning o'z
sarlavhasi, tavsifi va kanonik manzilini oladi.

| Qism | Qanday |
|---|---|
| Ro'yxat | `admin/src/ssr/pages.ts` → `SITE_PAGES` (54 ta: bosh, imkoniyatlar, narxlar, yuklab olish, 3 soha, yordam — 7 bo'lim va 36 maqola, aloqa, maxfiylik, oferta). Sinov App.tsx dagi yo'llar bilan solishtiradi |
| Yig'ish | `npm run build`: `vite build` → `vite build --ssr src/entry-server.tsx` → `node scripts/prerender.mjs`. Natija `dist/.prerender/*.html` + `routes.json`; `dist/sitemap.xml` shu ro'yxatdan (qo'lda yozilmaydi). Xato bo'lsa (sarlavha yo'q, «Yuklanmoqda» qolgan, `<h1>` yo'q) yig'ish to'xtaydi |
| `<head>` | `useSeo`/`useNoIndex` serverda `HeadContext` ga yozadi; `ssr/document.ts` qolipga title, description, og:*, canonical (doim `https://cscrm.uz/...`) va sahifa bo'lagining CSS/JS fayllarini (Vite manifestidan) qo'yadi |
| Jonlantirish | `main.tsx`: `#root[data-ssr]` bo'lsa — sahifa bo'lagi oldindan yuklanadi (`lazyPage().preload()`), keyin `hydrateRoot`; aks holda `createRoot` (panel, kabinet, 404). `lazyPage` oldindan yuklangach sinxron chiziladi — `React.lazy` dagi bir lahzalik kutish (va miltillash) yo'q |
| Moslik | Faqat brauzerda ma'lum narsa (`?q=`, ekran o'lchami) `useHydrated`/`useSyncExternalStore` orqali jonlantirishdan keyin; tor ekranda menyu CSS bilan yopiq (`data-open`); birinchi ochilishda sahifa tepaga sakramaydi; ekrandagi `Reveal` bloklari yashirilmaydi; rejim belgisini CSS tanlaydi |
| Server | `backend/src/web.ts` → `resolvePage`: ro'yxatdagi yo'l — tayyor HTML (200); `/kabinet`, `/admin`, `/kirish` — SPA qobig'i (200); qolgani — qobiq **404** holati bilan. Nuqtali papkalar (`.prerender/`, `.vite/`) statik tarqatilmaydi. Hammasi `no-cache` |
| Eski bo'lak | Yangi joylashdan keyin eski sahifadagi odam o'tgan bo'lak topilmasa (`vite:preloadError`) — sahifa bir marta yangilanadi (30 soniyada bir martadan ko'p emas) |

## Yordam markazi (2026-12-15)

`/yordam` — bosh sahifa (bo'limlar, tezkor boshlash, ko'p o'qiladigan
maqolalar, savol-javob), `/yordam/:bo'lim`, `/yordam/:bo'lim/:maqola`.
Firebase'ga ham, serverga ham **hech qanday so'rov yo'q** — mazmun va
qidiruv brauzerda (`admin/src/pages/marketing/help/`).

| Qism | Qanday |
|---|---|
| Mazmun | `content.ts`: 7 bo'lim, 36 maqola (bloklar: matn, qadamlar, ro'yxat, ilovadagi yo'l, eslatma, jadval), 10 ta savol-javob. Ichki havolalar `[matn](maqola:slug)`. Narx, sinov va eslatma kunlari `plans.json` dan — qo'lda yozilmaydi |
| Qidiruv | `search.ts`: kirill→lotin, tutuq belgisisiz; o'zbekcha qo'shimchalarni kesish ("qo'shaman" ~ "qo'shish"); xato yozilgan so'z (OSA masofasi); maydon og'irliklari (sarlavha 10, kalit so'z 7, tavsif 4, bo'lim sarlavhasi 3, matn 1). Yozish bilan natija, ↑/↓/Enter, "/" — qidiruvga o'tish |
| Yordamchi | `bot.ts`: ~45 mavzu, tayyor va tekshirilgan javoblar (sun'iy intellekt EMAS — o'ylab topmaydi). Mavzu topilmasa maqolalardan qidiradi, u ham bo'lmasa Telegram va qo'ng'iroqqa yo'naltiradi. Suhbat `sessionStorage` da (40 xabar), sahifalar orasida saqlanadi |
| SEO | Har maqola tayyor HTML; `FAQPage` va `BreadcrumbList` (JSON-LD); qidiruv natijalari `noindex` |
| Sinovlar | Havolalar butunligi, matn sifati (qo'sh bo'shliq, tugallanmagan belgilash, taqiqlangan iboralar), qidiruv sifati (so'rov → kutilgan maqola), yordamchi mavzulari |

## Biznes egasining kabineti

`/kabinet/*` — alohida bo'lak, o'z `OwnerAuthProvider` i bilan. Kirish
ilovadagi login (`login@cscrm.local`) va parol bilan (Firebase Auth).
Egaga backend `setCustomUserClaims` orqali `tenantId` va `role: owner`
da'volarini yozgan — brauzerdagi token ilovadagi bilan bir xil huquqqa
ega. `GET /cabinet/me` shu da'voni tekshiradi; biznes ID so'rovdan emas,
tokendan olinadi.

### Biznes boshqaruvi (2026-12-11)

* **Raqamlar brauzerda hisoblanadi.** Kabinet Realtime Database'ni
  egasining tokeni bilan to'g'ridan-to'g'ri, ilova bilan bir xil so'rov
  va indekslar orqali tinglaydi (`admin/src/lib/cabinet/data`). Natija
  jonli: ilovada buyurtma topshirilsa, kabinetdagi raqam o'sha zahoti
  o'zgaradi. Avvalgi `GET /cabinet/summary` olib tashlandi.
* Hisob qoidalari — `lib/cabinet/{finance,tally,dashboard}.ts`: ilovadagi
  `income_stats.dart` va maosh hisobining aynan nusxasi (Dart sinov
  vektorlari bilan). Pul qaysi kuni olingan bo'lsa, o'sha kunga; kun
  chegarasi — Toshkent vaqti.
* Asosiy ko'rsatkich — **sof tushum = tushum − chiqim − ishbayi**. Qat'iy
  oyliklarning shu kunlarga ulushi ham ayirilsa — sof foyda. Maosh
  to'lovlari `expenses` ga yozilmaydi (`payroll_payments` + `cash_moves`),
  shuning uchun ikki marta ayirilmaydi.
* Davr: kun / oraliq (≤ 62 kun) / oy, URL'da (`?kun=`, `?dan=&gacha=`,
  `?oy=`) — havolani yuborsa yoki sahifani yangilasa, o'sha hisobot
  ochiladi. Taqqoslash: oldingi kun; oldingi N kun; joriy oy uchun o'tgan
  oyning shuncha kuni.
* Hech qaysi ro'yxat cheksiz emas: blokda eng muhim 3–5 qator, to'liq
  ro'yxat tafsilot panelida (`?royxat=`), 15 qatordan sahifalab.
* Qoidalari hali joylanmagan yo'llar (`payroll_staff`, `work_days`,
  `cash_balance` — PERMISSION_DENIED) "ochilmagan" deb ko'rsatiladi, xato
  emas; qolgan raqamlar ishlayveradi.
* Indekslar (`orders.active/createdAt/deliveredAt/pickedUpAt/debtAmount`,
  `order_history.at`, `expenses.spentAt`) qoidalarda allaqachon bor.
* CSP (`backend/src/web.ts`): `connect-src` ga `*.firebasedatabase.app` va
  `*.firebaseio.com` (https + wss), `script-src` ga long-polling zaxirasi
  uchun shu https xostlar qo'shilgan.
* Mijoz ismi va telefoni faqat egasining o'z brauzerida, qoidalar ruxsat
  bergan doirada o'qiladi — serverga hech narsa yuborilmaydi.
* Ko'rib chiqish: `cabinet-preview.html` — xotiradagi namunaviy baza
  (`data/sample.ts`, `data/memory-source.ts`) ustida, aynan shu so'rovlar
  bilan. Holatlar: `?holat=qoidasiz|bosh|oflayn|bloklangan`.
* Bazaga kabinet faqat kassa, chiqimlar va xodimlarni yozadi (pastda); qolgani
  O'QISH. Backend orqali yagona yozuv — "Men to'ladim" so'rovi. Egaga
  qaytariladigan to'lov so'rovi va to'lovlarda admin UID yo'q
  (`toOwnerPaymentRequest`).

### Kassa (2026-12-12)

`/kabinet/kassa` — ilovadagi Kassa bo'limining veb-ko'rinishi: hozirgi
qoldiq (kassa naqd/karta, xodimlar qo'lidagi pul), davr xulosasi, kunlik
oqim grafigi, tarkib, kassa jurnali va chiqimlar.

* **Yozuvlar ilovadagi bilan aynan bir xil** (`lib/cabinet/cash.ts` —
  `cash.dart`, `CashService`, `ExpenseService` nusxasi):
  qoldiq (`cash_balance/kassa`, `cash_balance/hand/{id}`) faqat
  `{'.sv': {increment}}` bilan o'zgaradi, jurnal (`cash_moves`) faqat
  qo'shiladi; qoldiq va jurnal BITTA atomar `update()` da (`CashBatch`) —
  biri yozilib, ikkinchisi qolib ketmaydi. Ega jurnalda "Boshqaruvchi",
  `byId` — egasining UID'i (qoidalar `byId === auth.uid` ni talab qiladi).
* Amallar: xodim qo'lidagi pulni qabul qilish (to'liq yoki qisman, naqd
  va karta alohida; oynada jonli qoldiqdan ortig'i qabul qilinmaydi), qo'lda
  kirim, pul olish, xarajat qo'shish/tahrirlash/o'chirish. Egasining
  xarajati kassadan chiqadi. Tahrirda manba o'zgarmaydi — eski summa
  qaytadi (`expense_back`) va yangisi yoziladi; o'chirishda pul joyiga
  qaytadi. Jurnalga yozilmagan eski chiqimning puliga tegilmaydi.
* Davr kartochkalari va "Tarkib" — ilovadagi `CashSummary` kabi YALPI:
  bekor qilingan chiqim alohida kirim ("Bekor qilinganlar qaytdi"), shuning
  uchun tarkib yig'indisi kartochkalarga va ilovadagi raqamlarga teng.
  Turkumlar ko'p bo'lsa kichiklari "Boshqalar"ga yig'iladi.
* Yozish yopiq: obuna to'xtagan (qoidalar ham rad etadi — `NOT_SUSPENDED`),
  internet yo'q (veb-sahifada yuborilmagan pul yozuvi sahifa bilan
  yo'qolishi mumkin), egasi aniqlanmagan. Yozuv kutilayotganda sahifani
  yopishdan oldin brauzer ogohlantiradi; aloqa sekin bo'lsa oyna ochiq
  turadi — ikki marta yozilmasin. Qoidalar joylanmagan bo'lsa xarajat
  pulsiz (eski usulda) yoziladi, kirim va pul olish yopiq.
* Kassadagidan ko'p chiqim rad etilmaydi (ilovadagidek) — oynada
  ogohlantiriladi, manfiy qoldiq qizil ko'rinadi.
* Qo'ldagi pul chegarasi — "Ishxonam qoidalari"dagi `handLimitEnabled` /
  `handLimit` (yoqilgan bo'lsa belgi chiqadi).
* **Qoidalar bilan moslik sinovi:** `cash.test.ts` kabinet yozuvlarini
  `firebase/test/cabinet-writes.json` ga yozadi (`UPDATE_FIXTURE=1`);
  emulyator sinovi (`rules.test.mjs`) aynan shu yozuvlar ega nomidan
  qabul qilinishini, to'xtatilgan biznesda va xodim nomidan rad
  etilishini tekshiradi. Baza qoidalari o'zgarmadi.

### Xodimlar (2026-12-13)

`/kabinet/xodimlar` — jamoa: jonli ko'rsatkichlar (faol xodimlar, davrda
kim ishladi, xodimlar qo'lidagi pul, ishbayi — bosh sahifadagi raqam bilan
bir xil), "Kim qancha ishladi" (eng ko'p 8 kishi), bo'limlar qamrovi (qaysi
bo'limni hech kim ochmaydi), jamoa jadvali (holat filtri; qidiruv — ism,
telefon, lavozim, apostrofsiz; 10 qatordan sahifalab; filtr va qidiruv
URL'da). `/kabinet/xodimlar/:id` — xodim kartasi: kunlik ish grafigi (ish
turlari bo'yicha), ish va ishbayi tafsiloti (yig'indisi ishbayi raqamiga
teng), qo'lidagi pul va oxirgi harakatlar (shu yerdan kassaga qabul
qilish), maosh turi, vakolatlar.

* **Yaratish, PIN va o'chirish — backend orqali** (PIN bcrypt bilan
  hash'lanadi, telefon indeksi mijozga berk tugunda): `POST /employees`
  (3 qadam: ma'lumotlar → vakolatlar → maosh, ilovadagi bilan bir xil;
  maosh ixtiyoriy), `POST /employees/:id/pin` (kirish qulfini ham
  ochadi), `DELETE /employees/:id` (sessiyalar bekor qilinadi; ish
  tarixi, kassa jurnali va qo'ldagi pul qoladi). PIN faqat natija oynasida
  bir marta ko'rinadi — oyna tasodifiy bosish bilan yopilmaydi.
* **Ism, bloklash, vakolat va maosh turi — to'g'ridan-to'g'ri bazaga**,
  ilovadagi `EmployeeService` / `PayrollService` bilan aynan bir xil
  yozuvlar (`lib/cabinet/staff.ts`): vakolatlar BITTA `update()` da va
  faqat ma'lum kalitlar (yangi versiyadagi noma'lum vakolat o'chib
  ketmaydi); maosh turi `payroll_staff/{e}` ni butunlay almashtiradi.
  Oyna ochiq turganda xodim boshqa joyda o'chirilsa — saqlash rad etiladi
  (faqat `active` dan iborat "arvoh" yozuv paydo bo'lmaydi).
* Vakolat, bo'lim va tayyor to'plamlar ro'yxati Dart manbalari
  (`staff_permission.dart`, `work_section.dart`, `access_preset.dart`)
  bilan sinovda solishtiriladi — ilovada yangi vakolat qo'shilsa, sinov
  yiqiladi.
* Ishbayi bosh sahifadagi `salaryCost.piece` bilan aynan bir xil
  hisoblanadi (sinov bilan): faqat faol va maosh turi belgilangan
  xodimlar; qayta yuvish jarimasi qat'iy oylikdagilardan ham ayiriladi.
* Holatlar: "Eski PIN" (8 xonadan qisqa — `GET /employees/pin-status`),
  "Kirish yopiq" (ko'p xato PIN — `lockedUntil`), "Vakolat yo'q",
  "Bloklangan". Oxirgi faollik — `GET /cabinet/employees` (Firebase Auth).
* Yozish yopiq: obuna to'xtagan, internet yo'q, egasi aniqlanmagan (Kassa
  bilan bir xil). Qoidalar sinovi: 8 ta yangi yozuv `cabinet-writes.json`
  da — ega nomidan o'tadi; to'xtatilgan biznesda va xodim nomidan (o'ziga
  vakolat yoki maosh yozishga urinish) rad etiladi. Baza qoidalari
  o'zgarmadi.

### Maosh (2026-12-14)

`/kabinet/maosh?oy=YYYY-MM` — oy bo'yicha har bir xodimning hisobi
(ilovadagi "Maosh" sahifasi bilan AYNAN bir xil hisob,
`lib/cabinet/payroll.ts` ↔ `payroll.dart` / `payroll_math.dart`):
hisoblangan, berilgan, qoldiq va "oy yopildi X/Y" ko'rsatkichlari; oy
tarkibi (qat'iy, ishbayi, bonus, jarima) va to'lov chizig'i; bo'limlar
bo'yicha (bosilsa jadval filtrlanadi); kunlik ishbayi grafigi; "Bugun"
(kim qancha ishlab topdi); xodimlar jadvali (bo'lim va holat filtri,
qidiruv, 10 qatordan sahifalab, filtrlar URL'da). `/kabinet/maosh/:id` —
xodimning oylik hisobi: hisob qatorlari (yig'indisi = jami hisoblangan),
avans va oylik, natija, to'lovlar, bonus/mukofot/jarima, kunlar bo'yicha
ish (grafik + jadval).

* **Formula** (o'zgarmadi): hisoblangan = qat'iy + ishbayi + bonus +
  mukofot − jarima − qayta yuvish jarimasi; qoldiq = hisoblangan − berilgan.
  Ro'yxatga kiradi: faol xodimlar va oyda ishi, to'lovi yoki bonus/jarimasi
  bo'lgan har qanday xodim (o'chirilganlar — yo'q). Saralash, bo'limlar
  (eng ko'p topgan ish turi bo'yicha) va yashil oylar ilova bilan bir xil.
* **Umumiy qoldiq** — faqat qoldig'i bor xodimlar yig'indisi; ortiqcha
  berilgan pul ALOHIDA ko'rsatiladi (birining ortiqchasi boshqasining
  qoldig'ini yopmaydi). Ilovada sof farq ko'rsatiladi — kabinet aniqroq,
  hisobning o'zi bir xil.
* **Yozuvlar ilovadagi `PayrollService` bilan aynan bir xil**: avans/oylik
  (`payroll_payments`; kassa yoqilgan bo'lsa — `salary` kassa harakati va
  `payroll_self`), to'lovni o'chirish (kassadan berilgan bo'lsa pul kassaga
  qaytadi — `salary_back`), bonus/mukofot/jarima (`payroll_adjustments` +
  `payroll_self`, kassaga tegmaydi), oyni yopish (qolgan oylik kassadan
  beriladi va oy belgilanadi — BITTA yozuvda), qayta ochish.
* **Ilovadagi shartlar**: avans va oylik — maosh turi belgilangan va oy
  yopilmagan bo'lsa; bonus, mukofot, jarima va oyni yopish — kassa yoqilgan
  va oy maosh hisobida bo'lsa (2026-12 dan). Kassa holati aniqlanmaguncha
  pul yozilmaydi. O'chirishdan oldin yozuv hali borligi tekshiriladi (ikki
  marta qaytarilmaydi). Joriy oyni yopishda ogohlantirish chiqadi.
* Kassa jurnalida bekor qilingan maosh: "Maosh to'lovi bekor qilindi:
  Avans · 2026-12" (izohdagi takror ko'rsatilmaydi; bazadagi yozuv —
  ilovadagi kabi).
* Qoidalar sinovi: 10 ta yangi yozuv `cabinet-writes.json` da — ega nomidan
  o'tadi; to'xtatilgan biznesda va xodim nomidan rad etiladi (jami 263
  holat). Baza qoidalari o'zgarmadi.

### Hisobotlar — Excel va PDF (2026-12-14)

`/kabinet/hisobotlar` — davr URL'da (`kun`, `dan`/`gacha`, `oy` — bosh
sahifadagidek). "To'liq hisobot" (barcha bo'limlar bitta faylda) va 9 ta
bo'lim: umumiy, tushumlar, chiqimlar, buyurtmalar, xizmatlar, xodimlar ishi,
kassa jurnali, maosh (davr oyi), qarzdorlar (hozirgi holat).
`?hujjat=<bo'lim|toliq>` — hujjatni ochadi (Kassa va Maosh sahifalaridagi
"Hisobot" tugmasi shu havola; yopilganda o'sha sahifaga qaytadi).

* **Model** — `lib/cabinet/report.ts`: ma'lumotdan bitta `ReportDoc`
  (bo'limlar → ko'rsatkich guruhlari, jadvallar, izohlar). Excel ham, ekran
  va PDF ham SHU modeldan chiziladi — ikki xil hisob yo'q. Kirish
  `useDashboard` + `usePayrollMonth` dan (`reports/data.ts`), shuning uchun
  raqamlar bosh sahifa, Kassa va Maosh bilan aynan bir xil. Sinovlar
  (`report.test.ts`): kunlar yig'indisi = davr tushumi, to'langan + qarz =
  yakuniy narx, xodimlar ishbayi = bosh sahifadagi ishbayi, kassa jurnali
  sofi = kirdi − chiqdi, maosh qoldig'i va h.k.; NaN yo'qligi; bo'sh biznes.
* **Excel** — `lib/cabinet/xlsx.ts`: qo'lda yozilgan OOXML (yangi kutubxona
  yo'q), ZIP siqish brauzerning `CompressionStream` bilan (bo'lmasa —
  siqilmagan). Har jadval alohida varaq: sarlavha, muzlatilgan sarlavha
  qatori, filtr, A4 (kenglikka sig'adi, keng jadval — yotiq), har sahifada
  sarlavha qatori; sanalar haqiqiy Excel sanasi; jami qatori
  `SUBTOTAL(9, …)` formulasi (filtrlansa — ko'rinayotganlar jami).
  `Xulosa` varag'ida ko'rsatkichlar. Excel 2016 da tekshirildi: fayllar
  tiklashsiz ochiladi, formulalar qayta hisoblanganda farq 0.
* **PDF** — brauzerning chop etish oynasi ("PDF sifatida saqlash"):
  `@page` A4, keng bo'limlar yotiq sahifada (`page: wide`), jadval sarlavhasi
  har sahifada takrorlanadi; ekrandagi uzun jadvallar 25 qatordan
  yig'iladi, chop etishda hammasi chiqadi. Hujjat ochiq paytda
  `document.title` = fayl nomi (saqlanadigan PDF nomi shu).
* **Fayl nomi**: `Biznes-nomi_bo'lim_davr.xlsx` (masalan
  `Toza-Gilam_hisobot_2026-12.xlsx`, `…_kassa_2026-12-01_2026-12-14.xlsx`).
* Ma'lumoti o'qilmagan bo'lim (baza qoidalari joylanmagan) hujjatga
  kirmaydi va izohda aytiladi; oflayn bo'lsa — "oxirgi yuklangan
  ma'lumot" izohi. Qayta yuvish jarimasi: bosh sahifa va "Xodimlar ishi"da
  ishbayidan ayirilgan, Maoshda "Jarimalar" qatorida — hujjatda shu
  izohlanadi.
* Sahifa alohida bo'lak bo'lib yuklanadi (`React.lazy`) — kabinetning
  qolgan qismi og'irlashmaydi.

### Buyurtmalar (2026-12-15)

`/kabinet/buyurtmalar` — uch ko'rinish: **Ishda** (kechikkanlar birinchi),
**Davr bo'yicha** (qabul yoki topshirilgan sana), **Qarzdorlar**. Har birida
ko'rsatkichlar, filtr chiplari, saralash, 20 talik sahifalar va Excel.

* Qidiruv: № — bazadan bitta yozuv; to'liq telefon — shu mijozning
  buyurtmalari (indeks) va mijoz xulosasi; ism, manzil, xizmat — ro'yxat
  ichida (kirill/lotin, tutuq belgisining har xil shakli bir xil).
* Buyurtma kartasi: mijoz, sanalar, xizmatlar, to'lov (ilovadagi qoidalar
  bilan), izohlar va tarix — tarix faqat karta ochilganda o'qiladi; eski
  yoki qisman yozilgan tarixda asosiy bosqichlar buyurtmaning o'zidan.
* Bosh sahifa ro'yxatlaridan kartaga havola; yopilganda o'sha ro'yxatga
  qaytiladi. Telefondagi pastki menyuda «Xabarlar» o'rnida.

### Firebase o'qishlarini tejash (2026-12-15)

`LiveStore`: bir xil so'rovga bitta tinglovchi (takrorlanmaydi); oxirgi
obunachi ketgach tinglovchi darhol yopilmaydi — **5 daqiqa** kutadi (eng
ko'pi 24 ta, eskisi birinchi yopiladi). Bosh sahifa → Hisobotlar → Kassa
o'rtasida yurganda ma'lumot qayta yuklanmaydi. Excel/PDF fayllar ekranda
allaqachon yuklangan ma'lumotdan yasaladi — alohida "hammasini yuklash"
so'rovi yo'q; Hisobotlar sahifasi hujjatda bo'lmagan taqqoslash davrini
o'qimaydi.

## Ilova qonuniyatlari, ombor va bo'lib topshirish (2026-11)

| Narsa | Qayerda | Izoh |
|---|---|---|
| Qonuniyatlar | `tenants/{t}/settings/policies` | A'zo o'qiydi, faqat ega yozadi. Maydon yo'q bo'lsa — standart qiymat (eski xatti-harakat). `PolicyCenter` jonli kuzatadi |
| Xizmat holati | `items/{k}/status` | Yangi: `navbatda`. Eski ilova noma'lum holatni "Yuvilmoqda" deb ko'radi — zararsiz |
| Yuvish boshlangan payt | `items/{k}/washStartedAt` | "12 daqiqadan beri yuvilmoqda" |
| Bo'lib topshirish | `items/{k}/handedAt/By/ByName`, `orders/{id}/prepaidAmount` | Holat "Tayyor" bo'lib qoladi — eski ilova ham to'g'ri ko'radi |
| Bo'lib topshirishdagi pul | `order_history`, `type: partial_delivery`, `amount`, `method` | Tushum shu kunga qo'shiladi (ilova va kabinet bir xil hisoblaydi); oxirgi topshirishdagi `deliveryPaidAmount` ga kirmaydi |
| Omborxona | hisoblanadi | `yetgazishga_tayyor` + `readyAt` dan `warehouseDays` (15) o'tgan. Bazaga yozilmaydi |
| Doimiy mijoz | `orders.orderByChild('customerPhone').limitToLast(1)` | Indeks qoidalarda. Qoidalar joylanmagan bo'lsa (sozlamalar tuguni o'qilmasa) so'rov umuman yuborilmaydi |

Qoidalar va ularning emulatordagi sinovi: `firebase/rules.mjs`,
`firebase/test/rules.test.mjs` (109 ta holat).

## Maosh (2026-11-20)

Maqsad: boshqaruvchi har bir xodimning oylik hisobini (qat'iy oylik +
ishbayi − avanslar) va bugungi ishini ("Yuvdi: 124 m² · 41 m · 4 kichik")
ko'radi; hisobotdagi sof foyda maoshni ham hisobga oladi.

| Narsa | Qayerda | Izoh |
|---|---|---|
| Ishbayi narxlari | `payroll_rates` | Har bir xizmat uchun 1 birlikni yuvish/qadoqlash narxi (kichik/katta — alohida), dastavchik `courierPct`, dispetcher `dispatcherMode` (`percent` — topshirilganda yakuniy narxdan / `fixed` — yaratilgan kuni har buyurtmaga). Hamma a'zo o'qiydi: ish bajarilgan PAYTDA telefon shu narx bilan hisoblaydi, ya'ni narx o'zgarsa o'tgan kunlar qayta hisoblanmaydi. `PayrollCenter` jonli kuzatadi |
| Xodim maoshi | `payroll_staff/{e}` | `type`: `piece` / `fixed` / `mixed`, `monthly`, `pieces` (wash, pack, courier, dispatch). Faqat ega |
| Kunlik ish | `work_days/{yyyymmdd}/{e}` | `ServerValue.increment` bilan yig'indi: `wash/{birlik}`, `washN`, `washPay`, `pack…`, `deliverN/Sum/Pay`, `createN/Pay`, `dispatchN/Sum/Pay`, `rewashN/Pay`. Bir oy = ~30 kichik yozuv (tarixni yuklash shart emas). Buyurtma yozuvidan ALOHIDA va "yubor va kutma": u buyurtma bilan ishlashni hech qachon to'xtatmaydi |
| Kvitansiya | `items/{k}/washCredit`, `items/{k}/packCredit`, `orders/{id}/createCredit` | Kim, qaysi kun, qancha. Qayta yuvishda AYNAN shu summa yuvgan xodimdan bugungi kunga ushlanadi (`rewashPay`) va kvitansiya o'chiriladi; o'lcham keyin tuzatilsa — farq o'sha kunga; buyurtma o'chirilsa — dispetcher ulushi qaytariladi |
| Ogohlantirish | `warnings/{e}/{id}` | Xizmat qayta yuvishga qaytganda uni YUVGAN xodimga (kvitansiyadan, eski xizmatlarda — tarixdan). Xodim faqat o'zinikini o'qiydi va `seenAt` qo'yadi; qo'ng'iroq oldida qizil "!" |
| To'lovlar | `payroll_payments/{id}` | `advance` / `salary`, `month` ("2026-11"). Qoldiq = hisoblangan − berilgan |

Ishbayi faqat tranzaksiya TASDIQLANGACH yoziladi (`_transact(onCommitted)`):
boshqa xodim xizmatni allaqachon o'tkazgan bo'lsa, ikkinchi marta
yozilmaydi. Qoidalar joylanmagan bo'lsa (`payroll_rates` o'qilmaydi) ish
hisobi UMUMAN yozilmaydi — keyin qaytariladigan yozuv "yo'q joydan"
ayirilib, manfiy son chiqmasin.

Hisobotdagi maosh — hisoblash usuli: davr kunlariga qat'iy oylikning
ulushi (har kun — oyning 1/kunlar_soni, kelajak kunlarsiz) + shu
kunlardagi ishbayi. Faqat ega ko'radi.

«Oylik hisob» kartasidagi qatorlar (2026-12-15) sof funksiyada
(`accountLines`) — kabinetdagi bilan bir xil. Dastavchikda «Yetkazish»
(topshirish ulushi) va «Olib kelish» alohida qator; sinov: har qanday maosh
turida qatorlar yig'indisi = «Jami hisoblangan». Hisob qoidalari o'zgarmagan.

## ERP yangilanishi: kassa, chiqim turkumlari, oy yopish (2026-12-09)

Foydalanuvchi qarorlari: kassa **naqd va karta alohida + jami**; avans va
oylik **kassadan chiqim**; oy oxirida qolgan oylik berilib **oy yopiladi**
(kalendarda yashil, hisob muzlatiladi); qadoqlanmaydigan xizmat **faqat
maoshda** hisobga olinadi (ish oqimi o'zgarmaydi).

| Narsa | Qayerda | Izoh |
|---|---|---|
| Kassa qoldig'i | `cash_balance/kassa/{naqd,karta}` | Faqat ega o'qiydi va yozadi (tranzaksiya). Bosh sahifa va Kassa sahifasi BITTA jonli nusxadan (`CashCenter`) o'qiydi — tugun bir necha raqamdan iborat |
| Qo'ldagi pul | `cash_balance/hand/{e}/{naqd,karta,name}` | Dastavchik mijozdan olgan pul. Xodim faqat O'ZINIKINI o'qiydi/yozadi. Boshqaruvchi "X SO'MNI QABUL QILISH" bosganda qo'ldan kassaga o'tadi; qabul qilinmasa keyingi kunlarga qo'shilib boradi |
| Kassa jurnali | `cash_moves/{id}` | FAQAT qo'shiladi (`at`, `employeeId` indekslari). Turlari: `collect`, `accept`, `income`, `withdraw`, `expense`, `expense_back`, `salary`, `salary_back`. Xodim faqat o'z nomidan `collect` va qo'lidagi puldan (`source: hand`) chiqim yoza oladi |
| Chiqim turkumlari | `expense_categories/{id}/{name,sort}` | Ega boshqaradi, hamma o'qiydi. Yozilmagan bo'lsa standart ro'yxat (`ExpenseCategory.defaults`). Turkumsiz eski chiqimlar va o'chirilgan turkumdagilar "Boshqa"da |
| Chiqim manbai | `expenses/{id}/{categoryId,categoryName,source,method,employeeId,employeeName,cash}` | Ega — kassadan (naqd/karta); xodim — qo'lidagi naqd/karta yoki shaxsiy pulidan (kassaga tegmaydi). Tahrirlashda manba o'zgarmaydi; eski yozuvlar (`cash` yo'q) kassaga ta'sir qilmaydi |
| Bonus / mukofot / jarima | `payroll_adjustments/{id}` | `kind`: `bonus`/`reward`/`fine`, `month` ("2026-12"). Faqat ega |
| Oy yopish | `payroll_closed/{e}/{yyyy-mm}` | `accrued`, `paid`, `at`. Yopilgan oyda to'lov/tuzatish o'chirilmaydi; "Qayta ochish" mumkin |
| Xodimning o'z hisobi | `payroll_self/{e}/{yyyy-mm}` | `advance`, `salary`, `bonus`, `reward`, `fine` — xodim "Faoliyatim"da faqat O'ZINIKINI o'qiydi (butun to'lovlar ro'yxati unga ochilmaydi) |
| Oylik yig'indi | `work_months/{yyyymm}/{e}` | `work_days` ning oylik nusxasi: oy hisobi uchun ~30 ta kunlik yozuv o'rniga BITTA yozuv o'qiladi. Qoidalar joylangan oydan KEYINGI oydan ishonchli (`CashCenter.monthsFrom`); undan oldingi oylar kunlik yozuvlardan yig'iladi |
| Xizmatlar bo'yicha ish | `work_days/.../{wp,pp,rp}/{productId}/{unit}/{n,q,s,p}` | Soni, hajmi, summasi, ishbayisi — "Ish jarayoni" va xodim qatorlari xizmat nomi bilan chiqadi |
| Ishbayi sozlamasi | `payroll_rates/products/{p}/noPack`, `payroll_rates/pickupPct` | Qadoqlanmaydigan xizmat (qadoqlash narxi so'ralmaydi); dastavchikka olib kelish % (yetkazish % — `courierPct`). Dispetcher ulushi (qat'iy yoki %) TOPSHIRILGANDA hisoblanadi |
| Dastavchik biriktirish | `orders/{id}/{courierId,courierName}` | Biriktirilmagan "Olib kelish" buyurtmasi HAMMA dastavchikka, biriktirilgani faqat o'sha dastavchikka ko'rinadi (faqat dastavchiklar uchun filtr; boshqaruvchi hammasini ko'radi) |
| Tezkor ogohlantirish | `alerts/{e}/{id}` | "Mijoz qo'ng'iroq qildi": istalgan a'zo yaratadi, xodim faqat o'zinikini o'qiydi, `seenAt` qo'yadi va o'chiradi. Faqat ilova ichida (push yo'q) |
| "Olib kelindi" | `orders` indeksi `pickedUpAt` | Bosh sahifadagi "Savdo jarayoni" boshqa davr uchun shu indeks bo'yicha so'raydi |

### Qoidalar joylanmaguncha

Eski qoidalar noma'lum kalitli BUTUN yozuvni rad etadi — yangi maydon
bilan birga zarur hisob ham yo'qolardi. Shuning uchun yangi yozuvlarning
barchasi `CashCenter.ready` ga bog'langan: ilova `cash_balance` ni
o'qishga urinadi, `permission-denied` bo'lsa — qoidalar hali eski
(15 daqiqadan keyin bir marta qayta tekshiradi). Holat qurilmada
saqlanadi: internetsiz ochilganda ham oxirgi ma'lum qiymat ishlaydi.
Ungacha ilova avvalgidek ishlaydi (kassa, bonus/jarima, oy yopish,
turkumlarni boshqarish, olib kelish %, "Qadoqlanmaydi" yashirin).

### Firebase'ni tejash

* "Bugun" uchun bosh sahifa buyurtmalarni QAYTA so'ramaydi — qobiqdagi
  jonli ro'yxatdan oladi; faqat kunlik ish hisobi (kichik tugun) o'qiladi.
* Kassa — bitta kichik tugun, butun ilova uchun bitta tinglovchi.
* Oy hisobi — `work_months` (1 yozuv), kunlik yozuvlar faqat oy ichidagi
  "kunlar bo'yicha" ro'yxat uchun.
* Xodim faqat o'z qo'lidagi pul, o'z hisobi va o'z ogohlantirishlarini
  tinglaydi.

### "O'zgarish tarixi"

Buyurtma sahifasidagi "O'zgarish tarixi" bo'limi olib tashlandi
(foydalanuvchi talabi). Lekin `order_history` YOZUVLARI qoldi: hisobotdagi
"pul qaysi kuni olingan" (bo'lib topshirish) va yuvilgan/qadoqlangan
hajm shu yozuvlarga tayanadi.

Qoidalar va emulator sinovlari: `firebase/rules.mjs`,
`firebase/test/rules.test.mjs`.

## Ishxonam qoidalari va yangi vakolatlar (2026-12-10)

Foydalanuvchi qarori: to'rt qoida (har birini ega "Ishxonam qoidalari"da
yoqadi/o'chiradi) va to'rt vakolat (xodim kartasida beriladi).

| Narsa | Qayerda | Izoh |
|---|---|---|
| Qoidalar kalitlari | `settings/policies/{prepaymentEnabled, handLimitEnabled, handLimit, showPiecePay, rewashFineEnabled, rewashFine}` | Standart qiymatda bazaga YOZILMAYDI — eski qoidalar noma'lum kalitni rad etgani uchun yangi ilova qoidalar joylanmaguncha ham saqlay oladi |
| Oldindan to'lov | `orders/{id}/prepaidAmount` + `order_history` turi `prepayment` | Yaratishda yoki "Qabul qilindi"da olinadi (summa + naqd/karta). Bo'lib topshirishdagi bilan BITTA maydon: topshirishda faqat qolgani so'raladi. Tushum o'z kunida sanaladi (ilova va kabinet), pul olgan xodim qo'liga (`collect`) tushadi |
| Qo'ldagi pul chegarasi | faqat ilova | Naqd + karta chegaradan oshsa: Asosiy va Kassa sahifasida ogohlantirish, xodimning "Faoliyatim"ida "kassaga topshiring" |
| Ishbayini ko'rsatish | faqat ilova | O'chirilsa "Faoliyatim"da faqat bajarilgan ish (soni, hajmi); summalar, ishbayi va oylik kartasi yashiriladi |
| Qayta yuvish jarimasi | `work_days/{kun}/{e}/rewashFine`, `work_months/{oy}/{e}/rewashFine`, `warnings/{e}/{id}/fine` | Ishbayi qaytarilishidan TASHQARI yuvgan xodimga yoziladi; oylik hisobdan (`MonthPayroll.accrued`) va maosh xarajatidan ayiriladi |
| Kassa vakolati (`kassa`) | `employees/{e}/permissions/kassa` | Kassir kassani va jurnalni o'qiydi, xodimlar qo'lidagi pulni qabul qiladi (`accept`). Qoidada: kassa faqat OSHADI, boshqa xodim qo'lidagi pul faqat KAMAYADI, tugunni o'chirib bo'lmaydi. Kirim, chiqim, maosh — faqat ega |
| Dastavchik biriktirish (`assign_courier`) | `orders/{id}/{courierId,courierName}` | Biriktirish va almashtirish faqat shu vakolat bilan. Dastavchikning "Men olaman"i o'zgarmagan |
| O'z pulidan chiqim (`hand_expense`) | `cash_moves` (`expense`/`expense_back`, `source: hand`) | Vakolatsiz xodim faqat shaxsiy pulidan chiqim yozadi. Qoidada ham tekshiriladi |
| Mijozlar bazasi (`customers`) | alohida tugun YO'Q | Ro'yxat ekran ochilganda tanlangan davrdagi buyurtmalar + qarzdorlardan hisoblanadi (bir marta o'qish, 10 daqiqa xotirada). Mijoz kaliti — telefonning oxirgi 9 raqami |

### Tartib

1. Yangi APK barcha telefonlarga o'rnatiladi.
2. Ega dispetcherlarga "Dastavchik biriktirish", dastavchiklarga "O'z
   pulidan chiqim", kassirga "Kassa" vakolatini beradi.
3. Shundan keyin `firebase/database.rules.deploy.json` joylanadi.

Qoidalar joylanmaguncha yangi qoidalar saqlanmaydi (standartdagilari
saqlanadi), jarima va kassir imkoniyati ishlamaydi — ilova avvalgidek
ishlayveradi.

## Faoliyatim: kasblar bo'yicha ko'rsatkichlar va ulush kvitansiyalari (2026-12-10)

Foydalanuvchi talabi: dastavchik olib kelgan buyurtmasini "Faoliyatim"da
DARHOL ko'rsin ("Olib keldim", "Yetgazdim", "Jami ishbayi"); narxi keyin
aniqlansa — "tez orada"; ko'rsatkich bosilsa tanlangan davrdagi
buyurtmalar va har biridan qancha ulush qolgani; boshqa kasblar va bir
necha kasbda ishlovchilar uchun ham shunday.

**Olib kelish ulushi vaqti o'zgardi.** Ilgari u buyurtma TOPSHIRILGANDA
yozilardi (shuning uchun bugun olib kelingani "Faoliyatim"da ko'rinmasdi).
Endi:

1. Sexga qabul qilinganda ("Olib kelish → Yuvishda") — o'sha paytdagi
   narxdan yoziladi (o'lchanmagan bo'lsa 0, ro'yxatda "tez orada");
2. narx o'zgarsa (o'lchash, xizmat qo'shish/o'chirish) — farq o'sha kunga
   (oy yopilgan bo'lsa — bugunga) tuzatiladi;
3. topshirishda yakuniy narx bilan yana solishtiriladi;
4. buyurtma o'chirilsa — qaytariladi.

Foiz QABUL QILINGAN paytdagisi (kvitansiyada saqlanadi). 2026-12-10 dan
oldin olib kelinganlar uchun ulush avvalgidek topshirishda yoziladi.

| Narsa | Qayerda | Izoh |
|---|---|---|
| Olib kelish kvitansiyasi | `orders/{id}/pickupCredit` `{by, name, day, sum, pay, pct}` | `work_days` ga yozilganning aynan nusxasi; tuzatishlar shu bilan hisoblanadi |
| Topshirish kvitansiyalari | `orders/{id}/deliverCredits/{kalit}` `{by, name, day, sum, pay, pct, at}` | Har bir topshirish (bo'lib topshirish ham) alohida |
| Dispetcher kvitansiyasi | `orders/{id}/dispatchCredit` | Topshirilganda (avvalgidek), endi buyurtmada ham saqlanadi |
| Qayta yuvishda qaytarilgan | `items/{k}/rewashedCredit` `{…, rday, fine}` | Asl yuvish o'z kunida, ushlanma va jarima qaytarilgan kunda ko'rinadi |

Qoidalar o'zgarmaydi: `orders` ichidagi maydonlar tekshirilmaydi,
`work_days` maydonlari manfiy tuzatishni qabul qiladi.

**Ekran.** Har kasb — alohida karta, bosiladigan ko'rsatkichlar bilan:
Buyurtma qabul qilish (Qabul qildim / Topshirildi), Yetkazish (Olib keldim
/ Yetgazdim), Yuvish (Yuvdim / Qayta yuvish), Qadoqlash (Qadoqladim) va
"Jami ishbayi". Bir necha kasbda — shu davrda ishi borlari birinchi;
pastdagi "Hisoblangan ish haqi" kasblar bo'yicha taqsimot bilan.
Summalar — ish hisobidan (`work_days`, maosh shundan), soni va ro'yxatlar
— buyurtmalardagi kvitansiyalardan (`buildWorkLists`). Ro'yxat uchun:
FAOL buyurtmalar + davr boshidan (o'tgan davrda — davr oxiridan yana 31
kun ichida) topshirilganlar. Kvitansiyasiz eski yozuvlar joriy foizdan
taxminiy ("≈") ko'rsatiladi. "Ishbayini ko'rsatish" o'chiq bo'lsa — faqat
soni va ro'yxat, ulushlarsiz.

---

## Xabarlar auditoriyasi, Telegram bot, qoʻllanma videolari va yangi versiyalar (2026-12-10)

Qoʻngʻiroq (🔔) endi uch narsani koʻrsatadi: CSCRM xabarlari, ilovadan
foydalanish boʻyicha **qoʻllanma videolari** va (ilova eskirgan boʻlsa)
**yangi versiya**. Xabar yuborishni hozircha faqat super-admin paneli
qiladi (biznes egasining oʻz xodimlariga xabari — keyingi bosqich).

### Kimga (auditoriya)

| Guruh | Kim |
|---|---|
| `managers` — Boshqaruvchilar | biznes egasi (`role: owner`) |
| `yangi` — Qabul, `yuvish`, `qadoqlash`, `yetgazma`, `ombor` | xodim, `employees/{id}/sections` dagi boʻlimlari boʻyicha |

`'all'` — hammaga. Xabar va video bir nechta guruhga berilishi mumkin.
Kim qaysi guruhda ekanini **server bazadan** aniqlaydi
(`services/viewer.ts`), ilovaning soʻziga ishonilmaydi:

* `/license/messages` — har soʻrovda; begona guruhdagi xabar va video
  javobga umuman tushmaydi.
* Push — token roʻyxatga olinganda (har ilova ochilishida) guruhlar
  tokenga yoziladi (`push_tokens/{token}`: `groups`, `build`). Guruhi nomaʼlum (eski)
  token faqat "Hammaga" xabarini oladi — begona boʻlimga bildirishnoma
  ketmaydi. Boʻlim oʻzgarsa — keyingi ochilishda yangilanadi.

### Koʻrinish va tugma

* **Oddiy** — odatdagi karta. **Reklama** (`style: 'promo'`) — rangli
  banner; ilova ochilganda eng yangi koʻrsatilmagan reklama **bir marta**
  pastki oynada chiqadi (boshqa sahifa ochiq boʻlsa — keyingi safar).
  Koʻrsatilganlar qurilmada (`promo_shown_ids`), u oʻqilgan hisoblanadi.
* **Tugma** (`action`): `video` (qoʻllanma videosi), `release` (yangi
  versiya), `link` (`https://` havola, yorligʻi bilan). Bazada video ID
  saqlanadi, havolani server **har soʻrovda** quradi: video oʻchirilsa
  yoki bot oʻchiq boʻlsa tugma oʻzi yoʻqoladi, xabar qoladi. Ilova ham
  faqat `https://` ni ochadi (ikkinchi qavat).

### Telegram bot

Videolar va APK fayllari Telegram serverlarida turadi — bazada faqat
`file_id`. Bot boshqa joyda ishlatilmaydi.

| Narsa | Qayerda |
|---|---|
| Token | Render env `TELEGRAM_BOT_TOKEN` va lokal `backend/.env`. Kodda, git'da, loglarda yoʻq; xatolarda ham chiqmaydi |
| Webhook | `POST /api/v1/telegram/webhook` (soʻrovlar cheklovidan oldin). Telegram `x-telegram-bot-api-secret-token` yuboradi = HMAC(`TELEGRAM_BOT_TOKEN`, `cscrm-telegram-webhook`) — faqat serverdagi tokendan (ilovadagi kalitdan EMAS: u APK'dan chiqarib olinishi mumkin); boshqasi — 401. Token almashtirilsa kalit ham o'zgaradi, servis qayta ishga tushganda webhook yangidan o'rnatiladi. Sarlavha loglarda yashiriladi |
| Oʻrnatish | `initTelegram()` — faqat prod'da, servis ishga tushganda: `setWebhook` (`RENDER_EXTERNAL_URL`), buyruqlar, tavsif. Lokal server webhook'ni oʻgʻirlamaydi |
| Maʼlumot | `telegram/` — faqat server (qoidalar: oʻqish/yozish yopiq): `admins/{tgId}`, `link_codes/{kod}`, `videos/{id}`, `releases/{id}` |

**Bot boshqaruvchisi** (video va APK yuklay oladigan Telegram hisobi)
paneldan bogʻlanadi: "Telegram hisobini bogʻlash" → bir martalik havola
(`t.me/<bot>?start=link_<kod>`, 15 daqiqa, bir marta). Faqat
`admins.manage` (bosh admin) — chunki bot boshqaruvchisi APK tarqatadi.

**Kimga nima javob beradi.** Faqat shaxsiy chat. Oddiy foydalanuvchining
yuborgan media/matni saqlanmaydi — bosh menyu qaytadi.

**Menyu (2026-12-21).** Xabarlar rasmiy, HTML koʻrinishida (tashqi matn
`esc` dan oʻtadi), menyu tugmasi bosilganda oʻsha xabarning oʻzi
yangilanadi (`editMessageText`) — chat toʻlmaydi.

| Kirish | Javob |
|---|---|
| `/start` | salomlashuv + bosh menyu: 📲 Ilovani yuklab olish (eʼlon qilingan versiya boʻlsa), 🎬 Video darslar, 🌐 Veb-versiya (work.cscrm.uz), 🌍 Sayt, 💬 Aloqa |
| 🎬 Video darslar, `/darslar`, `/start darslar` | boʻlimlar (saytdagidek: Umumiy tanishuv, Biznes egasi uchun, Xodimlar uchun) → darslar roʻyxati (raqam, davomiylik) → dars. Bitta darsli boʻlim — toʻgʻridan-toʻgʻri dars |
| Dars | video `protect_content`, izohda sarlavha, boʻlim, N-dars, davomiylik va qisqa tavsif; ostida «▶️ Keyingi: …» va «📋 Darslar roʻyxati» |
| 📥 Barchasini yuborish (hammasi yoki boʻlim) | fonda (webhook kutmaydi), katalog tartibida bittadan, oraliq 1,1 s; 429 kelsa `retry_after` kutib qayta urinadi; 403 (bot toʻxtatilgan) — toʻxtaydi. Bir chatga bir vaqtda bittadan, butun bot boʻyicha 3 tagacha (`MAX_BULK_CHATS`). Oxirida natija xabari |
| `/start v_<id>` (ilovadagi "Videoni koʻrish") | video, `protect_content` — uzatib, saqlab boʻlmaydi. Katalogdagi dars boʻlsa — dars koʻrinishida |
| `/start v_<dars>` (saytdagi tugma) | shu kalitli eng yangi video; botga hali yuklanmagan boʻlsa — saytdagi sahifasiga havola |
| `/start apk`, `/ilova`, "📲 Ilovani yuklab olish" | eng soʻnggi eʼlon qilingan APK (himoyasiz — oʻrnatish uchun); versiya yoʻq boʻlsa — veb-versiya taklifi |
| 💬 Aloqa, `/aloqa` | Telegram, telefon, sayt |
| `/start link_<kod>` | boshqaruvchi qilib bogʻlaydi |
| Boshqaruvchi video yuborsa | saqlanadi (izohning 1-qatori — nomi), eʼlon qilinmagan; havola qaytadi. Izohdagi `#kalit` saytdagi darsga mos kelsa — qaysi dars ekani, mos kelmasa — ogohlantirish |
| Boshqaruvchi APK yuborsa | versiya fayl nomi/izohidan (`1.1.0-261210143`); yangiroq boʻlsa "📣 Eʼlon qilish" tugmasi |
| `/videolar` (boshqaruvchi) | saytdagi darslardan nechtasi botga yuklangani, yuklanmaganlar kaliti bilan; boshqa qoʻllanma videolari |

**Darslar katalogi** — saytdagi `admin/src/pages/marketing/videos/lessons.json`;
`backend/scripts/sync-shared.mjs` yigʻishdan oldin `src/data/` ga koʻchiradi
(`services/bot-lessons.ts`). Videoning oʻzi Telegram'da: boshqaruvchi uni
`Sarlavha #<dars id>` izohi bilan yuklaydi. Botga yuklanmagan dars menyuda
koʻrinmaydi. Buyruqlar menyusi (`PUBLIC_COMMANDS`, boshqaruvchiga
`ADMIN_COMMANDS`) va tavsiflar servis ishga tushganda yangilanadi.

Takroriy fayl (`file_unique_id`) qayta saqlanmaydi.

### Qoʻllanma videolari

Botga yuborilgan video panelda ("Telegram bot") — nomi, kimlar uchunligi
tahrirlanadi va **eʼlon qilinadi**. Eʼlonda xabar ham yuborilishi mumkin
("Videoni koʻrish" tugmasi bilan, oddiy yoki reklama). Ilovada:
🔔 → "Qoʻllanma videolari" → roʻyxat (faqat oʻz guruhiga moslari).
Kim koʻrgani yozilmaydi.

### Yangi versiyalar

1. `bash tool/build_apk.sh` — build raqami har safar oʻzi oshadi
   (`yyMMddHH` + daqiqaning oʻnligi, masalan `261210143`; Android
   chegarasi 2,1 mlrd ichida). Natija: `build/cscrm-<versiya>-<build>.apk`.
2. Fayl Telegram ilovasidan botga yuboriladi. Bot API orqali yuklash
   chegarasi 50 MB (APK ~60 MB) — shuning uchun server yuklamaydi;
   `file_id` bilan qayta yuborishda chegara yoʻq.
3. "Eʼlon qilish" (botdagi tugma yoki panel). Faqat oxirgi eʼlon
   qilingandan **yangi** build eʼlon qilinadi.

Ilova har soʻrovga `x-app-build` sarlavhasini qoʻshadi
(`services/app_version.dart`). Server:

* `/license/messages` javobidagi `release` — faqat build kichik boʻlsa;
  ilova 🔔 tepasida "Yangi versiya — Yuklab olish" kartasini koʻrsatadi.
* Eʼlon qilinganda push — faqat build'i kichik yoki nomaʼlum tokenlarga.
* Sarlavhasiz (2026-12-10 dan oldingi) ilova uchun javobga matnli xabar
  qoʻshiladi: "Telegram'da @bot ni oching" — u tugmani tushunmaydi.

Shu imkoniyatli birinchi APK qoʻlda oʻrnatiladi; keyingilari bot orqali.

### Qoʻngʻiroqdagi raqam

Oʻqilmagan xabarlar + yangi videolar + yangi versiya. Video eʼloni
xabari bilan kelsa (xabar tugmasi = video havolasi) — bir marta
sanaladi. Koʻrildi belgilari qurilmada (`seen_message_ids`: xabar ID,
`g:<video>`, `r:<versiya>`), hozirgilari roʻyxat boshida, jami 500 tagacha
— bot vaqtincha javob bermasa ham videolar qayta "yangi" boʻlmaydi.

## Veb-versiya: work.cscrm.uz (2026-12-11)

iPhone foydalanuvchilari uchun. Android ilova bilan **bitta Flutter kodi** —
ko'rinish aynan bir xil (veb'da ham Android uslubi qotirilgan:
`AppTheme` → `platform`). Render Static Site (`render.yaml` → `cscrm-work`):
CDN, uxlamaydi, faqat `app/` o'zgarganda qayta yig'iladi.

| Qism | Qanday |
|---|---|
| Kirish | Server tekshiradi: xodim PIN'i — backend, ega paroli — Firebase Auth. Keyin ilova Firebase bilan to'g'ridan-to'g'ri ishlaydi (Android ilovadek), obuna holati — imzolangan javob (Ed25519) |
| Sessiya | Brauzerda saqlanadi (`Persistence.LOCAL`) — "Chiqish" bosilmaguncha |
| Yig'ish | `app/tool/build_web.sh`: Flutter'ni o'zi o'rnatadi, `--csp --no-web-resources-cdn --pwa-strategy=none`; maxfiy kalit berilsa yig'maydi |
| Firebase JS SDK | `web/firebase_loader.js` yuklaydi (FlutterFire'ning ichki skripti CSP'ga zid); versiya — FlutterFire sinagan versiya, yig'ishda qo'yiladi |
| Kesh | Service worker yo'q, `Cache-Control: no-cache` — yangilanish sahifa qayta ochilganda darhol |
| iPhone | "Bosh ekranga qo'shish" (PWA): belgi `icons/apple-touch-icon.png`, kirish oynasida Safari uchun maslahat. iOS 16+ |
| Bildirishnomalar | Web Push (2026-12-15) — qarang «Veb-push». iPhone'da faqat bosh ekranga qo'shilgan ilovada, iOS 16.4+ |
| Veb'da yo'q | Barmoq izi, APK yangilanishi — `AppPlatform.hasNativeFeatures` |
| Server | `x-app-platform: web` — "yangi versiya"/"yuklab olish" yuborilmaydi; CORS: `CORS_ORIGINS=https://work.cscrm.uz` |

**Xavfsizlik sarlavhalari** (`render.yaml`): CSP — skriptlar faqat o'z
serverimiz, `www.gstatic.com` (Firebase SDK), `apis.google.com` (Firebase
Auth yordamchisi); ichki skript va eval yo'q; ulanishlar faqat API,
Firebase Auth va bazaga; `frame-ancestors 'none'`. Shuningdek HSTS,
`X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`,
`Permissions-Policy` (faqat joylashuv), `COOP`, `noindex`.

**Mahalliy sinov:** `bash tool/build_web.sh && node tool/serve_web.mjs`
(`app/` dan) — `render.yaml` dagi sarlavhalar bilan, http://localhost:8098.

**Obuna bloki** endi bazaning o'zida ham (2026-12-15, qarang «Obuna va
bloklash → Baza qoidalarida») — qoidalar joylangach veb-kodni o'zgartirgan
odam ham muddati o'tgan biznesga yoza olmaydi.

---

## Xodim yaratish va vakolat berish (2026-12-11)

Foydalanuvchi talabi: familiya olib tashlanadi, yaratishda maosh ham
belgilanadi, vakolatlar har bosishda Firebase'ga yozilmaydi — keraklisi
tanlanib, **bitta tugma** bilan saqlanadi.

| Qism | Qanday |
|---|---|
| Yangi xodim | Bitta sahifa, uch bosqich: ma'lumotlar (ism, telefon, PIN), vakolatlar, maosh (ixtiyoriy). `POST /employees` — `firstName`, `phone`, `pin`, `sections[]`, `permissions[]`, `pay?` → xodim, PIN hashi, telefon indeksi va `payroll_staff/{e}` **bitta** multi-path yozuvda |
| Familiya | So'ralmaydi va yangi xodimga yozilmaydi. Eski yozuvdagisi ko'rsatishda ism bilan qo'shiladi (`fullName`); ism tahrirlanganda ikkalasi bitta ism bo'lib saqlanadi (`lastName` o'chiriladi). Eski ilova yuborsa — server qabul qiladi |
| Maosh | `pay` shakli `StaffPay.toMap()` va qoidadagi `payroll_staff` bilan bir xil (`backend/src/services/staff-pay.ts`). Javobda `pay: true` — eski server bu maydonni jim tashlab yuborsa, ilova maoshni o'zi yozadi |
| Vakolatlarni o'zgartirish | Xodim sahifasida qisqa karta → «Vakolatlar» ekrani. Belgilar faqat ekranda o'zgaradi, «Saqlash» — **bitta** `update` (`sections/{k}`, `permissions/{k}`: berilgani `true`, olingani o'chiriladi; ilovaga noma'lum kalitlarga tegilmaydi). Saqlanmagan o'zgarish bilan chiqishda so'raladi |
| Tez tanlash | Lavozim andozalari (`models/access_preset.dart`): Yuvuvchi, Qadoqlovchi, Dastavchik, Dispetcher, Kassir, Menejer. Faqat boshlang'ich tanlov — bazaga andoza nomi emas, belgilarning o'zi yoziladi |
| Tartib | Qo'shimcha vakolatlar guruhlarda (`PermissionGroup`): Buyurtmalar, Mijozlar, Pul va hisobot. Pulga yoki qaytarib bo'lmaydigan o'zgarishga tegadiganlari «Muhim» belgili |
| Moslashuv | Matnlar qisqartirilmaydi (tor ekran, katta shrift, kirill); 640 px dan keng ekranda guruhlar ikki ustunda, kontent eni 760 px gacha |
| Xato kodlari | `phone_taken`, `invalid_phone`, `weak_pin`, `invalid_pay`, `invalid_name` — xato tegishli maydon ostida ko'rsatiladi |


---

## Render: tezlik va cheklovlar (2026-12-21)

`cscrm` web-servisi Render'ning **bepul** tarifida: 0,1 CPU, 512 MB, 15
daqiqa kiruvchi soʻrov boʻlmasa uxlaydi (keyingi soʻrov ~1 daqiqa kutadi).
Ish maydoniga oyiga **750 soat** va **5 GB** chiquvchi trafik beriladi. Toʻlov
kartasi ulanmagan boʻlsa, ikkalasidan biri tugashi bilan Render **barcha bepul
servislarni** oy oxirigacha toʻxtatadi (API ham, work.cscrm.uz ham).

| Nima | Qanday |
|---|---|
| Uygʻoq tutish | **UptimeRobot** — har 10 daqiqada `/api/v1/ping`, kecha-kunduz (servis amalda oyiga ~744 soat ishlaydi — 750 ichida, agar ish maydonida boshqa bepul web-servis boʻlmasa). Toʻxtab qolsa, xabar beradi |
| Zaxira ping | `lib/keep-awake.ts`: faqat Render'da (`RENDER_EXTERNAL_URL`), `KEEP_AWAKE` oraligʻida (sukut `6-24`, Toshkent) har 5 daqiqada `GET <RENDER_EXTERNAL_URL>/api/v1/ping`. UptimeRobot bitta tekshiruvni oʻtkazib yuborsa (oraliq 20 daqiqa) ham servis uxlamaydi; qoʻshimcha soat sarflamaydi. `always`, `off` (pullik tarifda) |
| Ulanishlar | `keepAliveTimeout` 120 s, `headersTimeout` 121 s (Render tavsiyasi — proksi qayta ishlatgan ulanish yopilib qolsa 502) |
| Kesh | `lib/memo.ts`: reja narxlari va sayt sozlamalari 60 s xotirada, panel yozganda darhol tozalanadi; xato keshlanmaydi. Server ishga tushganda ikkalasi oldindan oʻqiladi (baza ulanishi ham tayyor boʻladi) |
| Ishga tushish | `npm run start` = `node backend/dist/index.js` (ichma-ich npm yoʻq). Yigʻish oxirida `tools/slim-deploy.mjs` (faqat `RENDER=true`): `admin/node_modules` va backend dev-paketlari oʻchadi — joylash ~2 baravar yengil. Test fayllari `dist` ga tushmaydi (`tsconfig.build.json`) |
| Siqish | Render chegarasi (Cloudflare) Brotli bilan oʻzi siqadi — serverda siqish yoʻq (0,1 CPU ni band qilmaydi) |
| Mintaqa | Jonli servis **Oregon** (`gcp-us-west1`), baza Singapurda. Oʻlchov (2026-12-21, Toshkentdan): bazasiz soʻrov ~0,6 s, bazani oʻqiydigani ~0,85 s. Mintaqani oʻzgartirib boʻlmaydi — faqat yangi servis. Oldin ilova (`app/env/prod.json`) va veb-versiya `cscrm.onrender.com` oʻrniga `cscrm.uz` ga oʻtishi kerak (oʻrnatilgan APK'lar shu manzilga boradi) |
| Video darslar | Manba — GitHub Release `video-darslar`; Render yigʻishda yuklab oladi va sayt `/videos/*` ni oʻzidan beradi — **5 GB trafikka kiradi** (20 dars ≈ 133 MB, tanishuv videosi 17,8 MB). Pleyer `preload="none"`. Botdagi videolar Telegram serverida — Render trafigiga kirmaydi |
