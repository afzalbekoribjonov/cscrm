import { Link } from 'react-router-dom';

import { Icon, type IconName } from '@/components/Icon';
import { OrderFlow } from '@/components/OrderFlow';
import { PhoneFrame } from '@/components/product/frames';
import { OrderScreen, type OrderVariant } from '@/components/product/screens';
import { branding } from '@/lib/branding';
import { useTrialDays } from '@/lib/use-plans';
import { useSeo } from '@/lib/seo';

/**
 * Soha sahifalari — bitta shablon, uchta mazmun.
 *
 * NEGA ALOHIDA SAHIFA: gilam yuvuvchi "gilam m² bo'yicha hisoblanadi"
 * deb qidiradi, kir yuvuvchi esa "kg bo'yicha". Bitta umumiy sahifa
 * ikkovining ham tilida gapira olmaydi — u "xizmat biznesi" degan
 * mavhum iborada qolib ketadi. Har biriga o'z sahifasi berilganda esa
 * odam o'zining kundalik muammosini o'qiydi — va telefondagi ekranda
 * o'z xizmatlarini (m², dona yoki kg) ko'radi.
 *
 * Mazmun O'YLAB TOPILGAN imkoniyat emas: har bir gap ilovada
 * haqiqatan bor narsaga tayanadi (yordam markazidagi maqolalar bilan
 * solishtirilgan).
 */

export interface SolutionContent {
  slug: string;
  title: string;
  seoTitle: string;
  seoDescription: string;
  lead: string;
  /** Telefondagi buyurtma ekrani qaysi soha xizmatlari bilan chiziladi. */
  variant: OrderVariant;
  /** Ekran o'quvchi dasturlar uchun telefondagi ekran tavsifi. */
  screenLabel: string;
  /** Shu sohaning kundalik og'riqlari va tizim ularni qanday yopishi. */
  pains: { icon: IconName; problem: string; answer: string }[];
  /** Aynan shu soha uchun muhim bo'lgan imkoniyatlar. */
  highlights: string[];
}

export const SOLUTIONS: SolutionContent[] = [
  {
    slug: 'gilam-yuvish',
    title: 'Gilam yuvish bizneslari uchun',
    seoTitle: 'Gilam yuvish uchun CRM',
    seoDescription:
      'Gilam yuvish sexi uchun boshqaruv tizimi: m² bo\'yicha o\'lchash, olib kelish va yetkazish, qarzdorlar va kunlik hisobot.',
    lead: 'O\'lchash, yuvish, qadoqlash va yetgazish — har bir gilam qayerdaligi doim ko\'rinib turadi.',
    variant: 'gilam',
    screenLabel:
      "Ilova ekrani: buyurtmadagi gilamlar — biri 12 m² o'lchanib yuvilmoqda, ikkinchisi o'lchash navbatida",
    pains: [
      {
        icon: 'orders',
        problem: 'Gilam kimniki ekani chalkashadi',
        answer:
          'Har bir gilam buyurtma raqamiga bog\'lanadi: №62/1, №62/2. Sexdagi xodim telefonida kimning gilami, necha m² va qaysi bosqichda ekanini ko\'radi.',
      },
      {
        icon: 'ruler',
        problem: 'O\'lcham qo\'lda hisoblanadi va xato ketadi',
        answer:
          'Eni va bo\'yini kiritasiz — m² va summa o\'zi hisoblanadi. Kim o\'lchagani buyurtma tarixida qoladi.',
      },
      {
        icon: 'truck',
        problem: 'Olib kelish va eltib berish yozilmay qoladi',
        answer:
          'Dastavchik o\'z ro\'yxatini ko\'radi: manzil va olinadigan summa. Topshirgach belgilaydi — siz darhol bilasiz.',
      },
      {
        icon: 'clock',
        problem: 'Qarz unutiladi',
        answer:
          'To\'lanmagan qism «Qarzga» yozilsa, buyurtma qarzdorlar ro\'yxatiga tushadi va qarz yopilmaguncha o\'sha yerda turadi.',
      },
    ],
    highlights: [
      'm² bo\'yicha o\'lchash va narxlash',
      'Yuvish → qadoqlash → tayyor bosqichlari',
      'Qayta yuvishga qaytarish',
      'Yuvilgan hajm (m²) hisoboti — kun, oy yoki oraliq bo\'yicha',
      'Olib kelish va yetkazish ro\'yxati dastavchikda',
    ],
  },
  {
    slug: 'kimyoviy-tozalash',
    title: 'Kimyoviy tozalash uchun',
    seoTitle: 'Kimyoviy tozalash uchun CRM',
    seoDescription:
      'Kimyoviy tozalash uchun boshqaruv tizimi: buyurtmalar, shoshilinch ishlar, xodim vakolatlari va moliya hisoboti.',
    lead: 'Har bir buyum alohida hisobda: qabuldan topshirishgacha yo\'qolmaydi va chalkashmaydi.',
    variant: 'kimyoviy',
    screenLabel:
      "Ilova ekrani: buyurtmadagi buyumlar dona bo'yicha — kostyum tozalanmoqda, palto navbatda",
    pains: [
      {
        icon: 'orders',
        problem: 'Buyum dona bo\'yicha yoziladi, daftarda esa chalkashadi',
        answer:
          'Har bir xizmat alohida qator: nomi, soni, narxi. Bitta buyurtmada nechta buyum bo\'lsa ham hammasi ko\'rinadi.',
      },
      {
        icon: 'clock',
        problem: 'Shoshilinch buyurtma unutiladi',
        answer:
          'Sexdagi ro\'yxat topshirish kuni bo\'yicha saralanadi: muddati yaqinlari tepada, qayta yuvishga qaytganlari esa doim birinchi.',
      },
      {
        icon: 'people',
        problem: 'Kim nima qilganini bilib bo\'lmaydi',
        answer:
          'Har bir o\'zgarish tarixda qoladi: kim qabul qildi, kim tozaladi, kim topshirdi.',
      },
      {
        icon: 'money',
        problem: 'Kun oxirida kassa to\'g\'ri kelmaydi',
        answer:
          'Naqd va karta alohida hisoblanadi. Xodim olgan pul kassaga qabul qilinmaguncha uning qo\'lida ko\'rinib turadi.',
      },
    ],
    highlights: [
      'Dona bo\'yicha xizmat va narx',
      'Bo\'limlar bo\'yicha xodim vakolatlari',
      'Buyurtma tarixi — kim, qachon, nima',
      'Naqd va karta bo\'yicha kunlik hisobot',
      'Chiqimlarni turkumlar bo\'yicha yuritish',
    ],
  },
  {
    slug: 'kir-yuvish',
    title: 'Kir yuvish xizmatlari uchun',
    seoTitle: 'Kir yuvish uchun CRM',
    seoDescription:
      'Kir yuvish xizmati uchun boshqaruv tizimi: doimiy mijozlar, kg bo\'yicha hisob, yetkazish va qarzdorlar.',
    lead: 'Doimiy mijozlar, takrorlanadigan buyurtmalar va kunlik hajm — hammasi bir joyda.',
    variant: 'kir',
    screenLabel:
      "Ilova ekrani: buyurtmadagi kir kg bo'yicha — 6 kg kiyim yuvilmoqda, choyshab o'lchash navbatida",
    pains: [
      {
        icon: 'people',
        problem: 'Doimiy mijoz har safar qaytadan yoziladi',
        answer:
          'Telefon raqamini yozsangiz, mijozning ismi va manzili oxirgi buyurtmasidan o\'zi to\'ldiriladi.',
      },
      {
        icon: 'chart',
        problem: 'Kuniga qancha ish bajarilgani noma\'lum',
        answer:
          'Bosh ekranda bugun nechta buyurtma olingani va xizmatlar bo\'yicha hajm turadi; hisobotda — yuvilgan va qadoqlangan kg.',
      },
      {
        icon: 'truck',
        problem: 'Yetgazish tartibsiz',
        answer:
          'Tayyor buyurtmalar «Yetgazma» bo\'limidagi «Tayyor» ro\'yxatiga o\'zi tushadi. Dastavchik manzil va olinadigan summani ko\'radi.',
      },
      {
        icon: 'offline',
        problem: 'Sexda internet yo\'q',
        answer:
          'Ilova internetsiz ham ishlaydi. Yozganingiz telefonda saqlanadi va aloqa tiklanganda o\'zi yuboriladi.',
      },
    ],
    highlights: [
      'Mijozlar bazasi: buyurtmalar soni, summasi va qarzi',
      'Kg, dona yoki metr bo\'yicha narxlash',
      'Yetkazish ro\'yxati va to\'lov',
      'Qarzdorlar nazorati',
      'Internetsiz ishlash',
    ],
  },
];

export function SolutionPage({ content }: { content: SolutionContent }) {
  // Sinov muddati panelda o'zgartiriladi — joriy qiymat serverdan.
  const trialDays = useTrialDays();
  useSeo(content.seoTitle, content.seoDescription);
  const others = SOLUTIONS.filter((s) => s.slug !== content.slug);

  return (
    <>
      <section className="split-hero">
        <div className="container split-hero__inner">
          <div>
            <h1>{content.title}</h1>
            <p className="split-hero__lead">{content.lead}</p>
            <div className="split-hero__actions">
              <Link className="btn btn--primary btn--lg" to="/yuklab-olish">
                <Icon name="download" size={19} />
                Ilovani yuklab olish
              </Link>
              <Link className="btn btn--ghost btn--lg" to="/narxlar">
                Narxlar
              </Link>
            </div>
            <p className="split-hero__note">{trialDays} kun bepul, karta kerak emas</p>
          </div>

          <div className="split-hero__visual">
            <PhoneFrame label={content.screenLabel}>
              <OrderScreen variant={content.variant} />
            </PhoneFrame>
          </div>
        </div>
      </section>

      <section className="section band">
        <div className="container">
          <h2 className="sec-title">Tanish holatlar</h2>
          <div className="pains__head" aria-hidden="true">
            <span>Odatda</span>
            <span>CSCRM bilan</span>
          </div>
          <ul className="pains">
            {content.pains.map((p) => (
              <li key={p.problem} className="pain">
                <h3>
                  <Icon name={p.icon} size={20} />
                  {p.problem}
                </h3>
                <p>{p.answer}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2 className="sec-title">Buyurtmaning yo&apos;li</h2>
          <OrderFlow />
        </div>
      </section>

      <section className="section--tight">
        <div className="container sol-more">
          <div>
            <h2>Shu soha uchun muhimi</h2>
            <ul className="check-list">
              {content.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
            <Link className="guide-link" to="/imkoniyatlar">
              <Icon name="layout" size={18} />
              Barcha imkoniyatlar — ilova ekranlari bilan
            </Link>
          </div>
          <nav aria-labelledby="boshqa-sohalar">
            <h2 id="boshqa-sohalar">Boshqa sohalar</h2>
            <ul className="sol-others">
              {others.map((o) => (
                <li key={o.slug}>
                  <Link to={`/${o.slug}`}>{o.title}</Link>
                  <p>{o.lead}</p>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </section>

      <section className="section--tight">
        <div className="container">
          <div className="cta">
            <h2>Sinab ko&apos;ring</h2>
            <p>
              {trialDays} kun bepul. Savolingiz bo&apos;lsa — yozing, birga sozlab beramiz.
            </p>
            <div className="cta__actions">
              <Link className="btn btn--on-brand btn--lg" to="/yuklab-olish">
                Ilovani yuklab olish
              </Link>
              <a
                className="btn btn--outline-light btn--lg"
                href={branding.supportTelegram}
                rel="noreferrer noopener"
              >
                Savol berish
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
