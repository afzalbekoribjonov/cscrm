import type { ReactNode } from 'react';

import { Icon, type IconName } from '@/components/Icon';

import { dayAfter, longDate, monthLabel, numericDate, todayLabel, useNow, weekday } from './clock';

import '@/styles/product-extra.css';

/**
 * Imkoniyatlar va Yuklab olish sahifalaridagi ilova ekranlari.
 *
 * `screens.tsx` dagi kabi har biri ilovaning HAQIQIY ekranidan
 * ko'chirilgan (emulyatordagi namuna biznes skrinshotlari,
 * `video/out/explore`): sarlavha, bo'lim, tugma va yozuvlar ilovadagi
 * bilan bir xil. Ism va summalar o'ylab topilgan, lekin ekranlar
 * bo'ylab bir-biriga mos:
 *   - Kassa 8 253 500 so‘m (naqd 4 129 000, karta 4 124 500) va
 *     "Qo‘llarda 567 000" — bosh ekrandagi bilan bir xil;
 *   - Sardor bugun 3 ta buyurtma topshirgan va 567 000 so‘m olgan —
 *     o'sha pul hozir uning qo'lida (Kassa) va Maosh ro'yxatida;
 *   - Jasurning bugungi ishbayisi 208 750 so‘m — Faoliyatim va Maosh;
 *   - oylik maosh 7 820 605 so‘m — Maosh va kabinet hisobotida.
 */

/* ------------------------------------------------------------------ */
/* Umumiy bo'laklar                                                   */
/* ------------------------------------------------------------------ */

/** Ichki sahifa sarlavhasi: orqaga strelkasi va nom. */
function AppBar({ title, end }: { title: string; end?: ReactNode }) {
  return (
    <div className="ax-appbar">
      <Icon name="arrow-left" />
      <span className="ax-appbar__title">{title}</span>
      {end && <span className="ax-appbar__end">{end}</span>}
    </div>
  );
}

/** Davr tanlagichi — ilovaning deyarli har bir hisob sahifasida. */
function PeriodCard({ now }: { now: number | null }) {
  const today = todayLabel(now);
  return (
    <div className="ax-card ax-row">
      <span className="ax-tile ax-tile--brand">
        <Icon name="calendar" />
      </span>
      <div className="ax-grow">
        <div className="ax-semibold">{today.title}</div>
        <div className="ax-muted ax-small">{today.sub}</div>
      </div>
      <span className="ax-updown">
        <Icon name="chevron-up" />
        <Icon name="chevron-down" />
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Yangi buyurtma                                                     */
/* ------------------------------------------------------------------ */

/**
 * Doimiy mijoz: telefon raqami yozilishi bilan ismi va manzili oxirgi
 * buyurtmasidan o'zi to'ldirilgan.
 */
export function NewOrderFormScreen() {
  const due = dayAfter(useNow(), 3);
  return (
    <div className="ax">
      <AppBar title="Yangi buyurtma" />
      <div className="ax__body">
        <div className="ax-card ax-form">
          <div className="ax-form__title">Mijoz</div>
          <div className="ax-field is-focus">
            <span className="ax-field__label">Telefon raqami</span>
            <Icon name="phone" />
            <span className="ax-field__value">
              <span className="ax-muted">+998</span> 90 123 45 67
              <i className="ax-caret" />
            </span>
          </div>
          <div className="ax-field is-filled">
            <span className="ax-field__label">Ism familiya</span>
            <Icon name="user" />
            <span className="ax-field__value">Ulug‘bek</span>
          </div>
          <div className="ax-field is-filled">
            <span className="ax-field__label">Manzil</span>
            <Icon name="pin" />
            <span className="ax-field__value">Mirzo Ulug‘bek, Buyuk Ipak yo‘li, 12-uy</span>
          </div>
        </div>

        <div className="ax-card ax-form">
          <div className="ax-form__title">Buyurtma</div>
          <div className="ax-switch2">
            <span className="is-on">
              <Icon name="truck" />
              Olib kelish
            </span>
            <span>
              <Icon name="store" />
              O‘zi keldi
            </span>
          </div>
          <div className="ax-hint">Buyurtma avval "Yetgazma → Olib kelish"ga tushadi.</div>
          <div className="ax-field">
            <Icon name="truck" />
            <span className="ax-field__stack">
              <span className="ax-field__small">Dastavchik</span>
              <span className="ax-field__value ax-semibold">Biriktirilmagan — hamma dastavchikka</span>
            </span>
            <span className="ax-updown">
              <Icon name="chevron-up" />
              <Icon name="chevron-down" />
            </span>
          </div>
          <div className="ax-field is-filled">
            <span className="ax-field__label">Topshirish sanasi</span>
            <Icon name="calendar" />
            <span className="ax-field__value ax-field__value--wrap">
              {due ? `${due} · 3 kundan keyin` : '3 kundan keyin'}
            </span>
            <Icon name="close" />
          </div>
        </div>

        <div className="ax-card ax-form">
          <div className="ax-row">
            <span className="ax-form__title ax-grow">Xizmatlar</span>
            <span className="ax-link">
              <Icon name="plus" />
              Qo‘shish
            </span>
          </div>
          <div className="ax-hint">Xizmatlarni hozir yoki keyinroq, sexda qo‘shish mumkin.</div>
        </div>
      </div>
      <div className="ax-bottom">
        <span className="ax-btn ax-btn--brand ax-btn--tall">
          <Icon name="check" />
          Buyurtmani saqlash
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Faoliyatim: xodimning o'z ekrani                                   */
/* ------------------------------------------------------------------ */

const WASHED: { name: string; amount: string; sum: string }[] = [
  { name: 'Gilam yuvish', amount: '112,5 m²', sum: '168 750' },
  { name: 'Kiyim yuvish', amount: '8 kg', sum: '24 000' },
  { name: 'Parda yuvish', amount: '5,5 m', sum: '11 000' },
  { name: 'Adyol yuvish', amount: 'kichik: 1 ta', sum: '5 000' },
];

/**
 * Yuvuvchi Jasurning ekrani. Pastki menyuda faqat ikkita bo'lim —
 * unga faqat «Yuvish» berilgan.
 */
export function ActivityScreen() {
  const now = useNow();
  const today = todayLabel(now);
  return (
    <div className="ax">
      <div className="ax-head">
        <div className="ax-head__text">
          <div className="ax-head__title">Faoliyatim</div>
          <div className="ax-head__sub">Jasur</div>
        </div>
        <div className="ax-head__icons">
          <Icon name="bell" />
          <Icon name="more" />
        </div>
      </div>
      <div className="ax__body">
        <div className="ax-hello">
          <div className="ax-grow">
            <div className="ax-hello__day">{now === null ? 'Bugun' : weekday(now)}</div>
            <div className="ax-hello__date">{now === null ? '\u00a0' : longDate(now)}</div>
          </div>
          {/* Holat qatoridagi soat bilan bir xil. */}
          <div className="ax-hello__time">9:41</div>
        </div>

        <PeriodCard now={now} />

        <div className="ax-card">
          <div className="ax-row">
            <span className="ax-tile ax-tile--sky">
              <Icon name="washer" />
            </span>
            <span className="ax-title">Yuvish</span>
          </div>
          <div className="ax-did">
            <div className="ax-grow">
              <div className="ax-muted">Yuvdim</div>
              <div className="ax-did__value">22 ta</div>
              <div className="ax-plus">+208 750 so‘m</div>
            </div>
            <Icon name="chevron-right" />
          </div>
          <div className="ax-lines">
            {WASHED.map((w) => (
              <div key={w.name} className="ax-line">
                <b>{w.name}:</b> {w.amount}
                <span className="ax-plus">{w.sum} so‘m</span>
              </div>
            ))}
          </div>
          <div className="ax-total">
            <span>Jami ishbayi</span>
            <span className="ax-sum">208 750 so‘m</span>
          </div>
        </div>

        <div className="ax-earned">
          <div className="ax-grow">
            <div className="ax-earned__title">Hisoblangan ish haqi</div>
            <div className="ax-earned__sub">{today.title}</div>
          </div>
          <div className="ax-earned__sum">208 750 so‘m</div>
        </div>

        {/* Oy hisobi — Maosh ekranidagi Jasur bilan bir xil:
            hisoblangan 1 834 250, avans 300 000, qoldiq 1 534 250. */}
        <div className="ax-card">
          <div className="ax-title">{monthLabel(now, 'Shu oy')} — maosh</div>
          <div className="ax-kv2 ax-kv2--row">
            <span>Ishbayi (oy boshidan)</span>
            <span>1 834 250 so‘m</span>
          </div>
          <div className="ax-kv2 ax-kv2--row ax-kv2--line">
            <b>Hisoblangan</b>
            <b>1 834 250 so‘m</b>
          </div>
          <div className="ax-kv2 ax-kv2--row ax-orange">
            <span>Avans olingan</span>
            <span>−300 000 so‘m</span>
          </div>
        </div>
      </div>
      <div className="ax-nav ax-nav--2">
        <span className="ax-nav__item is-on">
          <span className="ax-nav__icon">
            <Icon name="badge" />
          </span>
          Faoliyatim
        </span>
        <span className="ax-nav__item">
          <span className="ax-nav__icon">
            <Icon name="washer" />
            <span className="ax-badge">4</span>
          </span>
          Yuvish
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Kassa                                                              */
/* ------------------------------------------------------------------ */

export function CashScreen() {
  const now = useNow();
  return (
    <div className="ax">
      <AppBar title="Kassa" />
      <div className="ax__body">
        <div className="ax-hero ax-hero--green">
          <div className="ax-hero__label">Kassadagi pul</div>
          <div className="ax-hero__value">8 253 500 so‘m</div>
          <div className="ax-hero__parts">
            <span className="ax-hero__part">
              <Icon name="money" />
              <span>
                <small>Naqd</small>
                <b>4 129 000 so‘m</b>
              </span>
            </span>
            <span className="ax-hero__part">
              <Icon name="card" />
              <span>
                <small>Karta</small>
                <b>4 124 500 so‘m</b>
              </span>
            </span>
          </div>
        </div>

        <div className="ax-card">
          <div className="ax-kv2">
            <span className="ax-semibold">Qo‘llarda (qabul qilinmagan)</span>
            <b className="ax-orange">567 000 so‘m</b>
          </div>
          <div className="ax-kv2 ax-kv2--big">
            <span>Sardor</span>
            <b>567 000 so‘m</b>
          </div>
          <div className="ax-muted ax-kv2__note">Naqd 412 000 · Karta 155 000</div>
          <span className="ax-btn ax-btn--brand ax-btn--tall">
            <Icon name="check" />
            Kassaga qabul qilish
          </span>
        </div>

        <PeriodCard now={now} />

        <div className="ax-flows">
          <div className="ax-flow ax-flow--in">
            <b>Kirim</b>
            <strong>+1 250 000 so‘m</strong>
            <span>naqd 800 000</span>
            <span>karta 450 000</span>
          </div>
          <div className="ax-flow ax-flow--out">
            <b>Chiqim</b>
            <strong>−400 000 so‘m</strong>
            <span>naqd 400 000</span>
            <span>karta 0</span>
          </div>
        </div>

        <div className="ax-section ax-row">
          <span className="ax-title ax-grow">Harakatlar</span>
          <span className="ax-muted ax-small">5 ta yozuv</span>
        </div>
        <div className="ax-card ax-list">
          <div className="ax-item ax-item--top">
            <span className="ax-tile ax-tile--green">
              <Icon name="check" />
            </span>
            <div className="ax-grow">
              <div className="ax-item__title">Kassaga qabul qilindi</div>
              <div className="ax-item__sub">Malika · Naqd</div>
            </div>
            <b className="ax-move ax-move--in">+800 000</b>
          </div>
          <div className="ax-item ax-item--top">
            <span className="ax-tile ax-tile--red">
              <Icon name="doc" />
            </span>
            <div className="ax-grow">
              <div className="ax-item__title">Chiqim: kimyo vositalari</div>
              <div className="ax-item__sub">Kimyo · Naqd</div>
            </div>
            <b className="ax-move ax-move--out">−250 000</b>
          </div>
        </div>
      </div>
      <div className="ax-bottom ax-bottom--pair">
        <span className="ax-btn ax-btn--outline ax-btn--tall ax-red">
          <Icon name="minus-circle" />
          Chiqim
        </span>
        <span className="ax-btn ax-btn--green ax-btn--tall">
          <Icon name="plus-circle" />
          Kirim
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Maosh                                                              */
/* ------------------------------------------------------------------ */

const TODAY_STAFF: { name: string; sum: string | null; verb: string; did: string }[] = [
  { name: 'Jasur', sum: '208 750', verb: 'Yuvdi', did: '112,5 m² · 5,5 m · 8 kg · 1 kichik' },
  { name: 'Sardor', sum: '65 235', verb: 'Topshirdi', did: '3 marta · 567 000 so‘m' },
  { name: 'Malika', sum: '53 125', verb: 'Qadoqladi', did: '90,3 m² · 8 kg' },
  { name: 'Dilnoza', sum: null, verb: 'Qabul qildi', did: '13 ta buyurtma' },
];

export function PayrollScreen() {
  const now = useNow();
  return (
    <div className="ax">
      <AppBar title="Maosh" end={<Icon name="sliders" />} />
      <div className="ax__body">
        <div className="ax-card ax-month">
          <Icon name="chevron-left" />
          <div className="ax-grow">
            <div className="ax-month__title">
              {monthLabel(now, 'Shu oy')}
              <Icon name="chevron-down" />
            </div>
            <div className="ax-muted ax-small">Joriy oy</div>
          </div>
          <span className="ax-muted">
            <Icon name="chevron-right" />
          </span>
        </div>

        <div className="ax-hero ax-hero--blue">
          <div className="ax-hero__label">Shu oy hisoblangan maosh</div>
          <div className="ax-hero__value">7 820 605 so‘m</div>
          <div className="ax-hero__cols">
            <span>
              <small>Berilgan</small>
              <b>1 000 000 so‘m</b>
            </span>
            <span>
              <small>Qoldiq</small>
              <b>6 820 605 so‘m</b>
            </span>
          </div>
        </div>

        <div className="ax-section">
          <div className="ax-title">
            Bugun <i className="ax-live" />
          </div>
          <div className="ax-muted ax-small">4 ta xodim ishladi</div>
        </div>

        <div className="ax-card ax-people">
          {TODAY_STAFF.map((p) => (
            <div key={p.name} className="ax-person">
              <span className="ax-avatar">{p.name[0]}</span>
              <div className="ax-grow">
                <div className="ax-person__top">
                  <b>{p.name}</b>
                  {p.sum ? <span className="ax-plus">+{p.sum} so‘m</span> : <span className="ax-muted">0 so‘m</span>}
                </div>
                <div className="ax-person__did">
                  <span className="ax-muted">{p.verb}:</span> {p.did}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="ax-section">
          <div className="ax-title">Bo‘limlar va xodimlar</div>
          <div className="ax-muted ax-small">Oylik hisob · bosib batafsil ko‘ring</div>
        </div>
        <div className="ax-group-row">
          <span className="ax-tile ax-tile--sky">
            <Icon name="washer" />
          </span>
          <span className="ax-grow">Yuvuvchilar · 1</span>
          <b className="ax-plus">1 834 250 so‘m</b>
        </div>
        <div className="ax-card ax-person">
          <span className="ax-avatar">J</span>
          <div className="ax-grow">
            <b>Jasur</b>
            <div>
              <span className="ax-chip ax-chip--sky ax-chip--sm">Ishbayi</span>
            </div>
            <div className="ax-muted ax-small">Qoldiq: 1 534 250 so‘m</div>
          </div>
          <div className="ax-person__total">
            <b>1 834 250 so‘m</b>
            <span className="ax-muted ax-small">hisoblangan</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Ishxonam qoidalari                                                 */
/* ------------------------------------------------------------------ */

type Rule = {
  icon: IconName;
  tone: 'brand' | 'orange' | 'green';
  title: string;
  sub: string;
  /** Raqam (− 3 +) yoki kalit. */
  control: number | boolean;
};

const RULES: { group: string; rules: Rule[] }[] = [
  {
    group: 'Muddatlar',
    rules: [
      { icon: 'calendar', tone: 'brand', title: 'Topshirish muddati', sub: 'Qabul qilingandan keyin 3 kunda', control: 3 },
      { icon: 'building', tone: 'orange', title: 'Omborxona', sub: 'Uzoq olib ketilmagan buyurtmalar omborga o‘tadi', control: true },
      { icon: 'clock', tone: 'orange', title: 'Omborga o‘tish muddati', sub: 'Tayyor bo‘lganidan 15 kun o‘tgach', control: 15 },
    ],
  },
  {
    group: 'Yangi buyurtma',
    rules: [
      { icon: 'pin', tone: 'brand', title: 'Manzil', sub: 'Ixtiyoriy', control: false },
      { icon: 'wallet', tone: 'green', title: 'Oldindan to‘lov', sub: 'O‘chirilgan — to‘lov topshirishda olinadi', control: false },
    ],
  },
  {
    group: 'Yetgazma',
    rules: [
      { icon: 'pin', tone: 'orange', title: 'Olib kelishda GPS manzil', sub: 'Ixtiyoriy', control: false },
      { icon: 'calendar', tone: 'orange', title: 'Qabul qilishda topshirish sanasi', sub: 'Ixtiyoriy', control: false },
    ],
  },
];

export function RulesScreen() {
  return (
    <div className="ax">
      <AppBar title="Ishxonam qoidalari" />
      <div className="ax__body">
        <div className="ax-info">
          <Icon name="gavel" />
          <span>
            Biznesingizning ish qoidalari: qaysi qadam majburiy, qaysi biri ixtiyoriy. O‘zgarish barcha xodimlarda
            darhol kuchga kiradi.
          </span>
        </div>
        {RULES.map((g) => (
          <div key={g.group}>
            <div className="ax-group">{g.group}</div>
            <div className="ax-card ax-list">
              {g.rules.map((r) => (
                <div key={r.title} className="ax-item">
                  <span className={`ax-tile ax-tile--${r.tone}`}>
                    <Icon name={r.icon} />
                  </span>
                  <div className="ax-grow">
                    <div className="ax-item__title">{r.title}</div>
                    <div className="ax-item__sub">{r.sub}</div>
                  </div>
                  {typeof r.control === 'number' ? (
                    <span className="ax-stepper">
                      <Icon name="minus" />
                      <b>{r.control}</b>
                      <Icon name="plus" />
                    </span>
                  ) : (
                    <span className={`ax-toggle${r.control ? ' is-on' : ''}`} />
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Kirish oynasi — o'rnatilgan ilova shu yerdan ochiladi              */
/* ------------------------------------------------------------------ */

/**
 * Telefon ramkasi `pf--login` sinfi bilan ishlatiladi: ko'k fon holat
 * qatorining orqasidan boshlanadi (ilovadagidek).
 */
export function LoginScreen() {
  return (
    <div className="ax ax--login">
      <div className="ax-login__bg" />
      <div className="ax-login">
        <span className="ax-login__mark">
          <span className="ax-mark">
            <b>CS</b>
            <i>CRM</i>
          </span>
        </span>
        <div className="ax-login__name">CSCRM</div>
        <div className="ax-login__tagline">Xizmat biznesi uchun boshqaruv tizimi</div>

        <div className="ax-login__card">
          <div className="ax-login__title">Tizimga kirish</div>
          <div className="ax-muted ax-small">Telefon raqamingiz va PIN-kod bilan</div>
          <div className="ax-seg ax-seg--login">
            <span className="is-on">
              <Icon name="badge" />
              Xodim
            </span>
            <span>
              <Icon name="store" />
              Boshqaruvchi
            </span>
          </div>
          <div className="ax-field">
            <Icon name="phone" />
            <span className="ax-field__value ax-muted">Telefon raqami</span>
          </div>
          <div className="ax-field">
            <Icon name="key" />
            <span className="ax-field__value ax-muted">PIN-kod</span>
          </div>
          <span className="ax-btn ax-btn--brand ax-btn--tall">Kirish</span>
          <div className="ax-login__note">PIN-kodni unutgan bo‘lsangiz — boshqaruvchingiz yangisini beradi.</div>
        </div>

        <div className="ax-login__foot">
          <span className="ax-muted">Hali hisobingiz yo‘qmi?</span>
          <b>Biznesni ro‘yxatdan o‘tkazish</b>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Kabinet: to'liq hisobot (PDF ko'rinishi)                           */
/* ------------------------------------------------------------------ */

/*
 * Mundarija kabinetdagi "To'liq hisobot" bilan bir xil tartibda.
 * Sof tushum = tushum − chiqim − ishbayi: 13 505 500 − 3 685 000 −
 * 3 320 605 = 6 499 895. Kassa va maosh — ilova ekranlaridagidek.
 */
const TOC: [string, string][] = [
  ['Umumiy hisobot', "Sof tushum: 6 499 895 so'm"],
  ['Tushumlar', "Jami tushum: 13 505 500 so'm"],
  ['Chiqimlar', "Jami chiqim: 3 685 000 so'm"],
  ['Buyurtmalar', 'Topshirildi: 52'],
  ['Xizmatlar', "Jami hisoblangan: 15 065 000 so'm"],
  ['Xodimlar ishi', "Ishbayi (jami): 3 320 605 so'm"],
  ['Kassa jurnali', "Sof o'zgarish: 8 253 500 so'm"],
  ['Maosh', "Hisoblangan: 7 820 605 so'm"],
  ['Qarzdorlar', "Jami qarz: 4 294 000 so'm"],
];

export function ReportDocMock() {
  const now = useNow();
  const month = monthLabel(now, 'Shu oy');
  return (
    <div className="rd">
      <div className="rd-bar">
        <Icon name="close" />
        <div className="rd-bar__titles">
          <b>To&apos;liq hisobot</b>
          <span>Namuna Gilam · {month}</span>
        </div>
        <span className="rd-btn rd-btn--ghost">
          <Icon name="download" />
          Excel
        </span>
        <span className="rd-btn">
          <Icon name="doc" />
          PDF saqlash / chop etish
        </span>
      </div>
      <div className="rd-canvas">
        <div className="rd-paper">
          <div className="rd-head">
            <span className="rd-logo">
              CS<b>CRM</b>
            </span>
            <div className="rd-head__titles">
              <span className="rd-biz">Namuna Gilam</span>
              <span className="rd-title">To&apos;liq hisobot</span>
              <span className="rd-period">{month}</span>
            </div>
            <div className="rd-made">
              <small>Yaratildi</small>
              <b>{now === null ? '—' : numericDate(now)}</b>
            </div>
          </div>
          <div className="rd-toc">
            <div className="rd-toc__title">Mundarija</div>
            {TOC.map(([name, value], i) => (
              <div key={name} className="rd-toc__row">
                <span>
                  {i + 1}. {name}
                </span>
                <span>{value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
