import { useState } from 'react';
import { Link } from 'react-router-dom';

import { Icon } from '@/components/Icon';
import { branding } from '@/lib/branding';
import { formatNumber } from '@/lib/format';
import { isPriceUnset, trialDaysOf, warnBeforeDays, type Plan } from '@/lib/plans';
import { useSeo } from '@/lib/seo';
import { usePlans } from '@/lib/use-plans';

/**
 * Narxlar sahifasi — BITTA moslashuvchan karta.
 *
 * Rejalar bir-biridan faqat MUDDAT bilan farq qiladi, imkoniyatlar
 * hammasida bir xil. Shuning uchun to'rtta bir xil karta (va ularni
 * yana takrorlovchi diagramma hamda jadval) o'rniga bitta karta: chapda
 * muddat tanlanadi, o'ngda shu muddatning narxi, pastda — har bir rejaga
 * kiradigan imkoniyatlar.
 *
 * Kartadagi eng KATTA raqam — oyiga tushadigan narx, jami summa emas:
 * tanlov "qaysi muddat arzonroq" degan savolga tayanadi, unga esa faqat
 * oylik narx javob beradi. Har bir variantda tejash foizi turadi —
 * taqqoslash uchun alohida jadval kerak emas.
 */

const FAQ = [
  {
    q: 'Rejani keyinroq o\'zgartira olamanmi?',
    a: 'Ha. Joriy muddat tugagach xohlagan rejani tanlaysiz. Muddat ichida uzunroq rejaga o\'tmoqchi bo\'lsangiz — yozing, qolgan kunlarni hisobga olamiz.',
  },
  {
    q: 'To\'lov qanday amalga oshiriladi?',
    a: 'Karta orqali o\'tkazma. Rekvizitlarni Telegram yoki telefon orqali beramiz. To\'lovni tasdiqlaganimizdan keyin obuna darhol uzayadi.',
  },
  {
    q: 'Xodimlar soni narxga ta\'sir qiladimi?',
    a: 'Yo\'q. Xodim va buyurtma soni cheklanmagan — narx faqat muddatga bog\'liq.',
  },
  {
    q: 'Muddat tugasa ma\'lumotlarim o\'chib ketadimi?',
    a: 'Yo\'q. Ma\'lumot saqlanib turadi, ilova esa vaqtincha bloklanadi. To\'lov qilishingiz bilan hammasi joyida bo\'ladi.',
  },
  {
    q: 'Bir umrlik rejada nega yillik to\'lov bor?',
    a: 'Ilova bir marta sotib olinadi, lekin ma\'lumotlaringiz har kuni serverda saqlanadi va zaxiralanadi — buning o\'z xarajati bor. Yillik to\'lov aynan shu xarajatni qoplaydi, boshqa hech narsani emas.',
  },
];

/**
 * Har bir rejaga kiradigan imkoniyatlar. Faqat ilovada HAQIQATDA bor
 * narsalar — har biri ilova yoki kabinetdagi bo'limga mos keladi.
 */
const INCLUDED = [
  'Cheksiz xodim va buyurtma',
  'Qabul, yuvish, qadoqlash, yetgazma va ombor bo\'limlari',
  'Narx m², dona, metr yoki kg bo\'yicha o\'zi hisoblanadi',
  'Kassa, chiqimlar va qarzdorlar',
  'Xodimlar vakolati va ishbayi maosh hisobi',
  // Excel va PDF faqat kabinetda (ilovaning o'zida eksport yo'q).
  'Hisobotlar ilovada, Excel va PDF — kabinetdan',
  'Kompyuterdan boshqarish — biznes kabineti',
  'Android ilova va iPhone uchun veb-versiya',
  'Internetsiz ham ishlaydi',
  'Barcha yangilanishlar va Telegram orqali yordam',
];

export function PricingPage() {
  useSeo(
    'Narxlar',
    'CSCRM obuna rejalari: oylik, 3 oylik, 5 oylik, yillik va bir umrlik. Yashirin to\'lov yo\'q.',
  );

  // Narx serverdan olinadi — panelda o'zgartirilsa sayt ham darhol
  // yangisini ko'rsatadi.
  const { plans } = usePlans();
  const trialDays = trialDaysOf(plans);
  const anyPriceUnset = plans.some(isPriceUnset);

  return (
    <>
      <section className="section--tight pricing-hero">
        <div className="container">
          <div className="section-head">
            <span className="eyebrow">Narxlar</span>
            <h1>Bitta tarif — muddatini o&apos;zingiz tanlaysiz</h1>
            <p>
              Har bir rejada hamma imkoniyat bor: cheksiz xodim, cheksiz
              buyurtma, to&apos;liq hisobot. Muddat qancha uzun bo&apos;lsa —
              oylik narx shuncha arzon.
            </p>
          </div>

          <PlanPicker plans={plans} trialDays={trialDays} />

          <p className="muted center pricing-foot">
            Muddat tugashidan {warnBeforeDays.join(', ')} kun oldin eslatib
            turamiz. Muddat tugagach ilova bloklanadi, lekin
            ma&apos;lumotlaringiz saqlanib qoladi — to&apos;lovdan keyin
            hammasi joyida bo&apos;ladi.
          </p>

          {anyPriceUnset && (
            <p className="pricing-warn">
              <strong>Eslatma:</strong> ba&apos;zi rejalarning narxi hali
              belgilanmagan. Narxni boshqaruv panelidagi &laquo;Tariflar&raquo;
              bo&apos;limidan kiriting.
            </p>
          )}
        </div>
      </section>

      {/* ---------------- Savol-javob ---------------- */}
      <section className="section band">
        <div className="container" style={{ maxWidth: 780 }}>
          <div className="section-head">
            <span className="eyebrow">Savol-javob</span>
            <h2>Narx haqida</h2>
          </div>

          {FAQ.map((item) => (
            <details key={item.q} className="faq">
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* ---------------- Chaqiruv ---------------- */}
      <section className="section--tight">
        <div className="container">
          <div className="cta">
            <h2>Avval sinab ko&apos;ring</h2>
            <p>
              {trialDays} kun bepul. Yoqmasa hech narsa to&apos;lamaysiz —
              obuna o&apos;zi yangilanmaydi.
            </p>
            <div
              style={{
                display: 'flex',
                gap: 12,
                justifyContent: 'center',
                flexWrap: 'wrap',
                marginTop: 22,
              }}
            >
              <Link className="btn btn--on-brand btn--lg" to="/yuklab-olish">
                <Icon name="download" size={19} />
                Ilovani yuklab olish
              </Link>
              <a
                className="btn btn--outline-light btn--lg"
                href={branding.supportTelegram}
                rel="noreferrer noopener"
              >
                Telegram orqali yozish
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Hisob yordamchilari                                                 */
/* ------------------------------------------------------------------ */

/** Oyiga tushadigan narx. Muddatsiz rejada ma'nosi yo'q. */
function perMonth(plan: Plan): number | null {
  if (!plan.months || plan.months < 1 || isPriceUnset(plan)) return null;
  return Math.round(plan.price / plan.months);
}

/** Eng qisqa rejaga nisbatan necha foiz arzon. */
function savingPercent(plan: Plan, baseline: number | undefined): number | null {
  const per = perMonth(plan);
  if (per === null || baseline === undefined || baseline <= 0) return null;
  const pct = Math.round((1 - per / baseline) * 100);
  // 1-2 foizlik farq "tejaysiz" deb ko'rsatishga arzimaydi — u
  // yaxlitlash xatosiga o'xshab qoladi.
  return pct >= 3 ? pct : null;
}

/** Shu muddatni oyma-oy to'laganda qancha ko'p ketardi. */
function savedAmount(plan: Plan, baseline: number | undefined): number {
  if (!plan.months || baseline === undefined || isPriceUnset(plan)) return 0;
  return Math.max(0, baseline * plan.months - plan.price);
}

function term(plan: Plan): string {
  if (!plan.months) return '';
  return plan.months === 12 ? '1 yil' : `${plan.months} oy`;
}

/* ------------------------------------------------------------------ */
/* Bitta karta: muddat tanlash va narx                                 */
/* ------------------------------------------------------------------ */

function PlanPicker({ plans, trialDays }: { plans: Plan[]; trialDays: number }) {
  const options = plans.filter((p) => p.kind !== 'trial');
  const baseline = options.find(
    (p) => p.kind === 'subscription' && p.months === 1 && !isPriceUnset(p),
  )?.price;

  // Boshlanishda — eng ommabop reja (tayyor HTML ham shu holatda).
  const [selectedId, setSelectedId] = useState(
    () => options.find((p) => p.highlight)?.id ?? options[0]?.id,
  );
  const plan = options.find((p) => p.id === selectedId) ?? options[0];
  if (!plan) return null;

  return (
    <div className="pricing">
      {trialDays > 0 && (
        <div className="pricing__trial">
          <span className="pricing__trial-icon" aria-hidden="true">
            <Icon name="gift" size={20} />
          </span>
          <p>
            <strong>{trialDays} kun bepul sinov.</strong> Barcha imkoniyatlar
            ochiq, karta so&apos;ralmaydi.
          </p>
          <Link className="pricing__trial-link" to="/yuklab-olish">
            Bepul boshlash
            <Icon name="arrow-right" size={17} />
          </Link>
        </div>
      )}

      <div className="pricing__body">
        <fieldset className="pricing__terms">
          <legend className="pricing__label">Muddatni tanlang</legend>
          <div className="pricing__options">
            {options.map((p) => {
              const on = p.id === plan.id;
              const per = perMonth(p);
              const save = savingPercent(p, baseline);
              return (
                <label key={p.id} className={`term${on ? ' is-on' : ''}`}>
                  <input
                    type="radio"
                    name="pricing-term"
                    value={p.id}
                    checked={on}
                    onChange={() => setSelectedId(p.id)}
                  />
                  <span className="term__radio" aria-hidden="true" />
                  <span className="term__name">
                    {p.name}
                    {save !== null && <span className="term__save">−{save}%</span>}
                    {p.highlight && <span className="term__tag">Ommabop</span>}
                  </span>
                  <span className="term__price">
                    {isPriceUnset(p) ? (
                      'Kelishiladi'
                    ) : p.kind === 'lifetime' ? (
                      <>
                        {formatNumber(p.price)}
                        <small>so&apos;m · bir marta</small>
                      </>
                    ) : (
                      <>
                        {formatNumber(per ?? p.price)}
                        <small>so&apos;m / oy</small>
                      </>
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <PlanSummary plan={plan} baseline={baseline} />
      </div>

      <div className="pricing__features">
        <h2 className="pricing__label">Har bir rejada</h2>
        <ul className="pricing__list">
          {INCLUDED.map((item) => (
            <li key={item}>
              <Icon name="check" size={18} strokeWidth={2.2} />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function PlanSummary({ plan, baseline }: { plan: Plan; baseline: number | undefined }) {
  const unset = isPriceUnset(plan);
  const lifetime = plan.kind === 'lifetime';
  const per = perMonth(plan);
  const saved = savedAmount(plan, baseline);

  return (
    <div className="pricing__summary" aria-live="polite">
      {/* `key` — reja almashganda narx qayta "kirib keladi". */}
      <div key={plan.id} className="pricing__swap">
        <div className="pricing__plan">
          {lifetime ? 'Bir umrlik litsenziya' : `${plan.name} reja`}
          {plan.highlight && <span className="term__tag">Ommabop</span>}
        </div>

        <div className="pricing__price">
          {unset ? (
            <span className="pricing__amount">Kelishiladi</span>
          ) : lifetime ? (
            <>
              <span className="pricing__amount">{formatNumber(plan.price)}</span>
              <span className="pricing__unit">so&apos;m · bir marta</span>
            </>
          ) : (
            <>
              <span className="pricing__amount">{formatNumber(per ?? plan.price)}</span>
              <span className="pricing__unit">so&apos;m / oy</span>
            </>
          )}
        </div>

        {!unset && !lifetime && (
          <p className="pricing__total">
            {term(plan)} uchun jami <b>{formatNumber(plan.price)} so&apos;m</b>
          </p>
        )}
        {lifetime && (
          <p className="pricing__total">
            Obuna muddati yo&apos;q — ilova doim sizniki.
          </p>
        )}

        {saved > 0 && (
          <p className="pricing__saved">
            <Icon name="check" size={16} strokeWidth={2.4} />
            Oyma-oy to&apos;lagandan {formatNumber(saved)} so&apos;m arzon
          </p>
        )}

        {lifetime && plan.lifetimeAnnualFeeUsd != null && (
          <p className="pricing__fee">
            + yiliga <strong>${plan.lifetimeAnnualFeeUsd}</strong> — ma&apos;lumotlar
            bazasi va zaxira nusxalari uchun. Bu ilova uchun emas, serverdagi
            ma&apos;lumotingizni saqlash uchun.
          </p>
        )}
      </div>

      <div className="pricing__cta">
        <a
          className="btn btn--primary btn--lg btn--block"
          href={branding.supportTelegram}
          rel="noreferrer noopener"
        >
          {unset || lifetime ? "Bog'lanish" : `${plan.name} rejani tanlash`}
          <Icon name="arrow-right" size={18} />
        </a>
        <p className="pricing__note">
          To&apos;lov karta orqali o&apos;tkaziladi. Tasdiqlangach obuna
          darhol uzayadi va o&apos;zi yangilanmaydi.
        </p>
      </div>
    </div>
  );
}
