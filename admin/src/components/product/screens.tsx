import { useEffect, useState } from 'react';

import { Icon, type IconName } from '@/components/Icon';
import { formatDay } from '@/lib/dates';

/**
 * Ilova ekranlarining HTML nusxalari.
 *
 * Har biri ilovaning HAQIQIY ekranidan ko'chirilgan (emulyatordagi namuna
 * biznes skrinshotlari): sarlavha, pastki menyu, bo'lim va tugma nomlari
 * ilovadagi bilan bir xil — saytda ko'rgan narsasini odam ilovada ham
 * topishi kerak. Ism, manzil va summalar o'ylab topilgan.
 *
 * Hammasi BITTA buyurtmaning (№62) yo'lini ko'rsatadi: qabul → yuvish →
 * qadoqlash → topshirish, oxirida esa boshqaruvchining bosh ekrani.
 * Raqamlar bir-biriga mos (masalan, topshirishdagi summa xizmatlar
 * yig'indisiga teng).
 */

type NavKey = 'asosiy' | 'yangi' | 'yuvish' | 'qadoqlash' | 'yetgazma';

/** Pastki menyu — boshqaruvchida ilovadagidek beshta bo'lim. */
const NAV: { key: NavKey; label: string; icon: IconName; badge?: number }[] = [
  { key: 'asosiy', label: 'Asosiy', icon: 'layout' },
  { key: 'yangi', label: 'Yangi', icon: 'plus-circle' },
  { key: 'yuvish', label: 'Yuvish', icon: 'washer', badge: 4 },
  { key: 'qadoqlash', label: 'Qadoqlash', icon: 'archive', badge: 5 },
  { key: 'yetgazma', label: 'Yetgazma', icon: 'truck', badge: 6 },
];

function Nav({ active }: { active: NavKey }) {
  return (
    <div className="ax-nav">
      {NAV.map((n) => (
        <span key={n.key} className={`ax-nav__item${n.key === active ? ' is-on' : ''}`}>
          <span className="ax-nav__icon">
            <Icon name={n.icon} />
            {n.badge !== undefined && <span className="ax-badge">{n.badge}</span>}
          </span>
          {n.label}
        </span>
      ))}
    </div>
  );
}

function Head({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="ax-head">
      <div className="ax-head__text">
        <div className="ax-head__title">{title}</div>
        <div className="ax-head__sub">{sub}</div>
      </div>
      <div className="ax-head__icons">
        <Icon name="search" />
        <Icon name="bell" />
        <Icon name="shield" />
      </div>
    </div>
  );
}

type Row = { num: number; name: string; addr: string; late?: boolean };

function OrdersTable({ rows }: { rows: Row[] }) {
  return (
    <div className="ax-table">
      <div className="ax-tr ax-tr--head">
        <span>№</span>
        <span>Mijoz</span>
        <span>Manzil</span>
      </div>
      {rows.map((r) => (
        <div key={r.num} className={`ax-tr${r.late ? ' ax-tr--late' : ''}`}>
          <span className="ax-tr__num">{r.num}</span>
          <span className="ax-tr__name">{r.name}</span>
          <span>{r.addr}</span>
        </div>
      ))}
    </div>
  );
}

/* Namunaviy mijozlar — o'ylab topilgan. */
const ORDER = { num: 62, name: 'Ulug‘bek', addr: 'Mirzo Ulug‘bek, Buyuk Ipak yo‘li, 12-uy' };

const TODAY: Row[] = [
  { num: 62, name: ORDER.name, addr: 'Mirzo Ulug‘bek, Buyuk Ipak yo‘li' },
  { num: 61, name: 'Feruza opa', addr: 'Mirobod, Nukus ko‘chasi' },
  { num: 60, name: 'Jamshid', addr: 'Bektemir, Husayn Boyqaro' },
  { num: 59, name: 'Kamola', addr: 'Yunusobod, 4-mavze' },
  { num: 58, name: 'Sherzod aka', addr: 'Chilonzor, 9-kvartal' },
  { num: 57, name: 'Dildora', addr: 'Sergeli, Yangi hayot' },
  { num: 56, name: 'Otabek', addr: 'Yakkasaroy, Shota Rustaveli' },
  { num: 55, name: 'Madina', addr: 'Uchtepa, Lutfiy ko‘chasi' },
  { num: 54, name: 'Shoxrux', addr: 'Yashnobod, Mahtumquli' },
];

/* ------------------------------------------------------------------ */
/* Yangi buyurtmalar                                                  */
/* ------------------------------------------------------------------ */

export function NewOrdersScreen() {
  return (
    <div className="ax">
      <Head title="Yangi buyurtmalar" sub="Bugun: 13 ta" />
      <div className="ax__body">
        <div className="ax-search">
          <Icon name="search" />
          Mijoz telefoni, ismi yoki № — tez qidirish
        </div>
        <div className="ax-pills">
          <div className="ax-pill">
            <span style={{ color: 'var(--ax-orange)' }}>
              <Icon name="truck" />
            </span>
            <div>
              <div className="ax-pill__label">Olib kelish</div>
              <div className="ax-pill__value">2 ta</div>
            </div>
          </div>
          <div className="ax-pill">
            <span style={{ color: 'var(--ax-red)' }}>
              <Icon name="user-off" />
            </span>
            <div>
              <div className="ax-pill__label">Biriktirilmagan</div>
              <div className="ax-pill__value">1 ta</div>
            </div>
          </div>
          <div className="ax-pill">
            <span style={{ color: 'var(--ax-sky)' }}>
              <Icon name="washer" />
            </span>
            <div>
              <div className="ax-pill__label">Sexda</div>
              <div className="ax-pill__value">6 ta</div>
            </div>
          </div>
        </div>
        <OrdersTable rows={TODAY} />
        <span className="ax-fab">
          <Icon name="plus" />
          Yangi buyurtma
        </span>
      </div>
      <Nav active="yangi" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Buyurtma: xizmatlar o'lchanadi va yuviladi                         */
/* ------------------------------------------------------------------ */

export function OrderScreen() {
  return (
    <div className="ax">
      <div className="ax-bar">
        <Icon name="arrow-left" />
        <span className="ax-chip ax-chip--sky">
          <Icon name="washer" />
          Yuvilmoqda
        </span>
        <span className="ax-bar__spacer" />
        <Icon name="doc" />
        <Icon name="more" />
      </div>
      <div className="ax__body">
        <div className="ax-card">
          <div className="ax-row" style={{ alignItems: 'flex-start' }}>
            <span className="ax-order__num">{ORDER.num}</span>
            <div className="ax-grow">
              <div className="ax-order__name">{ORDER.name}</div>
              <div className="ax-order__addr">
                <Icon name="pin" />
                {ORDER.addr}
              </div>
            </div>
          </div>
          <div className="ax-divider" />
          <div className="ax-phone">
            <Icon name="phone" />
            +998 90 123 45 67
          </div>
          <span className="ax-due">
            <Icon name="calendar" />
            Topshirishga 3 kun qoldi
          </span>
        </div>

        <div className="ax-section">
          <div className="ax-title">Xizmatlar</div>
          <div className="ax-muted ax-small">3 ta xizmat</div>
        </div>

        <div className="ax-card ax-service">
          <div className="ax-row">
            <span className="ax-tile ax-tile--sky">
              <Icon name="washer" />
            </span>
            <div className="ax-grow">
              <div className="ax-service__name">Gilam yuvish</div>
              <div className="ax-service__meta">
                №62/1
                <span className="ax-chip ax-chip--sky ax-chip--sm">
                  <span className="ax-dot" />
                  Yuvilmoqda
                </span>
              </div>
            </div>
            <Icon name="more" />
          </div>
          <div className="ax-service__info ax-service__info--ok">
            <Icon name="ruler" />
            12 m² · 144 000 so‘m
          </div>
          <div className="ax-actions">
            <span className="ax-btn ax-btn--brand ax-btn--wide">
              <Icon name="archive" />
              Qadoqlashga
            </span>
          </div>
        </div>

        <div className="ax-card ax-service">
          <div className="ax-row">
            <span className="ax-tile ax-tile--violet">
              <Icon name="hourglass" />
            </span>
            <div className="ax-grow">
              <div className="ax-service__name">Gilam yuvish</div>
              <div className="ax-service__meta">
                №62/2
                <span className="ax-chip ax-chip--violet ax-chip--sm">
                  <span className="ax-dot" />
                  Navbatda
                </span>
              </div>
            </div>
            <Icon name="more" />
          </div>
          <div className="ax-service__info ax-service__info--bad">
            <Icon name="alert" />
            O‘lchanmagan
          </div>
          <div className="ax-actions">
            <span className="ax-btn ax-btn--outline">
              <Icon name="ruler" />
              O‘lchash
            </span>
            <span className="ax-btn ax-btn--sky">
              <Icon name="washer" />
              Yuvish
            </span>
          </div>
        </div>

        {/* Summalar boshqa ekranlar bilan bir xil: 144 000 + 13,5 m² dagi
            162 000 + 50 000 = 356 000 — Yetgazmadagi "Buyurtma narxi". */}
        <div className="ax-card ax-service">
          <div className="ax-row">
            <span className="ax-tile ax-tile--violet">
              <Icon name="hourglass" />
            </span>
            <div className="ax-grow">
              <div className="ax-service__name">Kiyim yuvish</div>
              <div className="ax-service__meta">
                №62/3
                <span className="ax-chip ax-chip--violet ax-chip--sm">
                  <span className="ax-dot" />
                  Navbatda
                </span>
              </div>
            </div>
            <Icon name="more" />
          </div>
          <div className="ax-service__info ax-service__info--ok">
            <Icon name="ruler" />
            2 kg · 50 000 so‘m
          </div>
          <div className="ax-actions">
            <span className="ax-btn ax-btn--sky ax-btn--wide">
              <Icon name="washer" />
              Yuvish
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Qadoqlash                                                          */
/* ------------------------------------------------------------------ */

export function PackagingScreen() {
  return (
    <div className="ax">
      <Head title="Qadoqlash" sub="5 ta buyurtma · 12 ta xizmat" />
      <div className="ax__body">
        <OrdersTable
          rows={[
            { num: 62, name: ORDER.name, addr: 'Mirzo Ulug‘bek, Buyuk Ipak yo‘li' },
            { num: 57, name: 'Dildora', addr: 'Sergeli, Yangi hayot' },
            { num: 53, name: 'Gulnora', addr: 'Olmazor, Qorasaroy' },
            { num: 50, name: 'Rustam aka', addr: 'Yakkasaroy, Bobur ko‘chasi' },
            { num: 48, name: 'Malika', addr: 'Shayxontohur, Navoiy', late: true },
          ]}
        />
      </div>
      <Nav active="qadoqlash" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Yetgazma: tayyor buyurtmani topshirish va to'lov                    */
/* ------------------------------------------------------------------ */

export function DeliveryScreen() {
  return (
    <div className="ax">
      <Head title="Yetgazma" sub="6 ta buyurtma kutilmoqda" />
      <div className="ax__body">
        <div className="ax-tabs">
          <span className="ax-tab">
            Olib kelish <span className="ax-count ax-count--orange">2</span>
          </span>
          <span className="ax-tab">Deyarli tayyor</span>
          <span className="ax-tab is-on">
            Tayyor <span className="ax-count ax-count--green">4</span>
          </span>
        </div>
        <div className="ax-filters">
          <span className="ax-filter is-on">Barchasi</span>
          <span className="ax-filter">Manzil</span>
          <span className="ax-filter">Sana</span>
          <span className="ax-filter">Eng qimmat</span>
        </div>
        <OrdersTable
          rows={[
            { num: 62, name: ORDER.name, addr: 'Mirzo Ulug‘bek, Buyuk Ipak yo‘li' },
            { num: 59, name: 'Kamola', addr: 'Yunusobod, 4-mavze' },
            { num: 58, name: 'Sherzod aka', addr: 'Chilonzor, 9-kvartal' },
            { num: 51, name: 'Nodira', addr: 'Sergeli, Yangi hayot' },
          ]}
        />
      </div>
      <Nav active="yetgazma" />

      {/* To'lov oynasi ilovadagidek butun ekran ustidan chiqadi. */}
      <div className="ax-scrim" />
      <div className="ax-sheet">
        <div className="ax-sheet__grip" />
        <div className="ax-sheet__title">Topshirish · №{ORDER.num}</div>
        <div className="ax-muted ax-small" style={{ marginBottom: 'calc(8 * var(--u))' }}>
          {ORDER.name} · mijozdan olingan to‘lov
        </div>
        <div className="ax-kv">
          <span className="ax-muted">Buyurtma narxi</span>
          <b>356 000 so‘m</b>
        </div>
        <div className="ax-kv">
          <span className="ax-muted">Oldindan to‘lov</span>
          <b>100 000 so‘m</b>
        </div>
        <div className="ax-kv ax-kv--total">
          <span>Olinishi kerak</span>
          <b>256 000 so‘m</b>
        </div>
        <div className="ax-seg">
          <span className="is-on">
            <Icon name="money" />
            Naqd pul
          </span>
          <span>
            <Icon name="card" />
            Karta
          </span>
        </div>
        <div className="ax-sheet__links">
          <span>Qarzga</span>
          <span>Skidka</span>
        </div>
        <span className="ax-btn ax-btn--brand" style={{ width: '100%' }}>
          <Icon name="check" />
          Topshirildi
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Asosiy: boshqaruvchining bosh ekrani                               */
/* ------------------------------------------------------------------ */

const WEEKDAYS = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];

/**
 * Bugungi sana — faqat brauzerda. Tayyor HTML (prerender) yig'ilgan kuni
 * qotib qolmasligi uchun serverda umumiy "Bugun" yoziladi, sana esa
 * sahifa ochilgach qo'yiladi.
 */
function useToday(): { title: string; sub: string } {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
  }, []);
  if (now === null) return { title: 'Bugun', sub: 'Kunlik ko‘rinish' };
  const weekday = new Date(now + 5 * 3_600_000).getUTCDay();
  return { title: `Bugun · ${formatDay(now)}`, sub: WEEKDAYS[weekday] ?? '' };
}

export function HomeScreen() {
  const today = useToday();
  return (
    <div className="ax">
      <Head title="Asosiy" sub="Namuna Gilam" />
      <div className="ax__body">
        <div className="ax-card ax-row">
          <span className="ax-tile ax-tile--brand">
            <Icon name="calendar" />
          </span>
          <div className="ax-grow">
            <div className="ax-strong">{today.title}</div>
            <div className="ax-muted ax-small">{today.sub}</div>
          </div>
          <span className="ax-chev">
            <Icon name="chevron-down" />
          </span>
        </div>

        <div className="ax-card ax-row">
          <span className="ax-tile ax-tile--green">
            <Icon name="wallet" />
          </span>
          <div className="ax-grow">
            <div className="ax-small ax-muted">Kassa</div>
            <div className="ax-money">8 253 500 so‘m</div>
            <div className="ax-small ax-muted">Naqd 4 129 000 · Karta 4 124 500</div>
            <div className="ax-small ax-warn">Qo‘llarda: 567 000 so‘m</div>
          </div>
          <span className="ax-chev">
            <Icon name="chevron-right" />
          </span>
        </div>

        <div className="ax-card">
          <div className="ax-row">
            <span className="ax-tile ax-tile--brand">
              <Icon name="store" />
            </span>
            <span className="ax-title">Savdo jarayoni</span>
          </div>
          <div className="ax-pair">
            <div className="ax-stat ax-stat--brand">
              <div className="ax-stat__label">
                <Icon name="check" />
                Buyurtma olindi
              </div>
              <div className="ax-stat__value">
                13
                <Icon name="chevron-right" />
              </div>
            </div>
            <div className="ax-stat ax-stat--green">
              <div className="ax-stat__label">
                <Icon name="download" />
                Olib kelindi
              </div>
              <div className="ax-stat__value">
                11
                <Icon name="chevron-right" />
              </div>
            </div>
          </div>
          <div className="ax-lines">
            <div className="ax-muted ax-small ax-strong">Olib kelingan xizmatlar</div>
            <div className="ax-line">
              <b>Gilam yuvish:</b> 127 m²<span className="ax-sum">1 524 000 so‘m</span>
            </div>
            <div className="ax-line">
              <b>Ipak gilam:</b> 12 m²<span className="ax-sum">240 000 so‘m</span>
            </div>
            <div className="ax-line">
              <b>Kiyim yuvish:</b> 8 kg<span className="ax-sum">200 000 so‘m</span>
            </div>
            <div className="ax-line">
              <b>Parda yuvish:</b> 5,5 m<span className="ax-sum">82 500 so‘m</span>
            </div>
          </div>
          <div className="ax-total">
            <span>Jami hisoblangan</span>
            <span className="ax-sum">2 046 500 so‘m</span>
          </div>
        </div>
      </div>
      <Nav active="asosiy" />
    </div>
  );
}
