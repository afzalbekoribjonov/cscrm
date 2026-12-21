import { Link } from 'react-router-dom';

import { Icon, type IconName } from '@/components/Icon';
import { branding } from '@/lib/branding';
import { useSeo } from '@/lib/seo';
import { LESSONS } from '@/pages/marketing/videos/catalog';

import '@/styles/pages.css';

type Channel = {
  icon: IconName;
  label: string;
  value: string;
  href: string;
  hint: string;
  main?: boolean;
};

/* Telegram birinchi va ajralib turadi: eng tez javob o'sha yerda. */
const CHANNELS: Channel[] = [
  {
    icon: 'send',
    label: 'Telegram',
    value: branding.supportTelegram.replace('https://', ''),
    href: branding.supportTelegram,
    hint: 'Eng tez javob shu yerda',
    main: true,
  },
  {
    icon: 'phone',
    label: 'Telefon',
    value: branding.supportPhone,
    href: `tel:${branding.supportPhone.replace(/\s/g, '')}`,
    hint: 'Ish kunlari, 9:00–19:00',
  },
  {
    icon: 'mail',
    label: 'E-pochta',
    value: branding.supportEmail,
    href: `mailto:${branding.supportEmail}`,
    hint: 'Batafsil savollar uchun',
  },
];

/* Saytda allaqachon va'da qilingan yordam turlari — yangisi qo'shilmaydi. */
const HELP_WITH: { title: string; text: string }[] = [
  {
    title: "Tizimni ko'rsatib beramiz",
    text: "Qo'ng'iroq qiling yoki yozing — ilovani ko'rsatib, savollaringizga javob beramiz.",
  },
  {
    title: "O'rnatish va sozlash",
    text: "Ilovani o'rnatish, xizmat va narxlarni, xodimlar va qoidalarni kiritishda birga sozlaymiz.",
  },
  {
    title: "To'lov va obuna",
    text: "To'lov rekvizitlarini beramiz; to'lov tasdiqlangach obuna darhol uzayadi.",
  },
  {
    title: 'Taklif yoki xato',
    text: "Ilovada nimadir yetishmasa yoki noto'g'ri ishlasa\u00a0— yozing.",
  },
];

/* Yordam markazida eng ko'p o'qiladiganlar (content.ts dagi `popular`). */
const READS: { title: string; to: string }[] = [
  { title: "Android ilovani o'rnatish", to: '/yordam/boshlash/android-ilovani-ornatish' },
  { title: 'Birinchi kun: sozlash tartibi', to: '/yordam/boshlash/birinchi-sozlash' },
  { title: "Xodim qo'shish", to: '/yordam/xodimlar/xodim-qoshish' },
  { title: "Obunani uzaytirish: to'lov tartibi", to: '/yordam/obuna/obunani-uzaytirish' },
  { title: 'Parol yoki PIN-kodni unutdim', to: '/yordam/ilova/parol-yoki-pin-unutildi' },
  { title: "iPhone'da ishlatish: work.cscrm.uz", to: '/yordam/boshlash/iphone-da-ishlatish' },
];

/** E-pochta tor ekranda «@» dan oldin bo'linsin — so'z o'rtasidan emas. */
function breakable(value: string) {
  const at = value.indexOf('@');
  if (at < 1) return value;
  return (
    <>
      {value.slice(0, at)}
      <wbr />
      {value.slice(at)}
    </>
  );
}

export function ContactPage() {
  useSeo('Aloqa', "CSCRM bilan bog'lanish: Telegram, telefon va e-pochta.");

  return (
    <>
      <section className="container contact">
        <div>
          <h1>Savolingiz bormi?</h1>
          <p className="contact__lead">
            Tizimni ko&apos;rmoqchimisiz yoki biror narsa noaniqmi — yozing yoki qo&apos;ng&apos;iroq
            qiling.
          </p>

          <h2 className="contact__h">Nimada yordam beramiz</h2>
          <ul className="contact__list">
            {HELP_WITH.map((h) => (
              <li key={h.title}>
                <b>{h.title}.</b> {h.text}
              </li>
            ))}
          </ul>
        </div>

        <div className="channels">
          {CHANNELS.map((c) => (
            <a
              key={c.label}
              className={c.main ? 'channel channel--main' : 'channel'}
              href={c.href}
              rel="noreferrer noopener"
            >
              <span className="channel__icon">
                <Icon name={c.icon} />
              </span>
              <span className="channel__text">
                <span className="channel__label">{c.label}</span>
                <span className="channel__value">{breakable(c.value)}</span>
                <span className="channel__hint">{c.hint}</span>
              </span>
              <span className="channel__go" aria-hidden="true">
                <Icon name="chevron-right" size={20} />
              </span>
            </a>
          ))}
        </div>
      </section>

      <section className="section--tight band">
        <div className="container">
          <h2 className="sec-title">Javobni o&apos;zingiz ham topishingiz mumkin</h2>
          <p className="reads__lead">
            Yordam markazida ilovaning har bir bo&apos;limi bo&apos;yicha qisqa qo&apos;llanmalar bor
            {LESSONS.length > 0 ? ", Darsliklar bo'limida esa — video" : ''}.
          </p>
          <ul className="reads">
            {READS.map((r) => (
              <li key={r.to}>
                <Link to={r.to}>
                  <Icon name="doc" size={18} />
                  <span>{r.title}</span>
                  <Icon name="chevron-right" size={18} />
                </Link>
              </li>
            ))}
          </ul>
          <div className="reads__more">
            <Link className="btn btn--ghost" to="/yordam">
              <Icon name="help" size={18} />
              Yordam markazi
            </Link>
            {LESSONS.length > 0 && (
              <Link className="btn btn--ghost" to="/video-darslar">
                <Icon name="play" size={18} />
                Video darslar
              </Link>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
