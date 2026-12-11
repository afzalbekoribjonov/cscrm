import type { ReactNode } from 'react';

import { Icon, type IconName } from '@/components/Icon';
import { Skeleton } from '@/components/ui';
import { cx } from '@/components/ui/logic';
import type { Dashboard } from '@/lib/cabinet/data/useDashboard';
import { compact, count, num, som } from '@/lib/cabinet/format';

import { compareLabel, Delta, Money } from './parts';
import type { ListId } from './lists';

/**
 * "Sof tushum" — sahifaning bosh raqami.
 *
 * SOF TUSHUM = tushum − chiqim − ishbayi (egasi so'ragan ta'rif).
 * Qat'iy oyliklar bu yerda ayirilmaydi — ular oy oxirida beriladi va
 * kunlik raqamni sun'iy kamaytirardi; ular izohda "Sof foyda" bilan
 * alohida ko'rsatiladi (ilovadagi bilan bir xil hisob).
 */
export function NetHero({ d, onOpen }: { d: Dashboard; onOpen: (id: ListId) => void }) {
  const f = d.finance.data;
  const label = compareLabel(d.period, d.now);

  if (d.finance.error) {
    return (
      <section className="cab-hero is-error" aria-label="Sof tushum">
        <p className="cab-hero__label">Sof tushum</p>
        <p className="cab-hero__error" role="alert">
          <Icon name="error" size={18} /> {d.finance.error}
        </p>
      </section>
    );
  }

  if (!f) {
    return (
      <section className="cab-hero" aria-label="Sof tushum" aria-busy="true">
        <p className="cab-hero__label">Sof tushum</p>
        <Skeleton width="62%" height={48} />
        <Skeleton width="100%" height={12} />
        <Skeleton width="80%" height={16} />
        <Skeleton width="70%" height={16} />
      </section>
    );
  }

  const income = f.income.total;
  const deductions = f.expenses + Math.max(0, f.piece);
  const negative = f.net < 0;
  // Tarkib chizig'i: tushum qayerga ketdi — sof qoldiq, chiqim, ishbayi.
  // Bo'laklar yig'indisi doim to'liq chiziq: net ≥ 0 bo'lsa net + chiqim +
  // ishbayi = tushum; manfiy bo'lsa chiziq faqat chiqim va ishbayidan.
  const base = Math.max(income, deductions) || 1;
  const parts = [
    { key: 'net', label: 'Sof tushum', value: Math.max(0, f.net), cls: 'is-net' },
    { key: 'exp', label: 'Chiqim', value: f.expenses, cls: 'is-exp' },
    { key: 'piece', label: 'Ishbayi', value: Math.max(0, f.piece), cls: 'is-piece' },
  ].filter((p) => p.value > 0);

  return (
    <section className={cx('cab-hero', negative && 'is-negative')} aria-labelledby="cab-hero-title">
      <div className="cab-hero__top">
        <h2 id="cab-hero-title" className="cab-hero__label">
          Sof tushum
          <span className="cab-hero__hint">tushum − chiqim − ishbayi</span>
        </h2>
        <Delta current={f.net} previous={f.previous.net} good="up" label={label} ready={d.finance.compareReady} />
      </div>

      <div className="cab-hero__value">
        <Money value={f.net} size="xl" />
      </div>

      <div
        className="cab-hero__bar"
        role="img"
        aria-label={parts.map((p) => `${p.label} ${som(p.value)}`).join(', ') || 'Bu davrda pul harakati yo\'q'}
      >
        {parts.length === 0 ? (
          <span className="is-empty" />
        ) : (
          parts.map((p) => <span key={p.key} className={p.cls} style={{ flexGrow: p.value / base }} />)
        )}
      </div>

      <div className="cab-formula">
        <button type="button" className="cab-formula__row" onClick={() => onOpen('tushum')}>
          <span className="cab-formula__name"><i className="is-income" />Tushum</span>
          <span className="cab-formula__value">{som(income)}</span>
        </button>
        <button type="button" className="cab-formula__row" onClick={() => onOpen('chiqim')}>
          <span className="cab-formula__name"><i className="is-exp" />Chiqim</span>
          <span className="cab-formula__value">{som(-f.expenses)}</span>
        </button>
        <button type="button" className="cab-formula__row" onClick={() => onOpen('ishbayi')}>
          <span className="cab-formula__name"><i className="is-piece" />Ishbayi</span>
          <span className="cab-formula__value">{f.payrollUnavailable ? '—' : som(-f.piece)}</span>
        </button>
        <div className="cab-formula__row is-total">
          <span className="cab-formula__name">Sof tushum</span>
          <span className="cab-formula__value">{som(f.net)}</span>
        </div>
      </div>

      {negative && (
        <p className="cab-hero__note is-warn">
          <Icon name="alert" size={16} /> Bu davrda chiqim va ishbayi tushumdan {som(-f.net)} ko'p.
        </p>
      )}
      {f.payrollUnavailable ? (
        <p className="cab-hero__note">
          <Icon name="lock" size={16} /> Ishbayi hisoblanmadi: maosh ma'lumoti hali ochilmagan (ilovaning yangi baza qoidalari joylangach ko'rinadi).
        </p>
      ) : !f.payrollConfigured ? (
        <p className="cab-hero__note">
          <Icon name="info" size={16} /> Xodimlarga maosh turi belgilanmagan — ishbayi 0 deb olindi.
        </p>
      ) : f.fixed > 0 ? (
        <p className="cab-hero__note">
          <Icon name="info" size={16} />
          <span>
            Qat'iy oyliklarning shu kunlarga ulushi {som(f.fixed)} ayirilsa — <b>sof foyda {som(f.profit)}</b>.
          </span>
        </p>
      ) : null}
    </section>
  );
}

/** Ko'rsatkich kartasi — bosilsa tafsilot ro'yxati ochiladi. */
export function KpiCard({
  label,
  icon,
  value,
  delta,
  foot,
  loading,
  error,
  onClick,
  tone,
}: {
  label: string;
  icon: IconName;
  value: ReactNode;
  delta?: ReactNode;
  foot?: ReactNode;
  loading: boolean;
  error?: string | null;
  onClick?: () => void;
  tone?: 'income' | 'exp' | 'piece' | 'sales' | 'done' | 'debt';
}) {
  const body = (
    <>
      <span className="cab-kpi__head">
        <span className={cx('cab-kpi__icon', tone && `is-${tone}`)} aria-hidden="true">
          <Icon name={icon} size={18} />
        </span>
        <span className="cab-kpi__label">{label}</span>
        {onClick && (
          <span className="cab-kpi__go" aria-hidden="true">
            <Icon name="chevron-right" size={16} />
          </span>
        )}
      </span>
      {error ? (
        <span className="cab-kpi__error">{error}</span>
      ) : loading ? (
        <>
          <Skeleton width="70%" height={28} />
          <Skeleton width="50%" height={14} />
        </>
      ) : (
        <>
          <span className="cab-kpi__value">{value}</span>
          {delta}
          {foot && <span className="cab-kpi__foot">{foot}</span>}
        </>
      )}
    </>
  );
  return onClick ? (
    <button type="button" className="cab-kpi" onClick={onClick} aria-label={`${label} — tafsilot`}>
      {body}
    </button>
  ) : (
    <div className="cab-kpi">{body}</div>
  );
}

/** Oltita asosiy ko'rsatkich. */
export function KpiGrid({ d, onOpen }: { d: Dashboard; onOpen: (id: ListId) => void }) {
  const f = d.finance.data;
  const label = compareLabel(d.period, d.now);
  const k = d.kpis.data;
  const prevK = d.kpis.previous;
  const s = d.sales.data;
  const debts = d.debts.data;
  const topCategory = d.expenses.data?.byCategory[0];
  // "Ishbayi" kartasidagi raqam kimlarga yozilgani — aynan shu qatorlardan.
  const paidStaff = d.piece.data ? d.piece.data.filter((r) => r.counted && r.total > 0).length : 0;

  return (
    <div className="cab-kpis">
      <KpiCard
        label="Tushum"
        icon="money"
        tone="income"
        loading={!f}
        error={d.finance.error}
        onClick={() => onOpen('tushum')}
        value={f && <Money value={f.income.total} size="lg" />}
        delta={f && <Delta current={f.income.total} previous={f.previous.income.total} good="up" label={label} ready={d.finance.compareReady} />}
        foot={
          f &&
          (f.income.total === 0 ? (
            'Bu davrda tushum yo\'q'
          ) : (
            <>
              Naqd {compact(f.income.cash)} · Karta {compact(f.income.card)}
              {f.income.other > 0 && <> · Boshqa {compact(f.income.other)}</>}
            </>
          ))
        }
      />
      <KpiCard
        label="Chiqim"
        icon="minus"
        tone="exp"
        loading={!f || d.expenses.loading}
        error={d.finance.error ?? d.expenses.error}
        onClick={() => onOpen('chiqim')}
        value={f && <Money value={f.expenses} size="lg" />}
        delta={f && <Delta current={f.expenses} previous={f.previous.expenses} good="down" label={label} ready={d.finance.compareReady} />}
        foot={
          d.expenses.data &&
          (d.expenses.data.list.length === 0
            ? 'Chiqim yozilmagan'
            : `${count(d.expenses.data.list.length)}${topCategory ? ` · eng kattasi: ${topCategory.name}` : ''}`)
        }
      />
      <KpiCard
        label="Ishbayi"
        icon="people"
        tone="piece"
        loading={!f}
        error={d.finance.error}
        onClick={() => onOpen('ishbayi')}
        value={f && (f.payrollUnavailable ? <span className="cab-kpi__na">Ochilmagan</span> : <Money value={f.piece} size="lg" />)}
        delta={
          f && !f.payrollUnavailable && (
            <Delta current={f.piece} previous={f.previous.piece} good="none" label={label} ready={d.finance.compareReady} />
          )
        }
        foot={f && !f.payrollUnavailable && d.piece.data && (paidStaff > 0 ? `${paidStaff} xodimga yozilgan` : 'Ishbayi yozilmagan')}
      />
      <KpiCard
        label="Jami hisoblangan"
        icon="orders"
        tone="sales"
        loading={d.sales.loading}
        error={d.sales.error}
        onClick={() => onOpen('olib-kelindi')}
        value={s && <Money value={s.total} size="lg" />}
        foot={
          s &&
          (s.created.length === 0 && s.brought.length === 0
            ? 'Bu davrda buyurtma yo\'q'
            : `Olindi ${num(s.created.length)} · olib kelindi ${num(s.brought.length)} · ${num(s.items)} xizmat`)
        }
      />
      <KpiCard
        label="Topshirildi"
        icon="check"
        tone="done"
        loading={d.kpis.loading}
        error={d.kpis.error}
        onClick={() => onOpen('topshirildi')}
        value={k && <span className="cab-kpi__count">{count(k.delivered)}</span>}
        delta={k && prevK && <Delta current={k.delivered} previous={prevK.delivered} good="up" label={label} />}
        foot={k && (k.delivered > 0 ? `${som(k.revenue)} · o'rtacha chek ${compact(k.averageCheck)}` : 'Bu davrda topshirilmagan')}
      />
      <KpiCard
        label="Qarzdorlik (hozir)"
        icon="clock"
        tone="debt"
        loading={d.debts.loading}
        error={d.debts.error}
        onClick={() => onOpen('qarz')}
        value={debts && <Money value={debts.total} size="lg" />}
        foot={debts && (debts.orders.length > 0 ? `${count(debts.orders.length)} buyurtmada` : 'Qarzdor mijoz yo\'q')}
      />
    </div>
  );
}
