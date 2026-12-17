import { Link } from 'react-router-dom';

import { Icon } from '@/components/Icon';
import { Reveal } from '@/components/Reveal';
import { branding } from '@/lib/branding';
import { trialDays } from '@/lib/plans';
import { useSeo } from '@/lib/seo';
import { useDownload, type AppRelease } from '@/lib/use-download';

/** Bot nomi havoladan — sahifada `@cscrmuz_bot` ko'rinishida chiqadi. */
const BOT_NAME = `@${branding.appBotUrl.replace(/^https:\/\/t\.me\//, '')}`;

const WEB_HOST = branding.webAppUrl.replace(/^https?:\/\//, '');

const STEPS = [
  {
    title: 'Botni oching',
    text: 'Yuqoridagi tugmani bosing — Telegram\'da CSCRM\'ning rasmiy boti ochiladi.',
  },
  {
    title: '«Start» ni bosing',
    text: 'Pastdagi «Start» (Boshlash) tugmasini bosing — bot o\'rnatish faylini darhol yuboradi.',
  },
  {
    title: 'Faylni o\'rnating',
    text: 'Faylni bosing va «O\'rnatish» ni tanlang. Telefon so\'rasa, Telegram\'ga ilova o\'rnatishga ruxsat bering — ilova Play Market\'da emas, bu odatiy hol.',
  },
  {
    title: 'Ilovaga kiring',
    text: 'Biznes egasi ro\'yxatdan o\'tadi yoki login va parol bilan kiradi. Xodim — telefon raqami va PIN-kod bilan.',
  },
];

/** "Versiya 1.1.0 · 60 MB · Android 7.0 va undan yangi" — borini ko'rsatadi. */
function releaseMeta(app: AppRelease | null): string {
  const parts: string[] = [];
  if (app?.status === 'ready' && app.version) parts.push(`Versiya ${app.version}`);
  if (app?.status === 'ready' && app.sizeMb) parts.push(`${String(app.sizeMb).replace('.', ',')} MB`);
  parts.push('Android 7.0 va undan yangi');
  return parts.join(' · ');
}

export function DownloadPage() {
  useSeo(
    'Ilovani yuklab olish',
    'CSCRM Android ilovasini rasmiy Telegram botdan yuklab oling. iPhone uchun — work.cscrm.uz veb-versiyasi, kompyuter uchun — kabinet.',
  );

  const { app, fallbackUrl } = useDownload();
  // Bot faylni bera olmasligi ANIQ bo'lsagina boshqa yo'l taklif qilinadi.
  // Javob kelmagan yoki noma'lum bo'lsa tugma ishlayveradi.
  const botUnavailable = app?.status === 'off' || app?.status === 'none';

  return (
    <>
      <section className="section--tight">
        <div className="container" style={{ maxWidth: 880 }}>
          <div className="section-head">
            <span className="eyebrow">Yuklab olish</span>
            <h1>CSCRM ilovasini o&apos;rnating</h1>
            <p>
              Android telefonda — ilova, iPhone&apos;da — veb-versiya,
              kompyuterda — kabinet. {trialDays} kun bepul, karta kerak emas.
            </p>
          </div>

          <article className="card download-main">
            <div className="download-main__head">
              <span className="icon-box">
                <Icon name="download" />
              </span>
              <div>
                <h2>Android</h2>
                <p className="muted">Telefon va planshetlar uchun ilova</p>
              </div>
            </div>

            <a className="btn btn--primary btn--lg download-main__btn" href={branding.appDownloadUrl} rel="noreferrer noopener">
              <Icon name="send" size={20} />
              Telegram bot orqali yuklab olish
            </a>

            <p className="download-meta">{releaseMeta(app)}</p>

            <p className="download-note">
              O&apos;rnatish fayli Telegram&apos;dagi rasmiy <strong>{BOT_NAME}</strong> botidan
              keladi — bot uni bir zumda yuboradi. Yangi versiya chiqqanda ilovaning o&apos;zi
              xabar beradi.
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
            ) : (
              fallbackUrl && (
                <p className="download-fallback">
                  Telegram&apos;dan foydalanmaysizmi?{' '}
                  <a href={fallbackUrl} rel="noreferrer noopener">
                    Faylni to&apos;g&apos;ridan-to&apos;g&apos;ri yuklab oling
                  </a>
                </p>
              )
            )}
          </article>

          <div className="grid grid--2 download-others">
            <article className="card">
              <span className="icon-box">
                <Icon name="phone" />
              </span>
              <h3>iPhone va iPad</h3>
              <p className="muted">
                O&apos;rnatish shart emas: Safari&apos;da <strong>{WEB_HOST}</strong> ni oching va
                «Ulashish» → «Bosh ekranga qo&apos;shish» ni bosing. Ilovadek ishlaydi, imkoniyatlari
                bir xil.
              </p>
              <div className="download-actions">
                <a className="btn btn--ghost" href={branding.webAppUrl} rel="noreferrer noopener">
                  {WEB_HOST} ni ochish
                  <Icon name="external" size={16} />
                </a>
                <Link to="/yordam/boshlash/iphone-da-ishlatish">Batafsil qo&apos;llanma</Link>
              </div>
            </article>

            <article className="card">
              <span className="icon-box">
                <Icon name="monitor" />
              </span>
              <h3>Kompyuter</h3>
              <p className="muted">
                Biznes egasi kompyuterda <strong>kabinet</strong> orqali ishlaydi: bosh sahifa,
                buyurtmalar, kassa, maosh va hisobotlar — katta ekranda.
              </p>
              <div className="download-actions">
                <Link className="btn btn--ghost" to="/kabinet">
                  Kabinetga kirish
                </Link>
                <Link to="/yordam/hisobotlar/kabinet">Batafsil qo&apos;llanma</Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="section band">
        <div className="container" style={{ maxWidth: 820 }}>
          <div className="section-head">
            <span className="eyebrow">Android&apos;ga o&apos;rnatish</span>
            <h2>To&apos;rtta qadam</h2>
          </div>

          <ol className="download-steps">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <Reveal delay={i * 70}>
                  <article className="card download-step">
                    <span className="step__num" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div>
                      <h3>{s.title}</h3>
                      <p className="muted">{s.text}</p>
                    </div>
                  </article>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section--tight">
        <div className="container" style={{ maxWidth: 820 }}>
          <div className="grid grid--2">
            <article className="card">
              <span className="icon-box">
                <Icon name="check" />
              </span>
              <h3>Nima kerak</h3>
              <ul className="check-list">
                <li>Android 7.0 yoki undan yangi telefon</li>
                <li>Telegram — o&apos;rnatish faylini olish uchun</li>
                <li>Internet (birinchi kirishda majburiy)</li>
                <li>Har bir xodim uchun alohida telefon</li>
              </ul>
            </article>

            <article className="card">
              <span className="icon-box">
                <Icon name="help" />
              </span>
              <h3>Yordam kerakmi</h3>
              <p className="muted" style={{ fontSize: '0.96rem' }}>
                O&apos;rnatish yoki sozlashda qiynalsangiz — yozing. Qo&apos;ng&apos;iroq orqali
                birga sozlab beramiz.
              </p>
              <div className="download-actions">
                <a className="btn btn--ghost" href={branding.supportTelegram} rel="noreferrer noopener">
                  Telegram orqali yozish
                </a>
                <Link to="/yordam/boshlash/android-ilovani-ornatish">Yordam markazi</Link>
              </div>
            </article>
          </div>
        </div>
      </section>
    </>
  );
}
