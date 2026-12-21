import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { Icon, type IconName } from '@/components/Icon';
import { LoginScreen } from '@/components/product/extra-screens';
import { PhoneFrame } from '@/components/product/frames';
import { branding } from '@/lib/branding';
import { useTrialDays } from '@/lib/use-plans';
import { useSeo } from '@/lib/seo';
import { useDownload, type AppRelease } from '@/lib/use-download';

import '@/styles/pages.css';

/** Bot nomi havoladan — sahifada `@cscrmuz_bot` ko'rinishida chiqadi. */
const BOT_NAME = `@${branding.appBotUrl.replace(/^https:\/\/t\.me\//, '')}`;

const WEB_HOST = branding.webAppUrl.replace(/^https?:\/\//, '');

type PlatformId = 'android' | 'iphone' | 'kompyuter';

const PLATFORMS: { id: PlatformId; label: string; icon: IconName }[] = [
  { id: 'android', label: 'Android', icon: 'phone' },
  { id: 'iphone', label: 'iPhone', icon: 'phone' },
  { id: 'kompyuter', label: 'Kompyuter', icon: 'monitor' },
];

type Step = { title: string; text: ReactNode };

const ANDROID_STEPS: Step[] = [
  {
    title: 'Botni oching',
    text: "Yuqoridagi tugmani bosing — Telegram'da CSCRM'ning rasmiy boti ochiladi.",
  },
  {
    title: '«Start» ni bosing',
    text: "Pastdagi «Start» (Boshlash) tugmasini bosing — bot o'rnatish faylini darhol yuboradi.",
  },
  {
    title: "Faylni o'rnating",
    text: "Faylni bosing va «O'rnatish» ni tanlang. Telefon so'rasa, Telegram'ga ilova o'rnatishga ruxsat bering — ilova Play Market'da emas, bu odatiy hol.",
  },
  {
    title: 'Ilovaga kiring',
    text: "Biznes egasi ro'yxatdan o'tadi yoki login va parol bilan kiradi. Xodim — telefon raqami va PIN-kod bilan.",
  },
];

const IPHONE_STEPS: Step[] = [
  {
    title: "Safari'da oching",
    text: (
      <>
        Yuqoridagi tugmani bosing yoki Safari&apos;da <strong>{WEB_HOST}</strong> manzilini yozing.
      </>
    ),
  },
  {
    title: '«Ulashish» ni bosing',
    text: 'Pastdagi yuqoriga qaragan strelkali kvadrat (Share / «Поделиться»).',
  },
  {
    title: "«Bosh ekranga qo'shish»",
    text: "Ro'yxatdan «Bosh ekranga qo'shish» ni tanlang va «Qo'shish» ni bosing.",
  },
  {
    title: 'Belgidan oching',
    text: "Bosh ekranda CSCRM belgisi paydo bo'ladi — uni oddiy ilovadek oching va kiring.",
  },
];

const DESKTOP_STEPS: Step[] = [
  {
    title: 'Kabinetni oching',
    text: (
      <>
        Kompyuter brauzerida <strong>cscrm.uz/kabinet</strong> manzilini oching.
      </>
    ),
  },
  {
    title: 'Login va parol bilan kiring',
    text: 'Ilovadagi biznes egasining login va paroli bilan.',
  },
  {
    title: 'Ishni tugatgach chiqing',
    text: 'Umumiy kompyuterda ishlasangiz, «Chiqish» tugmasini bosing.',
  },
];

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="dl-steps">
      {steps.map((s) => (
        <li key={s.title}>
          <h3>{s.title}</h3>
          <p>{s.text}</p>
        </li>
      ))}
    </ol>
  );
}

/** "Versiya 1.1.0 · 60 MB · Android 7.0 va undan yangi" — borini ko'rsatadi. */
function releaseMeta(app: AppRelease | null): string {
  const parts: string[] = [];
  if (app?.status === 'ready' && app.version) parts.push(`Versiya ${app.version}`);
  if (app?.status === 'ready' && app.sizeMb) parts.push(`${String(app.sizeMb).replace('.', ',')} MB`);
  parts.push('Android 7.0 va undan yangi');
  return parts.join(' · ');
}

/** Manzildagi `#iphone` yoki qurilmaning o'zi — qaysi tab birinchi ochilishi. */
function detectPlatform(): PlatformId | null {
  const hash = window.location.hash.slice(1);
  if (PLATFORMS.some((p) => p.id === hash)) return hash as PlatformId;
  const ua = navigator.userAgent;
  // iPadOS o'zini kompyuterdek tanishtiradi — sensorli ekrani bilan ajraladi.
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return ios ? 'iphone' : null;
}

export function DownloadPage() {
  // Sinov muddati panelda o'zgartiriladi — joriy qiymat serverdan.
  const trialDays = useTrialDays();
  useSeo(
    'Ilovani yuklab olish',
    'CSCRM Android ilovasini rasmiy Telegram botdan yuklab oling. iPhone uchun — work.cscrm.uz veb-versiyasi, kompyuter uchun — kabinet.',
  );

  const { app, fallbackUrl } = useDownload();
  // Bot faylni bera olmasligi ANIQ bo'lsagina boshqa yo'l (shu jumladan
  // paneldagi zaxira havola) taklif qilinadi. Bot ishlayotganda yo'l bitta:
  // zaxira havola eskirib qolgan faylga ishora qilishi mumkin.
  // Javob kelmagan yoki noma'lum bo'lsa tugma ishlayveradi.
  const botUnavailable = app?.status === 'off' || app?.status === 'none';

  // Tayyor HTML har doim Android bilan keladi (eng ko'p foydalanuvchi);
  // iPhone'dan ochilsa, sahifa jonlangach iPhone tabiga o'tadi.
  const [platform, setPlatform] = useState<PlatformId>('android');
  useEffect(() => {
    const detected = detectPlatform();
    if (detected) setPlatform(detected);
  }, []);

  const tabsRef = useRef<HTMLDivElement>(null);
  // Klaviatura: chap/o'ng strelka, Home va End — WAI-ARIA tab namunasi.
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = PLATFORMS.findIndex((p) => p.id === platform);
    const last = PLATFORMS.length - 1;
    const next =
      e.key === 'ArrowRight' ? (i === last ? 0 : i + 1)
      : e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : -1;
    if (next < 0) return;
    e.preventDefault();
    setPlatform(PLATFORMS[next]!.id);
    tabsRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <>
      <section className="split-hero">
        <div className="container split-hero__inner">
          <div>
            <h1>Ilovani o&apos;rnating</h1>
            <p className="split-hero__lead">
              {trialDays} kun bepul, karta kerak emas. Xodimlar telefonda ishlaydi, biznes egasi —
              telefonda yoki kompyuterda.
            </p>

            <div ref={tabsRef} className="platforms" role="tablist" aria-label="Qurilma">
              {PLATFORMS.map((p) => {
                const on = p.id === platform;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    id={`dl-tab-${p.id}`}
                    aria-selected={on}
                    aria-controls={`dl-panel-${p.id}`}
                    tabIndex={on ? 0 : -1}
                    onClick={() => setPlatform(p.id)}
                    onKeyDown={onTabKey}
                  >
                    <Icon name={p.icon} size={18} />
                    {p.label}
                  </button>
                );
              })}
            </div>

            <div
              className="dl-panel"
              role="tabpanel"
              id="dl-panel-android"
              aria-labelledby="dl-tab-android"
              tabIndex={0}
              hidden={platform !== 'android'}
            >
              {/* Ekranda sarlavha vazifasini yorliq bajaradi; ekran o'quvchi
                  uchun tartib h1 → h2 → h3 (qadamlar) bo'lsin. */}
              <h2 className="page-sr-only">Android telefonga o&apos;rnatish</h2>
              <a className="btn btn--primary btn--lg" href={branding.appDownloadUrl} rel="noreferrer noopener">
                <Icon name="send" size={20} />
                Telegram bot orqali yuklab olish
              </a>
              <p className="dl-meta">{releaseMeta(app)}</p>
              <p className="dl-meta">
                O&apos;rnatish fayli Telegram&apos;dagi rasmiy <strong>{BOT_NAME}</strong> botidan
                keladi. Yangi versiya chiqqanda ilovaning o&apos;zi xabar beradi.
              </p>

              {botUnavailable ? (
                <div className="download-alert" role="status">
                  <strong>Bot hozircha faylni yubora olmaydi.</strong>
                  <p>
                    Telegram orqali yozing yoki qo&apos;ng&apos;iroq qiling — o&apos;rnatish faylini
                    o&apos;zimiz yuboramiz va sozlashda yordam beramiz.
                  </p>
                  <div className="download-alert__actions">
                    {fallbackUrl && (
                      <a className="btn btn--primary" href={fallbackUrl} rel="noreferrer noopener">
                        <Icon name="download" size={18} />
                        To&apos;g&apos;ridan-to&apos;g&apos;ri yuklab olish
                      </a>
                    )}
                    <a className="btn btn--ghost" href={branding.supportTelegram} rel="noreferrer noopener">
                      Telegram orqali yozish
                    </a>
                    <a className="btn btn--ghost" href={`tel:${branding.supportPhone.replace(/\s/g, '')}`}>
                      {branding.supportPhone}
                    </a>
                  </div>
                </div>
              ) : null}

              <Steps steps={ANDROID_STEPS} />
              <p className="dl-foot">
                <Link to="/yordam/boshlash/android-ilovani-ornatish">Batafsil qo&apos;llanma</Link>
              </p>
            </div>

            <div
              className="dl-panel"
              role="tabpanel"
              id="dl-panel-iphone"
              aria-labelledby="dl-tab-iphone"
              tabIndex={0}
              hidden={platform !== 'iphone'}
            >
              <h2 className="page-sr-only">iPhone&apos;da ishlatish</h2>
              <a className="btn btn--primary btn--lg" href={branding.webAppUrl} rel="noreferrer noopener">
                <Icon name="external" size={19} />
                {WEB_HOST} ni ochish
              </a>
              <p className="dl-meta">
                O&apos;rnatish shart emas: veb-versiya Safari&apos;da ishlaydi, imkoniyatlari Android
                ilova bilan bir xil.
              </p>
              <Steps steps={IPHONE_STEPS} />
              <p className="dl-foot">
                <Link to="/yordam/boshlash/iphone-da-ishlatish">Batafsil qo&apos;llanma</Link>
                <span className="muted">Bildirishnomalar iOS 16.4 va undan yangisida ishlaydi.</span>
              </p>
            </div>

            <div
              className="dl-panel"
              role="tabpanel"
              id="dl-panel-kompyuter"
              aria-labelledby="dl-tab-kompyuter"
              tabIndex={0}
              hidden={platform !== 'kompyuter'}
            >
              <h2 className="page-sr-only">Kompyuterda kabinetni ochish</h2>
              <Link className="btn btn--primary btn--lg" to="/kabinet">
                <Icon name="monitor" size={19} />
                Kabinetga kirish
              </Link>
              <p className="dl-meta">
                Biznes egasi uchun: ko&apos;rsatkichlar, buyurtmalar, kassa, xodimlar, maosh va Excel
                yoki PDF hisobotlar — katta ekranda.
              </p>
              <Steps steps={DESKTOP_STEPS} />
              <p className="dl-foot">
                <Link to="/yordam/hisobotlar/kabinet">Batafsil qo&apos;llanma</Link>
                <span className="muted">Kabinet faqat biznes egasi uchun, xodimlar ilovadan ishlaydi.</span>
              </p>
            </div>
          </div>

          <div className="split-hero__visual">
            <PhoneFrame
              className="pf--login"
              label="Ilova ekrani: kirish oynasi — xodim telefon raqami va PIN-kod bilan, boshqaruvchi login va parol bilan kiradi"
            >
              <LoginScreen />
            </PhoneFrame>
            <p className="dl-caption">
              O&apos;rnatilgan ilova shu oynadan ochiladi. Hisobingiz bo&apos;lmasa — «Biznesni
              ro&apos;yxatdan o&apos;tkazish».
            </p>
          </div>
        </div>
      </section>

      <section className="section--tight band">
        <div className="container dl-extra">
          <div>
            <h2>Nima kerak</h2>
            <ul className="check-list">
              <li>Android 7.0 yoki undan yangi telefon, yoki iPhone</li>
              <li>Telegram — Android&apos;da o&apos;rnatish faylini olish uchun</li>
              <li>Internet (birinchi kirishda majburiy)</li>
              <li>Har bir xodim uchun alohida telefon</li>
            </ul>
          </div>
          <div>
            <h2>Yordam kerakmi</h2>
            <p>
              O&apos;rnatish yoki sozlashda qiynalsangiz — yozing. Qo&apos;ng&apos;iroq orqali birga
              sozlab beramiz.
            </p>
            <p className="dl-foot">
              <a className="btn btn--ghost" href={branding.supportTelegram} rel="noreferrer noopener">
                <Icon name="send" size={18} />
                Telegram orqali yozish
              </a>
              <Link to="/yordam">Yordam markazi</Link>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
