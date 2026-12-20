import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Icon, type IconName } from './Icon';
import { PhoneFrame } from './product/frames';
import {
  DeliveryScreen,
  HomeScreen,
  NewOrdersScreen,
  OrderScreen,
  PackagingScreen,
} from './product/screens';

/**
 * Ilova bo'ylab qisqa sayohat: bitta buyurtmaning yo'li.
 *
 * Telefondagi ekranlar ilovaning haqiqiy ekranlaridan ko'chirilgan
 * (`product/screens.tsx`), qadamlar esa ilovadagi bo'limlar tartibida:
 * Yangi → Yuvish → Qadoqlash → Yetgazma → Asosiy. Yon tomonda — har
 * bir qadam bir jumlada.
 *
 * Qadamlar o'zi almashadi (ekranni ko'rgan odam hech narsa bosmasa ham
 * butun yo'lni ko'radi). To'xtaydi: sichqoncha ustida turganda, bo'lim
 * ko'rinmay qolganda va odam qadamni o'zi tanlaganda — shundan keyin
 * boshqaruv butunlay unda. "Harakatni kamaytirish" yoqilgan qurilmada
 * umuman o'zi almashmaydi.
 */

type Step = {
  id: string;
  /** Telefondagi tanlagichda — ilovadagi bo'lim nomi kabi qisqa. */
  short: string;
  icon: IconName;
  title: string;
  text: string;
  /** Ekran o'quvchi dasturlar uchun telefondagi ekran tavsifi. */
  label: string;
  screen: () => ReactNode;
};

const STEPS: Step[] = [
  {
    id: 'yangi',
    short: 'Qabul',
    icon: 'plus-circle',
    title: 'Buyurtma qabul qilinadi',
    text: "Mijoz ismi, telefoni va manzili yoziladi. Olib kelish kerak bo'lsa — buyurtma dastavchikka biriktiriladi.",
    label: "Ilova ekrani: bugungi yangi buyurtmalar ro'yxati",
    screen: () => <NewOrdersScreen />,
  },
  {
    id: 'yuvish',
    short: 'Yuvish',
    icon: 'washer',
    title: "Sexda o'lchanadi va yuviladi",
    text: "Har bir xizmat alohida yuritiladi. O'lchami kiritilishi bilan narxi o'zi hisoblanadi — m², dona, metr yoki kg bo'yicha.",
    label: "Ilova ekrani: buyurtma xizmatlari — biri yuvilmoqda, biri o'lchash navbatida",
    screen: () => <OrderScreen />,
  },
  {
    id: 'qadoqlash',
    short: 'Qadoqlash',
    icon: 'archive',
    title: 'Qadoqlanadi',
    text: "Yuvilgan buyurtma qadoqlash navbatiga o'zi tushadi. Kim nima qilgani tarixda saqlanadi.",
    label: 'Ilova ekrani: qadoqlash navbatidagi buyurtmalar',
    screen: () => <PackagingScreen />,
  },
  {
    id: 'yetgazma',
    short: 'Topshirish',
    icon: 'truck',
    title: 'Mijozga topshiriladi',
    text: "Dastavchik tayyor buyurtmani olib boradi va to'lovni yozadi: naqd, karta yoki qarzga.",
    label: "Ilova ekrani: buyurtmani topshirish va to'lovni yozish oynasi",
    screen: () => <DeliveryScreen />,
  },
  {
    id: 'asosiy',
    short: 'Nazorat',
    icon: 'layout',
    title: "Siz hammasini ko'rasiz",
    text: "Kassa, tushum va har bir bo'limdagi ish — bitta ekranda. Bugun yoki istalgan davr uchun.",
    label: "Ilova ekrani: boshqaruvchining bosh sahifasi — kassa va savdo jarayoni",
    screen: () => <HomeScreen />,
  },
];

/** Bitta qadam necha soniya turadi (CSS'dagi `--tour-step` bilan bir xil). */
const STEP_SECONDS = 6;

export function AppDemo() {
  const [active, setActive] = useState(0);
  // Serverda va birinchi chizishda o'chiq: tayyor HTML har doim 1-qadamda.
  const [auto, setAuto] = useState(false);
  const [inView, setInView] = useState(false);
  const [held, setHeld] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) setAuto(true);
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => setInView(Boolean(entry?.isIntersecting)),
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const step = STEPS[active] ?? STEPS[0]!;
  const running = auto && inView && !held;

  const choose = (i: number) => {
    setActive(i);
    setAuto(false);
  };

  return (
    <div
      ref={rootRef}
      className="tour"
      style={{ ['--tour-step' as string]: `${STEP_SECONDS}s` }}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
    >
      <div className="tour__side">
        <ol className="tour__steps">
          {STEPS.map((s, i) => {
            const on = i === active;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  className={`tour__step${on ? ' is-active' : ''}`}
                  aria-current={on ? 'step' : undefined}
                  aria-label={`${i + 1}-qadam: ${s.title}`}
                  aria-describedby={`tour-desc-${s.id}`}
                  onClick={() => choose(i)}
                >
                  <span className="tour__num" aria-hidden="true">
                    <span className="tour__digit">{i + 1}</span>
                    <span className="tour__icon">
                      <Icon name={s.icon} size={20} />
                    </span>
                  </span>
                  <span className="tour__short" aria-hidden="true">
                    {s.short}
                  </span>
                  <span className="tour__text">
                    <span className="tour__title">{s.title}</span>
                    {/* Telefonda bu blok yashirin, lekin `aria-describedby`
                        orqali ekran o'quvchi dastur uni baribir o'qiydi. */}
                    <span className="tour__desc">
                      <span id={`tour-desc-${s.id}`}>{s.text}</span>
                    </span>
                  </span>
                  {on && auto && (
                    <span className="tour__progress" aria-hidden="true">
                      <span
                        key={active}
                        style={{ animationPlayState: running ? 'running' : 'paused' }}
                        onAnimationEnd={() => setActive((v) => (v + 1) % STEPS.length)}
                      />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>

        {/* Telefonda qadamlar ixcham tugmalar bo'lib turadi — tanlangan
            qadamning izohi shu yerda chiqadi. Hammasi bitta katakda ustma-ust
            turadi: blok balandligi eng uzun izohga teng bo'ladi va qadam
            almashganda sahifa sakramaydi. */}
        <div className="tour__captions" aria-hidden="true">
          {STEPS.map((s, i) => (
            <p key={s.id} className={`tour__caption${i === active ? ' is-on' : ''}`}>
              <strong>{s.title}.</strong> {s.text}
            </p>
          ))}
        </div>
      </div>

      <div className="tour__stage">
        <PhoneFrame label={step.label} className="tour__phone">
          <div key={step.id} className="tour__screen">
            {step.screen()}
          </div>
        </PhoneFrame>
      </div>
    </div>
  );
}
