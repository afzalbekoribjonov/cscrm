import { useState } from 'react';

import { Icon, type IconName } from '@/components/Icon';
import { ButtonLink, Card } from '@/components/ui';
import { cx } from '@/components/ui/logic';
import type { Dashboard } from '@/lib/cabinet/data/useDashboard';
import { formatDays, formatShare } from '@/lib/cabinet/finance';
import { compact, count, num, som } from '@/lib/cabinet/format';
import { sumOf } from '@/lib/cabinet/sections';
import { DAY, periodLabel } from '@/lib/cabinet/time';

import { MoneySplit, RankBars } from './charts';
import type { ListId } from './lists';
import { BlockState, Empty, Money, MoreButton } from './parts';

type Open = (id: ListId) => void;

const SHOW = 5;

/* ------------------------------------------------------------------ */
/* Savdo jarayoni                                                      */
/* ------------------------------------------------------------------ */

export function SalesBlock({ d, onOpen }: { d: Dashboard; onOpen: Open }) {
  const s = d.sales.data;
  return (
    <Card title="Savdo jarayoni" description={`${periodLabel(d.period, d.now)} · olib kelingan xizmatlar narxi bo'yicha`} className="cab-block">
      <BlockState loading={d.sales.loading} error={d.sales.error} rows={5}>
        {() =>
          s && (
            <>
              <div className="cab-stats">
                <button type="button" className="cab-stat" onClick={() => onOpen('olindi')}>
                  <span className="cab-stat__label">Buyurtma olindi</span>
                  <span className="cab-stat__value">{num(s.created.length)}</span>
                </button>
                <button type="button" className="cab-stat" onClick={() => onOpen('olib-kelindi')}>
                  <span className="cab-stat__label">Olib kelindi</span>
                  <span className="cab-stat__value">{num(s.brought.length)}</span>
                </button>
                <div className="cab-stat is-wide">
                  <span className="cab-stat__label">Jami hisoblangan</span>
                  <span className="cab-stat__value"><Money value={s.total} /></span>
                </div>
              </div>
              {s.rows.length === 0 ? (
                <Empty>Bu davrda sexga xizmat kelmagan.</Empty>
              ) : (
                <>
                  <RankBars
                    rows={s.rows.slice(0, SHOW).map((r) => ({
                      key: r.productId,
                      label: r.name,
                      value: r.sum,
                      sub: r.parts.map((p) => p[0]).join(' · '),
                    }))}
                  />
                  {s.rows.length > SHOW && <MoreButton count={s.rows.length} label="Barcha xizmatlar" onClick={() => onOpen('xizmatlar')} />}
                </>
              )}
            </>
          )
        }
      </BlockState>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Tushum tarkibi                                                      */
/* ------------------------------------------------------------------ */

export function IncomeMixBlock({ d, onOpen }: { d: Dashboard; onOpen: Open }) {
  const f = d.finance.data;
  const k = d.kpis.data;
  return (
    <Card title="Tushum qanday olindi" description="Pul qaysi kuni olingan bo'lsa, o'sha kunga yoziladi" className="cab-block">
      <BlockState loading={d.finance.loading} error={d.finance.error} rows={4}>
        {() =>
          f && (
            <>
              <MoneySplit
                label="Tushum usullari"
                segments={[
                  { key: 'naqd', label: 'Naqd', value: f.income.cash, color: 'var(--chart-1)' },
                  { key: 'karta', label: 'Karta', value: f.income.card, color: 'var(--chart-2)' },
                  { key: 'boshqa', label: 'Boshqa', value: f.income.other, color: 'var(--chart-3)' },
                ]}
              />
              <dl className="cab-facts">
                <div>
                  <dt>Qarz to'lovlari</dt>
                  <dd>{som(f.income.debtPayments)}</dd>
                </div>
                {k && (
                  <div>
                    <dt>O'rtacha chek</dt>
                    <dd>{k.delivered > 0 ? som(k.averageCheck) : '—'}</dd>
                  </div>
                )}
              </dl>
              <MoreButton count={d.payments.data?.length ?? 0} label="Barcha tushumlar" onClick={() => onOpen('tushum')} />
            </>
          )
        }
      </BlockState>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Ish jarayoni                                                        */
/* ------------------------------------------------------------------ */

const STAGES: { id: ListId; label: string; icon: IconName; key: 'pickup' | 'queued' | 'washing' | 'packaging' | 'almostReady' | 'ready' | 'warehouse'; tone?: string }[] = [
  { id: 'olib-kelish', label: 'Olib kelish', icon: 'truck', key: 'pickup' },
  { id: 'navbat', label: 'Navbatda', icon: 'clock', key: 'queued' },
  { id: 'yuvilmoqda', label: 'Yuvilmoqda', icon: 'activity', key: 'washing' },
  { id: 'qadoqlash', label: 'Qadoqlashda', icon: 'box', key: 'packaging' },
  { id: 'deyarli', label: 'Deyarli tayyor', icon: 'sparkle', key: 'almostReady' },
  { id: 'tayyor', label: 'Tayyor', icon: 'check', key: 'ready', tone: 'ok' },
  { id: 'ombor', label: 'Omborda', icon: 'archive', key: 'warehouse', tone: 'warn' },
];

export function WorkBlock({ d, onOpen }: { d: Dashboard; onOpen: Open }) {
  const w = d.work.data;
  const team = w?.team;
  return (
    <Card
      title="Ish jarayoni"
      description={w?.current ? 'Hozirgi holat va davrda bajarilgan ish' : `${periodLabel(d.period, d.now)} · bajarilgan ish`}
      className="cab-block"
    >
      <BlockState loading={d.work.loading} error={d.work.error} rows={4}>
        {() =>
          w && (
            <>
              {w.current ? (
                <>
                <ol className="cab-pipe" aria-label="Buyurtmalar hozir qayerda">
                  {STAGES.map((st) => {
                    const list = w.current![st.key];
                    return (
                      <li key={st.id}>
                        <button
                          type="button"
                          className={cx('cab-pipe__step', st.tone && `is-${st.tone}`, list.length === 0 && 'is-empty')}
                          onClick={() => onOpen(st.id)}
                        >
                          <span className="cab-pipe__head">
                            <Icon name={st.icon} size={16} />
                            {st.label}
                          </span>
                          <span className="cab-pipe__count">{num(list.length)}</span>
                          {/* Olib kelinmagan buyurtmada narx hali yo'q — "0" emas, "—". */}
                          <span className="cab-pipe__sum">{sumOf(list) > 0 ? compact(sumOf(list)) : '—'}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
                <p className="cab-note">
                  <Icon name="info" size={16} />
                  <span>
                    Ishda jami <b>{count(w.current.inWork)}</b> buyurtma (ombordagilarsiz). Xizmatlari turli bosqichda bo'lgan
                    buyurtma har bir bosqichda ko'rinadi.
                    {w.activeCapped && ' Faol buyurtmalar juda ko\'p — faqat oxirgi 500 tasi hisobga olindi.'}
                  </span>
                </p>
                </>
              ) : (
                <p className="cab-note">
                  <Icon name="info" size={16} /> Buyurtmalarning hozirgi joyi bugungi kunni o'z ichiga olgan davrda ko'rinadi.
                </p>
              )}

              {d.work.workUnavailable ? (
                <p className="cab-note">
                  <Icon name="lock" size={16} /> Bajarilgan ish hisobi hali ochilmagan (ilovaning yangi baza qoidalari kerak).
                </p>
              ) : (
                <dl className="cab-done">
                  <div>
                    <dt>Yuvildi</dt>
                    <dd>{team && team.washN > 0 ? team.wash.label(' · ', `${team.washN} xizmat`) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Qadoqlandi</dt>
                    <dd>{team && team.packN > 0 ? team.pack.label(' · ', `${team.packN} xizmat`) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Qayta yuvishga qaytdi</dt>
                    <dd className={team && team.rewashN > 0 ? 'cab-neg' : undefined}>{team && team.rewashN > 0 ? count(team.rewashN) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Topshirildi</dt>
                    <dd>
                      <button type="button" className="cab-link" onClick={() => onOpen('topshirildi')}>
                        {count(w.delivered.length)} · {som(w.deliveredSum)}
                      </button>
                    </dd>
                  </div>
                </dl>
              )}
            </>
          )
        }
      </BlockState>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Kassa                                                               */
/* ------------------------------------------------------------------ */

export function KassaBlock({ d, onOpen }: { d: Dashboard; onOpen: Open }) {
  const k = d.kassa.data;
  return (
    <Card
      title="Kassa"
      description="Hozirgi qoldiq — jonli"
      className="cab-block"
      actions={
        <ButtonLink to="/kabinet/kassa" variant="outline" size="sm" iconEnd="arrow-right">
          Kassa
        </ButtonLink>
      }
    >
      <BlockState
        loading={d.kassa.loading}
        error={d.kassa.error}
        unavailable={d.kassa.unavailable}
        unavailableText="Kassa ma'lumoti hali ochilmagan. Ilovaning yangi baza qoidalari joylangach shu yerda jonli ko'rinadi."
        rows={4}
      >
        {() =>
          k && (
            <>
              <div className="cab-kassa">
                <div className="cab-kassa__main">
                  <span className="cab-kassa__label">Kassada</span>
                  <Money value={k.kassa.naqd + k.kassa.karta} size="lg" />
                  <span className="cab-kassa__split">
                    Naqd {som(k.kassa.naqd)} · Karta {som(k.kassa.karta)}
                  </span>
                </div>
                <button type="button" className="cab-kassa__hands" onClick={() => onOpen('kassa')}>
                  <span className="cab-kassa__label">Xodimlar qo'lida</span>
                  <Money value={k.inHands.naqd + k.inHands.karta} />
                  <span className="cab-kassa__split">{k.hands.length > 0 ? `${k.hands.length} xodimda` : 'Hammasi topshirilgan'}</span>
                </button>
              </div>
              {k.hands.length > 0 && (
                <ul className="cab-rows">
                  {k.hands.slice(0, 4).map((h) => (
                    <li key={h.employeeId}>
                      <span className="cab-rows__name">{h.label}</span>
                      <span className="cab-rows__sub">
                        {h.money.naqd ? `naqd ${compact(h.money.naqd)}` : ''}
                        {h.money.naqd && h.money.karta ? ' · ' : ''}
                        {h.money.karta ? `karta ${compact(h.money.karta)}` : ''}
                      </span>
                      <span className="cab-rows__value">{som(h.total)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {k.hands.length > 4 && <MoreButton count={k.hands.length} onClick={() => onOpen('kassa')} />}
            </>
          )
        }
      </BlockState>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Qarzdorlar                                                          */
/* ------------------------------------------------------------------ */

export function DebtBlock({ d, onOpen }: { d: Dashboard; onOpen: Open }) {
  const q = d.debts.data;
  return (
    <Card title="Qarzdor mijozlar" description="Hozirgi holat" className="cab-block">
      <BlockState loading={d.debts.loading} error={d.debts.error} rows={4}>
        {() =>
          q &&
          (q.orders.length === 0 ? (
            <Empty icon="check">Qarzdor mijoz yo'q — hamma to'lagan.</Empty>
          ) : (
            <>
              <div className="cab-debt">
                <Money value={q.total} size="lg" />
                <span className="cab-debt__count">{count(q.orders.length)} buyurtmada</span>
              </div>
              <ul className="cab-rows">
                {q.orders.slice(0, 4).map((o) => (
                  <li key={o.id}>
                    <span className="cab-rows__name">{o.customerName || 'Mijoz'}</span>
                    <span className="cab-rows__sub">
                      № {o.id}
                      {o.deliveredAt ? ` · ${Math.max(0, Math.floor((d.now - o.deliveredAt) / DAY))} kun` : ''}
                    </span>
                    <span className="cab-rows__value cab-neg">{som(o.debtAmount)}</span>
                  </li>
                ))}
              </ul>
              {q.orders.length > 4 && <MoreButton count={q.orders.length} onClick={() => onOpen('qarz')} />}
            </>
          ))
        }
      </BlockState>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Chiqimlar                                                           */
/* ------------------------------------------------------------------ */

export function ExpensesBlock({ d, onOpen }: { d: Dashboard; onOpen: Open }) {
  const e = d.expenses.data;
  return (
    <Card title="Chiqimlar" description={`${periodLabel(d.period, d.now)} · turkumlar bo'yicha`} className="cab-block">
      <BlockState loading={d.expenses.loading} error={d.expenses.error} rows={5}>
        {() =>
          e &&
          (e.list.length === 0 ? (
            <Empty>Bu davrda chiqim yozilmagan.</Empty>
          ) : (
            <>
              <RankBars
                color="var(--chart-2)"
                rows={e.byCategory.slice(0, 6).map((c) => ({ key: c.id, label: c.name, value: c.amount, sub: count(c.count) }))}
                onRow={() => onOpen('chiqim')}
              />
              <dl className="cab-facts">
                <div>
                  <dt>Kassadan</dt>
                  <dd>{som(e.bySource.kassa)}</dd>
                </div>
                <div>
                  <dt>Xodim qo'lidagi puldan</dt>
                  <dd>{som(e.bySource.hand)}</dd>
                </div>
                <div>
                  <dt>Shaxsiy puldan</dt>
                  <dd>{som(e.bySource.personal)}</dd>
                </div>
              </dl>
              <MoreButton count={e.list.length} label="Barcha chiqimlar" onClick={() => onOpen('chiqim')} />
            </>
          ))
        }
      </BlockState>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Jamoa                                                               */
/* ------------------------------------------------------------------ */

type TeamTab = 'yuvuvchilar' | 'qadoqlovchilar' | 'dastavchiklar' | 'qabul';

export function TeamBlock({ d, onOpen }: { d: Dashboard; onOpen: Open }) {
  const t = d.team.data;
  const [tab, setTab] = useState<TeamTab>('yuvuvchilar');
  const tabs: { id: TeamTab; label: string; n: number }[] = [
    { id: 'yuvuvchilar', label: 'Yuvish', n: t?.washers.length ?? 0 },
    { id: 'qadoqlovchilar', label: 'Qadoqlash', n: t?.packers.length ?? 0 },
    { id: 'dastavchiklar', label: 'Yetkazish', n: t?.couriers.length ?? 0 },
    { id: 'qabul', label: 'Qabul', n: t?.dispatchers.length ?? 0 },
  ];
  const rows: { id: string; name: string; sub: string; value: string }[] = !t
    ? []
    : tab === 'dastavchiklar'
      ? t.couriers.map((c) => ({
          id: c.id,
          name: c.name,
          sub: [c.delivered ? `topshirdi ${c.delivered}` : '', c.brought ? `olib keldi ${c.brought}` : '', Math.abs(c.handTotal) >= 1 ? `qo'lida ${compact(c.handTotal)}` : '']
            .filter(Boolean)
            .join(' · '),
          value: c.pay ? som(c.pay) : '—',
        }))
      : (tab === 'yuvuvchilar' ? t.washers : tab === 'qadoqlovchilar' ? t.packers : t.dispatchers).map((r) => ({
          id: r.id,
          name: r.name,
          sub: r.amounts,
          value: r.pay ? som(r.pay) : '—',
        }));

  return (
    <Card title="Jamoa" description={`${periodLabel(d.period, d.now)} · kim qancha ish qildi`} className="cab-block">
      <BlockState
        loading={d.team.loading}
        error={d.team.error}
        rows={5}
      >
        {() => (
          <>
            <div className="cab-seg is-small" role="tablist" aria-label="Ish turi">
              {tabs.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === x.id}
                  className={cx('cab-seg__btn', tab === x.id && 'is-active')}
                  onClick={() => setTab(x.id)}
                >
                  {x.label}
                  <span className="cab-seg__count">{x.n}</span>
                </button>
              ))}
            </div>
            {d.team.workUnavailable && tab !== 'dastavchiklar' ? (
              <p className="cab-note">
                <Icon name="lock" size={16} /> Bajarilgan ish hisobi hali ochilmagan.
              </p>
            ) : rows.length === 0 ? (
              <Empty>Bu davrda bu ish turi bo'yicha yozuv yo'q.</Empty>
            ) : (
              <>
                <ul className="cab-rows" role="tabpanel">
                  {rows.slice(0, SHOW).map((r) => (
                    <li key={r.id}>
                      <span className="cab-rows__name">{r.name}</span>
                      <span className="cab-rows__sub">{r.sub}</span>
                      <span className="cab-rows__value">{r.value}</span>
                    </li>
                  ))}
                </ul>
                {rows.length > SHOW && <MoreButton count={rows.length} onClick={() => onOpen(tab)} />}
              </>
            )}
          </>
        )}
      </BlockState>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Sifat                                                               */
/* ------------------------------------------------------------------ */

export function QualityBlock({ d }: { d: Dashboard }) {
  const k = d.kpis.data;
  const tiles: { label: string; value: string; hint: string; tone?: 'good' | 'bad' }[] = k
    ? [
        { label: 'O\'rtacha muddat', value: k.averageDays === null ? '—' : formatDays(k.averageDays), hint: 'qabul qilingandan topshirilgunicha' },
        {
          label: 'Muddatida topshirildi',
          value: k.onTimeShare === null ? '—' : formatShare(k.onTimeShare),
          hint: k.withDeadline > 0 ? `${k.withDeadline} ta muddatli buyurtmadan` : 'muddatli buyurtma yo\'q',
          ...(k.onTimeShare !== null ? { tone: k.onTimeShare >= 0.9 ? ('good' as const) : k.onTimeShare < 0.7 ? ('bad' as const) : undefined } : {}),
        },
        {
          label: 'Qayta yuvish',
          value: k.rewashShare === null ? '—' : formatShare(k.rewashShare),
          hint: k.items > 0 ? `${k.items} ta xizmatdan` : 'xizmat yo\'q',
          ...(k.rewashShare !== null && k.rewashShare > 0.05 ? { tone: 'bad' as const } : {}),
        },
        { label: 'Qarzga qoldi', value: k.debtShare === null ? '—' : formatShare(k.debtShare), hint: k.debt > 0 ? som(k.debt) : 'qarz yo\'q' },
        { label: 'Chegirma', value: k.discountShare === null ? '—' : formatShare(k.discountShare), hint: k.discount > 0 ? som(k.discount) : 'chegirma yo\'q' },
        { label: 'O\'rtacha chek', value: k.delivered > 0 ? compact(k.averageCheck) : '—', hint: k.delivered > 0 ? `${k.delivered} ta topshirilgan` : 'topshirilmagan' },
      ]
    : [];
  return (
    <Card title="Sifat ko'rsatkichlari" description={`${periodLabel(d.period, d.now)} · topshirilgan buyurtmalar bo'yicha`} className="cab-block">
      <BlockState loading={d.kpis.loading} error={d.kpis.error} rows={3}>
        {() => (
          <ul className="cab-quality">
            {tiles.map((t) => (
              <li key={t.label} className={t.tone ? `is-${t.tone}` : undefined}>
                <span className="cab-quality__label">{t.label}</span>
                <span className="cab-quality__value">{t.value}</span>
                <span className="cab-quality__hint">{t.hint}</span>
              </li>
            ))}
          </ul>
        )}
      </BlockState>
    </Card>
  );
}
