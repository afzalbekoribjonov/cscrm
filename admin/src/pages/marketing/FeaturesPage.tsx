import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { Icon, type IconName } from '@/components/Icon';
import {
  ActivityScreen,
  CashScreen,
  NewOrderFormScreen,
  PayrollScreen,
  ReportDocMock,
  RulesScreen,
} from '@/components/product/extra-screens';
import { BrowserFrame, PhoneFrame } from '@/components/product/frames';
import { OrderScreen } from '@/components/product/screens';
import { useSeo } from '@/lib/seo';
import { useTrialDays } from '@/lib/use-plans';

import '@/styles/pages.css';

/**
 * Imkoniyatlar — ilova qo'llanmasidek tuzilgan sahifa.
 *
 * Har bir bo'lim: biznes egasining savoliga javob beradigan sarlavha,
 * aniq faktlar ro'yxati va ilovaning HAQIQIY ekrani (o'ylab topilgan
 * rasm emas — `extra-screens.tsx` ga qarang). Faktlar yordam markazidagi
 * maqolalardan olingan: saytda faqat ilovada bor narsa yoziladi. Har bir
 * bo'lim oxirida — o'sha maqolaga havola.
 *
 * Sahifa uzun, shuning uchun mundarija bor: kompyuterda chap tomonda
 * qotib turadi va o'qilayotgan bo'limni belgilaydi, telefonda — tepada
 * suriladigan qator.
 */

type Fact = { term: string; text: string };

type Visual =
  | { kind: 'phone'; label: string; screen: ReactNode }
  | { kind: 'browser'; url: string; label: string; screen: ReactNode; frameClass?: string };

type Chapter = {
  id: string;
  /** Mundarijadagi qisqa nom. */
  nav: string;
  title: string;
  lead: string;
  facts: Fact[];
  guide: { title: string; to: string };
  visual: Visual;
};

const CHAPTERS: Chapter[] = [
  {
    id: 'buyurtma',
    nav: 'Buyurtma qabul qilish',
    title: 'Buyurtma bir daqiqada yoziladi',
    lead: "Telefon raqamini yozasiz — doimiy mijozning ismi va manzili oxirgi buyurtmasidan o'zi to'ldiriladi. Olib kelish kerak bo'lsa, buyurtma darhol dastavchiklar ro'yxatiga tushadi.",
    facts: [
      {
        term: "Olib kelish yoki o'zi keldi",
        text: "Mijozdan olib kelinadimi yoki buyumni o'zi keltirdimi — bir tugma bilan tanlanadi.",
      },
      {
        term: 'Dastavchik biriktirish',
        text: "Biriktirilgan buyurtmani faqat o'sha dastavchik ko'radi, biriktirilmaganini — barcha dastavchiklar.",
      },
      {
        term: "Oldindan to'lov",
        text: "Qoidalarda yoqilsa, avans o'sha kunning tushumiga yoziladi; topshirishda mijozdan faqat qolgani so'raladi.",
      },
      {
        term: "Mijoz qo'ng'iroq qilsa",
        text: "Raqamning oxirgi raqamlari yoki ism bilan buyurtma bir zumda topiladi va mas'ul xodimlarga ilova ichida xabar yuboriladi.",
      },
    ],
    guide: { title: 'Yangi buyurtma yaratish', to: '/yordam/buyurtmalar/yangi-buyurtma' },
    visual: {
      kind: 'phone',
      label: "Ilova ekrani: yangi buyurtma — telefon raqami yozilgach doimiy mijozning ismi va manzili o'zi to'ldirilgan",
      screen: <NewOrderFormScreen />,
    },
  },
  {
    id: 'sex',
    nav: "Sexda: o'lchash",
    // Tire qator boshiga tushmasin — oldidagi so'zga bog'langan.
    title: "O'lchamni kiritasiz\u00a0— narx o'zi chiqadi",
    lead: "Sexdagi xodim buyurtmani ochadi, har bir xizmatni o'lchaydi va yuvishni boshlaydi. O'lcham o'zgarsa, buyurtma narxi ham, xodimlar ulushi ham o'zi qayta hisoblanadi.",
    facts: [
      {
        term: 'Beshta hisoblash usuli',
        text: "m² (eni × bo'yi), metr, dona, kg va kichik/katta — har bir xizmatning o'z narxi bilan.",
      },
      {
        term: "Har bir xizmat o'z holatida",
        text: 'Navbatda, yuvilmoqda, qadoqlashda, tayyor. Bitta buyurtmadagi xizmatlar bir-birini kutmay yuradi.',
      },
      {
        term: 'Qayta yuvish',
        text: "Sifatsiz chiqqan xizmat sababi yozilib yuvishga qaytariladi; yuvgan xodimning shu xizmat uchun ishbayisi qaytarib olinadi.",
      },
      {
        term: 'Buyurtma tarixi',
        text: "Kim qabul qildi, kim o'lchadi, kim yuvdi va topshirdi — hammasi saqlanadi.",
      },
      {
        term: 'Omborxona',
        text: "Uzoq olib ketilmagan tayyor buyurtmalar alohida ro'yxatga o'tadi va yo'qolib ketmaydi.",
      },
    ],
    guide: { title: "Xizmatlar, o'lchash va narx", to: '/yordam/buyurtmalar/olchash-va-narx' },
    visual: {
      kind: 'phone',
      label: "Ilova ekrani: buyurtma №62 — bir gilam 12 m² o'lchanib yuvilmoqda, ikkinchisi o'lchash navbatida",
      screen: <OrderScreen />,
    },
  },
  {
    id: 'xodimlar',
    nav: 'Xodimlar va vakolatlar',
    title: "Har bir xodim faqat o'z ishini ko'radi",
    lead: "Xodim o'z telefonidan telefon raqami va PIN-kod bilan kiradi. Menyusida faqat siz bergan bo'limlar bo'ladi, bosh sahifasida esa — bugun nima qilgani va qancha ishlab topgani.",
    facts: [
      {
        term: 'Lavozim andozalari',
        text: "Yuvuvchi, qadoqlovchi, dastavchik, dispetcher, kassir yoki menejer. Andozani tanlab, keyin istalgan belgini o'zgartirasiz.",
      },
      {
        term: "Beshta ish bo'limi",
        text: "Yangi, Yuvish, Qadoqlash, Yetgazma va Ombor. Berilmagan bo'lim xodimning menyusida umuman ko'rinmaydi.",
      },
      {
        term: "Qo'shimcha vakolatlar",
        text: "Skidka berish, o'lchash, buyurtmani o'chirish, kassa va boshqalar — jami 15 ta. Pulga tegadiganlari «Muhim» belgisi bilan ajratilgan.",
      },
      {
        term: 'Bloklash',
        text: 'Ishdan ketgan xodimning kirishi darhol yopiladi, bajargan ishi esa hisobotlarda qoladi.',
      },
    ],
    guide: { title: "Bo'limlar va vakolatlar", to: '/yordam/xodimlar/bolimlar-va-vakolatlar' },
    visual: {
      kind: 'phone',
      label: "Ilova ekrani: yuvuvchi Jasurning «Faoliyatim» sahifasi — bugun 22 ta xizmat yuvgan, hisoblangan ish haqi 208 750 so'm; pastki menyuda faqat «Yuvish» bo'limi",
      screen: <ActivityScreen />,
    },
  },
  {
    id: 'kassa',
    nav: 'Kassa va qarzlar',
    title: 'Pul qayerdaligi doim aniq',
    lead: "Xodim mijozdan olgan pul avval uning «qo'lida» turadi. Kassaga topshirganda uni bir tugma bilan qabul qilasiz — kassa naqd va karta bo'yicha alohida yuritiladi.",
    facts: [
      {
        term: "Qo'ldagi pul",
        text: "Kimda qancha naqd va karta puli turgani ko'rinadi. Chegaradan oshsa, sizga ogohlantirish, xodimga eslatma chiqadi.",
      },
      {
        term: 'Kassa jurnali',
        text: 'Kirim, chiqim, xodimdan qabul qilish va maosh — har bir harakat yozib boriladi.',
      },
      {
        term: 'Chiqimlar',
        text: "Turkumlar bo'yicha. Vakolati bor xodim chiqimni o'z qo'lidagi puldan yozadi — masalan, benzin.",
      },
      {
        term: 'Qarzdorlar',
        text: "To'liq to'lamasdan olib ketilgan buyurtmalar alohida ro'yxatda turadi; qarz to'langan kunning tushumiga yoziladi.",
      },
    ],
    guide: { title: "Kassa: naqd, karta va qo'ldagi pul", to: '/yordam/moliya/kassa' },
    visual: {
      kind: 'phone',
      label: "Ilova ekrani: kassa — kassadagi pul naqd va karta bo'yicha, dastavchik Sardorning qo'lida 567 000 so'm va «Kassaga qabul qilish» tugmasi",
      screen: <CashScreen />,
    },
  },
  {
    id: 'maosh',
    nav: 'Maosh',
    title: "Maosh o'zi hisoblanadi",
    lead: "Ishbayi narxlarini bir marta kiritasiz: har bir xizmatning bir birligini yuvish va qadoqlash, dastavchik va dispetcher ulushi. Keyin har bir bajarilgan ish xodimning hisobiga o'sha zahoti yoziladi.",
    facts: [
      { term: 'Uch xil maosh', text: "Ishbayi, qat'iy oylik yoki ikkalasi birga." },
      { term: 'Avans va oylik', text: "Kassadan chiqim bo'lib yoziladi, qoldiq o'zi hisoblanadi." },
      {
        term: 'Bonus, mukofot va jarima',
        text: "Oy hisobiga alohida qator bo'lib qo'shiladi, xodim ularni o'z hisobida ko'radi.",
      },
      { term: 'Oyni yopish', text: "Oy oxirida hisob muzlatiladi va kalendarda yashil bo'lib turadi." },
    ],
    guide: { title: 'Maosh: ishbayi, oylik va oy yopish', to: '/yordam/moliya/maosh' },
    visual: {
      kind: 'phone',
      label: "Ilova ekrani: maosh — shu oy hisoblangan 7 820 605 so'm, bugun ishlagan to'rt xodim va har birining ishbayisi",
      screen: <PayrollScreen />,
    },
  },
  {
    id: 'hisobotlar',
    nav: 'Hisobotlar va kabinet',
    title: 'Raqamlar telefonda, hisobot fayli kompyuterda',
    lead: "Ilovada davrni tanlaysiz — kun, oy yoki ixtiyoriy oraliq — va tushum, chiqim, maosh va sof foyda shu zahoti hisoblanadi. Kompyuterdagi kabinetdan esa to'liq hisobotni Excel yoki PDF qilib olasiz.",
    facts: [
      { term: 'Tushum tafsiloti', text: 'Naqd, karta, qarzga qolgan va berilgan skidka — alohida.' },
      { term: 'Xizmatlar va hajm', text: 'Qaysi xizmat qancha keltirdi, sexda qancha yuvildi va qadoqlandi.' },
      { term: 'Xodimlar faolligi', text: 'Tanlangan davrda kim nima qilgani.' },
      {
        term: 'Excel va PDF',
        text: "To'qqiz bo'lim: umumiy hisobot, tushumlar, chiqimlar, buyurtmalar, xizmatlar, xodimlar ishi, kassa jurnali, maosh va qarzdorlar. Fayllar faqat kabinetdan olinadi.",
      },
    ],
    guide: { title: 'Excel va PDF hisobotlar', to: '/yordam/hisobotlar/excel-va-pdf' },
    visual: {
      kind: 'browser',
      url: 'cscrm.uz/kabinet/hisobotlar',
      label: "Kabinet ekrani: to'liq hisobotning PDF ko'rinishi — mundarijada to'qqiz bo'lim, yuqorida Excel va PDF tugmalari",
      screen: <ReportDocMock />,
      frameClass: 'bf--doc',
    },
  },
  {
    id: 'qoidalar',
    nav: 'Ishxona qoidalari',
    title: "Biznesingiz o'z qoidalari bilan ishlaydi",
    lead: "Qaysi qadam majburiy, qaysi biri ixtiyoriy — bitta sahifada belgilaysiz. O'zgarish barcha xodimlarda darhol kuchga kiradi.",
    facts: [
      {
        term: 'Muddatlar',
        text: "Buyurtma necha kunda topshirilishi va tayyor buyurtma necha kundan keyin omborga o'tishi.",
      },
      {
        term: "O'lchamsiz o'tmaydi",
        text: "Yoqilsa, o'lchanmagan xizmat keyingi bosqichga o'tmaydi — summa unutilmaydi.",
      },
      { term: "Qarzga va bo'lib topshirish", text: 'Ruxsat berasiz yoki yopasiz.' },
      {
        term: 'Olib kelishda GPS manzil',
        text: 'Yoqilsa, manzil saqlanmaguncha buyurtma qabul qilinmaydi.',
      },
      {
        term: "Qo'ldagi pul chegarasi",
        text: "Xodim qo'lidagi pul chegaradan oshsa, sizga ogohlantirish keladi.",
      },
    ],
    guide: { title: 'Ishxonam qoidalari', to: '/yordam/buyurtmalar/ishxonam-qoidalari' },
    visual: {
      kind: 'phone',
      label: "Ilova ekrani: «Ishxonam qoidalari» — topshirish muddati 3 kun, omborxona yoqilgan, omborga o'tish 15 kundan keyin",
      screen: <RulesScreen />,
    },
  },
];

/** Rasmsiz oxirgi bo'lim: ilovaning o'zi haqida qisqa faktlar. */
const APP_FACTS: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'offline',
    title: 'Internetsiz ishlaydi',
    text: "Aloqa uzilsa ish to'xtamaydi. Yozganingiz saqlanadi va ulanish tiklanganda o'zi yuboriladi.",
  },
  {
    icon: 'refresh',
    title: 'Hamma telefonda bir xil',
    text: "Ma'lumot serverda saqlanadi va jamoaning barcha qurilmalarida bir zumda yangilanadi. Telefon yo'qolsa ham hech narsa yo'qolmaydi.",
  },
  {
    icon: 'monitor',
    title: 'Android, iPhone va kompyuter',
    text: "Android'da ilova, iPhone'da work.cscrm.uz veb-versiyasi, kompyuterda kabinet.",
  },
  {
    icon: 'lock',
    title: 'Ilova qulfi',
    text: "Ilova PIN-kod bilan ochiladi, Android'da barmoq izi bilan ham.",
  },
  {
    icon: 'chat',
    title: 'Lotin yoki kirill',
    text: 'Sozlamalarda yozuv tanlanadi: barcha matn, kalendar va xabarlar shu yozuvda.',
  },
  {
    icon: 'moon',
    title: "Kunduzgi va tungi ko'rinish",
    text: "Tungi rejim kechqurun ko'zni toliqtirmaydi.",
  },
  {
    icon: 'shield',
    title: "Ma'lumot alohida saqlanadi",
    text: "Har bir biznes faqat o'z ma'lumotini ko'radi. Xodim PIN-kodi telefonda emas, serverda tekshiriladi.",
  },
  {
    icon: 'bell',
    title: 'Bildirishnomalar',
    text: 'Yangiliklar, eslatmalar va yangi versiya haqida xabar telefon ekraniga keladi.',
  },
];

const APP_CHAPTER = { id: 'ilova', nav: 'Ilova haqida' };

const NAV = [...CHAPTERS.map(({ id, nav }) => ({ id, nav })), APP_CHAPTER];
const IDS = NAV.map((n) => n.id);

/**
 * Hozir o'qilayotgan bo'lim — mundarijada belgilash uchun.
 * Ekranning yuqori uchdan biridagi ingichka chiziqni kesib o'tgan
 * bo'lim "o'qilayotgan" hisoblanadi.
 */
function useActiveChapter(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const visible = new Set<string>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target.id);
          else visible.delete(e.target.id);
        }
        const current = ids.find((id) => visible.has(id));
        if (current) setActive(current);
      },
      { rootMargin: '-30% 0px -60% 0px' },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [ids]);

  return active;
}

function Facts({ facts }: { facts: Fact[] }) {
  return (
    <dl className="facts">
      {facts.map((f) => (
        <div key={f.term}>
          <dt>{f.term}</dt>
          <dd>{f.text}</dd>
        </div>
      ))}
    </dl>
  );
}

function GuideLink({ title, to }: { title: string; to: string }) {
  return (
    <Link className="guide-link" to={to}>
      <Icon name="help" size={18} />
      Qo&apos;llanma: {title}
    </Link>
  );
}

function ChapterSection({ chapter }: { chapter: Chapter }) {
  const { id, title, lead, facts, guide, visual } = chapter;
  const wide = visual.kind === 'browser';
  return (
    <section id={id} className={wide ? 'feat-ch feat-ch--wide' : 'feat-ch'} aria-labelledby={`${id}-sarlavha`}>
      <div className="feat-ch__text">
        <div className="feat-ch__intro">
          <h2 id={`${id}-sarlavha`}>{title}</h2>
          <p className="feat-ch__lead">{lead}</p>
          {!wide && <Facts facts={facts} />}
          <GuideLink {...guide} />
        </div>
        {wide && <Facts facts={facts} />}
      </div>
      <div className="feat-ch__visual">
        {visual.kind === 'phone' ? (
          <PhoneFrame label={visual.label}>{visual.screen}</PhoneFrame>
        ) : (
          <BrowserFrame url={visual.url} label={visual.label} className={visual.frameClass}>
            {visual.screen}
          </BrowserFrame>
        )}
      </div>
    </section>
  );
}

export function FeaturesPage() {
  // Sinov muddati panelda o'zgartiriladi — joriy qiymat serverdan.
  const trialDays = useTrialDays();
  useSeo(
    'Imkoniyatlar',
    "CSCRM imkoniyatlari ilova ekranlari bilan: buyurtma qabul qilish, sexda o'lchash, xodim vakolatlari, kassa, maosh, Excel va PDF hisobotlar, ishxona qoidalari.",
  );
  const active = useActiveChapter(IDS);

  return (
    <>
      <header className="container page-head">
        <h1>Buyurtmadan maoshgacha&nbsp;— bitta ilovada</h1>
        <p className="page-head__lead">
          Bu sahifadagi ekranlar ilovaning o&apos;zidan olingan: tugma va bo&apos;lim nomlari
          ilovadagidek, ism va summalar namuna. Barcha imkoniyatlar har bir rejada ochiq.
        </p>
      </header>

      <div className="container feat">
        <nav className="feat-index" aria-label="Sahifa bo'limlari">
          <ul>
            {NAV.map((n) => (
              <li key={n.id}>
                <a href={`#${n.id}`} aria-current={active === n.id ? 'true' : undefined}>
                  {n.nav}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="feat-body">
          {CHAPTERS.map((c) => (
            <ChapterSection key={c.id} chapter={c} />
          ))}

          <section id={APP_CHAPTER.id} className="feat-ch feat-ch--wide" aria-labelledby="ilova-sarlavha">
            <div className="feat-ch__text">
              <div className="feat-ch__intro">
                <h2 id="ilova-sarlavha">Telefonda ishlaydi, internetsiz ham</h2>
                <p className="feat-ch__lead">
                  Butun tizim telefonda ishlaydi — xodimlar ham, biznes egasi ham. Kompyuter
                  ixtiyoriy.
                </p>
                <GuideLink title="CSCRM qanday ishlaydi" to="/yordam/boshlash/cscrm-qanday-ishlaydi" />
              </div>
            </div>
            <ul className="feat-specs">
              {APP_FACTS.map((f) => (
                <li key={f.title} className="feat-spec">
                  <Icon name={f.icon} size={22} />
                  <div>
                    <h3>{f.title}</h3>
                    <p>{f.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      <section className="section--tight">
        <div className="container">
          <div className="cta">
            <h2>O&apos;zingiz sinab ko&apos;ring</h2>
            <p>
              {trialDays} kun bepul, barcha imkoniyatlar ochiq. Savol bo&apos;lsa — yozing, birga
              sozlab beramiz.
            </p>
            <div className="cta__actions">
              <Link className="btn btn--on-brand btn--lg" to="/yuklab-olish">
                <Icon name="download" size={19} />
                Ilovani yuklab olish
              </Link>
              <Link className="btn btn--outline-light btn--lg" to="/narxlar">
                Narxlar
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
