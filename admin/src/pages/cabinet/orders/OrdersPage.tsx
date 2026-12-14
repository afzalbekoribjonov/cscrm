import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { Icon } from '@/components/Icon';
import {
  Alert,
  AnchorButton,
  Avatar,
  Badge,
  Button,
  Card,
  ChipGroup,
  type Column,
  DataTable,
  EmptyState,
  type MenuItem,
  SearchInput,
  type SortState,
  useTable,
  useToast,
} from '@/components/ui';
import { cx } from '@/components/ui/logic';
import {
  ACTIVE_LIMIT,
  CUSTOMER_ORDERS_LIMIT,
  useActiveOrders,
  useDebtors,
  useOrder,
  useOrdersByPhone,
  useOrdersIn,
} from '@/lib/cabinet/data/queries';
import { useCabinetData } from '@/lib/cabinet/data/store';
import { downloadBytes } from '@/lib/cabinet/download';
import { compact, num, som } from '@/lib/cabinet/format';
import type { Order } from '@/lib/cabinet/model';
import {
  type ActiveFilter,
  activeStats,
  customerSummary,
  dateText,
  deadlineText,
  debtDays,
  debtStats,
  dueOf,
  finalPrice,
  isDelivered,
  isOverdue,
  itemsSummary,
  listTotals,
  matchesActiveFilter,
  matchesOrderQuery,
  matchesPeriodFilter,
  ORDER_VIEWS,
  type OrderView,
  orderStage,
  ordersDoc,
  ordersFileName,
  parseOrderQuery,
  type PeriodFilter,
  periodText,
  progressText,
  sortActive,
  STAGE_META,
  STALE_DEBT_DAYS,
  whenText,
} from '@/lib/cabinet/orders';
import { DAY, dayLabel, dayStartOf, periodLabel } from '@/lib/cabinet/time';
import { formatPhone } from '@/lib/format';
import { useOwnerAuth } from '@/lib/owner-auth';
import { useDebounced } from '@/lib/useDebounced';

import { KpiCard } from '../home/Hero';
import { Money } from '../home/parts';
import { PeriodBar } from '../home/PeriodBar';
import { usePeriodParams } from '../staff/parts';
import { CARD_PARAM, FROM_LIST } from './links';
import { OrderSheet } from './OrderSheet';

const PAGE = 20;
/** Telefon yoki raqam yozilayotganda bazaga har harfda emas — to'xtagach. */
const SEARCH_DELAY_MS = 350;

type Mode = OrderView | 'mijoz';
type DebtFilter = 'all' | 'eski';
type CustomerFilter = 'all' | 'ishda' | 'topshirildi' | 'qarz';

const VIEW_META: Record<OrderView, { label: string; icon: 'orders' | 'calendar' | 'wallet'; hint: string }> = {
  ishda: { label: 'Ishda', icon: 'orders', hint: 'ishdagi buyurtmalar' },
  davr: { label: 'Davr bo\'yicha', icon: 'calendar', hint: 'tanlangan davr buyurtmalari' },
  qarz: { label: 'Qarzdorlar', icon: 'wallet', hint: 'qarzdorlar ro\'yxati' },
};

const ACTIVE_FILTERS: { id: ActiveFilter; label: string }[] = [
  { id: 'all', label: 'Hammasi' },
  { id: 'olib', label: 'Olib kelish' },
  { id: 'sex', label: 'Sexda' },
  { id: 'tayyor', label: 'Tayyor' },
  { id: 'kech', label: 'Muddati o\'tgan' },
];
const PERIOD_FILTERS: { id: PeriodFilter; label: string }[] = [
  { id: 'all', label: 'Hammasi' },
  { id: 'ishda', label: 'Ishda' },
  { id: 'topshirildi', label: 'Topshirilgan' },
  { id: 'qarz', label: 'Qarzli' },
  { id: 'chegirma', label: 'Chegirmali' },
];
const DEBT_FILTERS: { id: DebtFilter; label: string }[] = [
  { id: 'all', label: 'Hammasi' },
  { id: 'eski', label: `${STALE_DEBT_DAYS} kundan oshgan` },
];
const CUSTOMER_FILTERS: { id: CustomerFilter; label: string }[] = [
  { id: 'all', label: 'Hammasi' },
  { id: 'ishda', label: 'Ishda' },
  { id: 'topshirildi', label: 'Topshirilgan' },
  { id: 'qarz', label: 'Qarzli' },
];

const DEFAULT_SORT: Record<Mode, SortState | undefined> = {
  // Ishdagilar — o'z tartibi: kechikkan, keyin muddati yaqin.
  ishda: undefined,
  davr: { key: 'date', dir: 'desc' },
  qarz: { key: 'debt', dir: 'desc' },
  mijoz: { key: 'date', dir: 'desc' },
};

function filterOf<T extends string>(raw: string | null, list: { id: T }[]): T {
  return (list.find((f) => f.id === raw)?.id ?? 'all') as T;
}

function matchesMode(o: Order, mode: Mode, filter: string, now: number): boolean {
  switch (mode) {
    case 'ishda':
      return matchesActiveFilter(o, filter as ActiveFilter, now);
    case 'davr':
      return matchesPeriodFilter(o, filter as PeriodFilter);
    case 'qarz':
      return filter !== 'eski' || (debtDays(o, now) ?? 0) >= STALE_DEBT_DAYS;
    case 'mijoz':
      if (filter === 'ishda') return !isDelivered(o);
      if (filter === 'topshirildi') return isDelivered(o);
      if (filter === 'qarz') return isDelivered(o) && o.debtAmount > 0;
      return true;
  }
}

const phoneHref = (phone: string) => `tel:+${phone.replace(/\D/g, '')}`;

/**
 * Buyurtmalar — kabinetdagi to'liq ro'yxat.
 *
 * Bazadan faqat kerakli qism o'qiladi (Firebase limitlari):
 *  * «Ishda» va «Qarzdorlar» — bosh sahifadagi AYNAN o'sha so'rovlar
 *    (bir xil kalit — qayta o'qilmaydi);
 *  * «Davr bo'yicha» — tanlangan davr (62 kungacha);
 *  * qidiruv: № — bitta yozuv, to'liq telefon — shu mijozning
 *    buyurtmalari (indeks bilan); ism va manzil — yuklangan ro'yxat ichida;
 *  * buyurtma tarixi — faqat karta ochilganda.
 */
export function OrdersPage() {
  const { profile } = useOwnerAuth();
  const { store } = useCabinetData();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { now, period, setPeriod, params, setParams } = usePeriodParams();
  const business = profile?.name ?? 'Biznes';

  /* ---------------------------- URL holati ---------------------------- */

  const rawView = params.get('korinish');
  const view: OrderView = ORDER_VIEWS.includes(rawView as OrderView) ? (rawView as OrderView) : 'ishda';
  const dateField = params.get('sana') === 'topshirish' ? 'deliveredAt' : 'createdAt';
  const query = params.get('q') ?? '';
  const debounced = useDebounced(query, SEARCH_DELAY_MS);
  // Bazaga boradigan qidiruv — kechiktirilgan; tozalansa — darhol.
  const dbQuery = useMemo(() => parseOrderQuery(query.trim() ? debounced : ''), [query, debounced]);
  // Ro'yxat ichidagi qidiruv — darhol (bazaga bormaydi).
  const listQuery = useMemo(() => parseOrderQuery(query), [query]);
  const mode: Mode = dbQuery.kind === 'phone' ? 'mijoz' : view;
  const rawFilter = params.get('holat');
  const filter: string =
    mode === 'ishda'
      ? filterOf(rawFilter, ACTIVE_FILTERS)
      : mode === 'davr'
        ? filterOf(rawFilter, PERIOD_FILTERS)
        : mode === 'qarz'
          ? filterOf(rawFilter, DEBT_FILTERS)
          : filterOf(rawFilter, CUSTOMER_FILTERS);

  const update = useCallback(
    (changes: Record<string, string | null>, push = false) => {
      const next = new URLSearchParams(params);
      for (const [k, v] of Object.entries(changes)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      setParams(next, { replace: !push });
    },
    [params, setParams],
  );

  /* ------------------------------ Ma'lumot ----------------------------- */

  const inView = mode !== 'mijoz';
  const active = useActiveOrders(inView && view === 'ishda');
  const inPeriod = useOrdersIn(dateField, inView && view === 'davr' ? period : null);
  const debtors = useDebtors(inView && view === 'qarz');
  const byId = useOrder(dbQuery.kind === 'id' ? dbQuery.id : null);
  const byPhone = useOrdersByPhone(dbQuery.kind === 'phone' ? dbQuery.phone : null);

  const source = mode === 'mijoz' ? byPhone : view === 'ishda' ? active : view === 'davr' ? inPeriod : debtors;
  const base = useMemo<Order[] | null>(() => {
    const data = source.data;
    if (!data) return null;
    if (mode === 'ishda') return sortActive(data.filter((o) => !isDelivered(o)), now);
    if (mode === 'qarz') return data.filter((o) => o.debtAmount > 0);
    return data;
  }, [source.data, mode, now]);

  // Qidiruvdan keyingi ro'yxat (filtr chiplaridagi sonlar shundan).
  const searched = useMemo(() => {
    if (!base) return null;
    return mode === 'mijoz' ? base : base.filter((o) => matchesOrderQuery(o, listQuery));
  }, [base, mode, listQuery]);

  // № bo'yicha bazadan topilgan buyurtma — ko'rinish va filtrdan qat'i nazar birinchi.
  const exact = dbQuery.kind === 'id' && listQuery.kind === 'id' && byId.data ? byId.data : null;

  const visible = useMemo(() => {
    if (!searched) return null;
    const list = searched.filter((o) => matchesMode(o, mode, filter, now));
    if (!exact) return list;
    return [exact, ...list.filter((o) => o.id !== exact.id)];
  }, [searched, mode, filter, now, exact]);

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    if (!searched) return c;
    const options = mode === 'ishda' ? ACTIVE_FILTERS : mode === 'davr' ? PERIOD_FILTERS : mode === 'qarz' ? DEBT_FILTERS : CUSTOMER_FILTERS;
    for (const f of options) c.set(f.id, searched.filter((o) => matchesMode(o, mode, f.id, now)).length);
    return c;
  }, [searched, mode, now]);

  /* ------------------------------- Karta ------------------------------ */

  const rawCard = params.get(CARD_PARAM);
  const cardId = rawCard && /^\d{1,9}$/.test(rawCard) ? Number(rawCard) : null;
  const known = useMemo(() => {
    if (cardId === null) return null;
    for (const list of [base, active.data, inPeriod.data, debtors.data, byPhone.data]) {
      const hit = list?.find((o) => o.id === cardId);
      if (hit) return hit;
    }
    return byId.data?.id === cardId ? byId.data : null;
  }, [cardId, base, active.data, inPeriod.data, debtors.data, byPhone.data, byId.data]);
  // Ro'yxatda yo'q (havola orqali kelgan yoki ro'yxatdan chiqib ketgan) — bitta yozuv o'qiladi.
  const fetched = useOrder(cardId !== null && !known ? cardId : null);
  // Buyurtma ro'yxatdan chiqqan zahoti (masalan, topshirildi) karta "yuklanmoqda"ga sakramasin.
  const lastShown = useRef<Order | null>(null);
  const cardOrder = known ?? fetched.data ?? (lastShown.current?.id === cardId ? lastShown.current : null);
  useEffect(() => {
    if (cardOrder) lastShown.current = cardOrder;
  }, [cardOrder]);

  const cardHref = useCallback(
    (id: number) => {
      const next = new URLSearchParams(params);
      next.set(CARD_PARAM, String(id));
      return `${location.pathname}?${next.toString()}`;
    },
    [params, location.pathname],
  );
  const openCard = useCallback((id: number) => navigate(cardHref(id), { state: FROM_LIST }), [navigate, cardHref]);
  const closeCard = useCallback(() => {
    const state = location.state as { fromOrdersList?: boolean } | null;
    // Ro'yxatdan ochilgan bo'lsa — tarixdan qaytamiz (telefonda "orqaga" ham shunday).
    if (state?.fromOrdersList) navigate(-1);
    else update({ [CARD_PARAM]: null });
  }, [location.state, navigate, update]);

  /* ---------------------------- Ko'rsatkichlar ------------------------ */

  const today = dayStartOf(now);
  const aStats = useMemo(() => (mode === 'ishda' && base ? activeStats(base, now, today + DAY - 1) : null), [mode, base, now, today]);
  const pTotals = useMemo(() => (mode === 'davr' && base ? listTotals(base) : null), [mode, base]);
  const dStats = useMemo(() => (mode === 'qarz' && base ? debtStats(base, now) : null), [mode, base, now]);
  const customer = useMemo(() => (mode === 'mijoz' && base ? customerSummary(base) : null), [mode, base]);

  /* ------------------------------- Jadval ----------------------------- */

  const [sorts, setSorts] = useState<Partial<Record<Mode, SortState>>>({});
  const sort = sorts[mode] ?? DEFAULT_SORT[mode];
  const onSortChange = useCallback((s: SortState) => setSorts((x) => ({ ...x, [mode]: s })), [mode]);

  const columns = useMemo(() => buildColumns({ mode, dateField, now, cardHref }), [mode, dateField, now, cardHref]);
  const table = useTable({ rows: visible, columns, pageSize: PAGE, sort, onSortChange });
  const setPage = table.setPage;
  // Ko'rinish, filtr yoki qidiruv o'zgarsa — birinchi sahifa.
  useEffect(() => setPage(1), [mode, filter, query, dateField, period.from, period.to]); // eslint-disable-line react-hooks/exhaustive-deps

  const menu = useCallback(
    (o: Order): MenuItem[] => [
      { id: 'open', label: 'Kartani ochish', icon: 'arrow-right', onSelect: () => openCard(o.id) },
      ...(o.customerPhone
        ? [
            { id: 'call', label: 'Qo\'ng\'iroq qilish', icon: 'phone' as const, onSelect: () => window.location.assign(phoneHref(o.customerPhone)) },
            ...(mode === 'mijoz'
              ? []
              : [{ id: 'customer', label: 'Mijozning barcha buyurtmalari', icon: 'search' as const, onSelect: () => update({ q: formatPhone(o.customerPhone), holat: null }, true) }]),
          ]
        : []),
    ],
    [openCard, mode, update],
  );

  /* -------------------------------- Excel ----------------------------- */

  const [exporting, setExporting] = useState(false);
  const exportExcel = useCallback(async () => {
    if (exporting || !visible || visible.length === 0) return;
    setExporting(true);
    try {
      const [{ buildXlsx, XLSX_MIME }, { reportWorkbook }] = await Promise.all([import('@/lib/cabinet/xlsx'), import('@/lib/cabinet/report-xlsx')]);
      const meta = exportMeta({ mode, dateField, period, now, customerName: customer?.name, phone: dbQuery.kind === 'phone' ? dbQuery.phone : '' });
      const notes: string[] = [];
      const filterLabel = filterLabelOf(mode, filter);
      if (filterLabel) notes.push(`Filtr: ${filterLabel}.`);
      if (query.trim() && mode !== 'mijoz') notes.push(`Qidiruv: «${query.trim()}».`);
      const doc = ordersDoc({ business, title: meta.title, scope: meta.scope, orders: visible, now, notes });
      const bytes = await buildXlsx(reportWorkbook(doc));
      const name = ordersFileName(business, meta.slug, meta.period, now);
      downloadBytes(bytes, name, XLSX_MIME);
      toast.success('Excel fayl tayyor', name);
    } catch (e) {
      toast.error('Excel faylni tayyorlab bo\'lmadi', e instanceof Error ? e.message : 'Qaytadan urinib ko\'ring.');
    } finally {
      setExporting(false);
    }
  }, [exporting, visible, mode, dateField, period, now, customer?.name, dbQuery, filter, query, business, toast]);

  /* ------------------------------- Ko'rinish -------------------------- */

  const label = periodLabel(period, now);
  const loading = source.loading && !source.data;
  const searching = query.trim() !== '' && query !== debounced;
  const clearSearch = () => update({ q: null, holat: null });
  const filters = mode === 'ishda' ? ACTIVE_FILTERS : mode === 'davr' ? PERIOD_FILTERS : mode === 'qarz' ? DEBT_FILTERS : CUSTOMER_FILTERS;

  return (
    <div className="cab-home cab-orders-page">
      <header className="cab-home__head cab-kassa-head">
        <div>
          <p className="cab-home__eyebrow">{business}</p>
          <h1 className="cab-home__title">Buyurtmalar</h1>
          <p className="cab-home__sub">Ishdagi, topshirilgan va qarzdor buyurtmalar · ilova bilan bir xil</p>
        </div>
        <Button
          variant="outline"
          icon="download"
          loading={exporting}
          disabled={!visible || visible.length === 0}
          onClick={() => void exportExcel()}
        >
          Excel
        </Button>
      </header>

      <section className="cab-ord-search" aria-label="Buyurtma qidirish">
        <SearchInput
          value={query}
          onChange={(v) => update({ q: v || null })}
          placeholder="№, telefon yoki mijoz ismi"
          aria-label="Buyurtma qidirish: raqam, telefon yoki ism"
          aria-describedby="cab-ord-hint"
          shortcut
          inputMode="search"
          autoComplete="off"
        />
        <p id="cab-ord-hint" className="cab-ord-hint" aria-live="polite">
          <SearchHint
            query={query}
            searching={searching}
            dbQuery={dbQuery}
            byIdLoading={byId.loading}
            byIdFound={dbQuery.kind === 'id' ? (byId.data ?? null) : null}
            viewHint={VIEW_META[view].hint}
          />
        </p>
      </section>

      {mode === 'mijoz' ? (
        <CustomerPanel
          loading={byPhone.loading && !byPhone.data}
          error={byPhone.error}
          summary={customer}
          phone={dbQuery.kind === 'phone' ? dbQuery.phone : ''}
          limitReached={(byPhone.data?.length ?? 0) >= CUSTOMER_ORDERS_LIMIT}
          now={now}
          onClear={clearSearch}
        />
      ) : (
        <>
          <div className="cab-ord-views" role="group" aria-label="Ko'rinish">
            {ORDER_VIEWS.map((v) => (
              <button
                key={v}
                type="button"
                className={cx('cab-ord-views__btn', view === v && 'is-active')}
                aria-pressed={view === v}
                onClick={() => update({ korinish: v === 'ishda' ? null : v, holat: null }, true)}
              >
                <Icon name={VIEW_META[v].icon} size={16} />
                {VIEW_META[v].label}
              </button>
            ))}
          </div>

          {view === 'davr' && (
            <div className="cab-sticky cab-ord-period">
              <PeriodBar period={period} now={now} onChange={setPeriod} />
              <div className="cab-seg is-small cab-ord-datefield" role="group" aria-label="Qaysi sana bo'yicha">
                {(
                  [
                    ['createdAt', 'Qabul sanasi'],
                    ['deliveredAt', 'Topshirilgan sana'],
                  ] as const
                ).map(([f, text]) => (
                  <button
                    key={f}
                    type="button"
                    className={cx('cab-seg__btn', dateField === f && 'is-active')}
                    aria-pressed={dateField === f}
                    onClick={() => update({ sana: f === 'deliveredAt' ? 'topshirish' : null, holat: null })}
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>
          )}

          {source.error && (
            <Alert
              tone="danger"
              title="Buyurtmalarni o'qib bo'lmadi"
              action={
                <Button variant="outline" size="sm" icon="refresh" onClick={() => store.retryFailed()}>
                  Qayta urinish
                </Button>
              }
            >
              {source.error}
            </Alert>
          )}
          {source.unavailable && (
            <Alert tone="warning" title="Buyurtmalarni o'qishga ruxsat yo'q">
              Baza qoidalari bu ro'yxatni hali ochmagan. Qoidalar joylangach sahifani yangilang.
            </Alert>
          )}

          <section className="cab-kpis cab-staff-kpis" aria-label="Ko'rsatkichlar">
            {view === 'ishda' && (
              <>
                <KpiCard
                  label="Ishda"
                  icon="orders"
                  tone="sales"
                  loading={loading}
                  error={source.error}
                  value={<span className="cab-kpi__count">{num(aStats?.total ?? 0)}</span>}
                  foot={
                    aStats && aStats.total > 0
                      ? `Olib kelish ${num(aStats.byStage.olib)} · Sexda ${num(aStats.byStage.sex)} · Tayyor ${num(aStats.byStage.tayyor)}`
                      : 'Hozir ishdagi buyurtma yo\'q'
                  }
                />
                <KpiCard
                  label="Muddati o'tgan"
                  icon="clock"
                  tone="debt"
                  loading={loading}
                  error={source.error}
                  onClick={aStats && aStats.overdue > 0 ? () => update({ holat: 'kech' }) : undefined}
                  value={<span className={cx('cab-kpi__count', (aStats?.overdue ?? 0) > 0 && 'cab-neg')}>{num(aStats?.overdue ?? 0)}</span>}
                  foot={aStats && aStats.dueToday > 0 ? `Bugun muddati tugaydi: ${num(aStats.dueToday)} ta` : 'Bugun muddati tugaydigan yo\'q'}
                />
                <KpiCard
                  label="Tayyor, topshirilmagan"
                  icon="check"
                  tone="done"
                  loading={loading}
                  error={source.error}
                  onClick={aStats && aStats.byStage.tayyor > 0 ? () => update({ holat: 'tayyor' }) : undefined}
                  value={<span className="cab-kpi__count">{num(aStats?.byStage.tayyor ?? 0)}</span>}
                  foot="Mijozga topshirish kutilmoqda"
                />
                <KpiCard
                  label="Topshirishda olinadi"
                  icon="money"
                  tone="income"
                  loading={loading}
                  error={source.error}
                  value={<Money value={aStats ? aStats.amount - aStats.prepaid : 0} size="lg" />}
                  foot={aStats && aStats.prepaid > 0 ? `Oldindan olingan: ${compact(aStats.prepaid)}` : 'Ishdagi buyurtmalar bo\'yicha'}
                />
              </>
            )}
            {view === 'davr' && (
              <>
                <KpiCard
                  label={`${label}: ${dateField === 'createdAt' ? 'qabul qilindi' : 'topshirildi'}`}
                  icon="orders"
                  tone="sales"
                  loading={loading}
                  error={source.error}
                  value={<span className="cab-kpi__count">{num(pTotals?.count ?? 0)}</span>}
                  foot={
                    dateField === 'createdAt'
                      ? `Shundan topshirilgan: ${num(pTotals?.delivered ?? 0)}`
                      : 'Topshirilgan sanasi bo\'yicha'
                  }
                />
                <KpiCard
                  label="Summasi"
                  icon="chart"
                  tone="piece"
                  loading={loading}
                  error={source.error}
                  value={<Money value={pTotals?.amount ?? 0} size="lg" />}
                  foot={pTotals && pTotals.discount > 0 ? `Chegirmalar: ${compact(pTotals.discount)}` : 'Chegirmadan keyingi narx'}
                />
                <KpiCard
                  label="To'langan"
                  icon="wallet"
                  tone="income"
                  loading={loading}
                  error={source.error}
                  value={<Money value={pTotals?.paid ?? 0} size="lg" />}
                  foot="Oldindan va topshirishda olingan"
                />
                <KpiCard
                  label="Qoldiq va qarz"
                  icon="alert"
                  tone="debt"
                  loading={loading}
                  error={source.error}
                  onClick={base?.some((o) => isDelivered(o) && o.debtAmount > 0) ? () => update({ holat: 'qarz' }) : undefined}
                  value={<Money value={pTotals?.due ?? 0} size="lg" />}
                  foot={dueSplit(base)}
                />
              </>
            )}
            {view === 'qarz' && (
              <>
                <KpiCard
                  label="Jami qarz"
                  icon="wallet"
                  tone="debt"
                  loading={loading}
                  error={source.error}
                  value={<Money value={dStats?.total ?? 0} size="lg" />}
                  foot={dStats && dStats.orders > 0 ? `${num(dStats.orders)} ta buyurtma` : 'Qarzdor mijoz yo\'q'}
                />
                <KpiCard
                  label="Qarzdor mijozlar"
                  icon="people"
                  tone="sales"
                  loading={loading}
                  error={source.error}
                  value={<span className="cab-kpi__count">{num(dStats?.customers ?? 0)}</span>}
                  foot="Telefon raqami bo'yicha"
                />
                <KpiCard
                  label={`${STALE_DEBT_DAYS} kundan oshgan`}
                  icon="clock"
                  tone="exp"
                  loading={loading}
                  error={source.error}
                  onClick={dStats && dStats.stale.count > 0 ? () => update({ holat: 'eski' }) : undefined}
                  value={<Money value={dStats?.stale.amount ?? 0} size="lg" />}
                  foot={dStats && dStats.stale.count > 0 ? `${num(dStats.stale.count)} ta buyurtma` : 'Eski qarz yo\'q'}
                />
                <KpiCard
                  label="Eng eski qarz"
                  icon="calendar"
                  tone="done"
                  loading={loading}
                  error={source.error}
                  value={<span className="cab-kpi__count">{dStats?.oldest ? `${num(dStats.oldest.days)} kun` : '—'}</span>}
                  foot={dStats?.oldest ? dStats.oldest.name || 'Mijoz' : 'Qarzdor mijoz yo\'q'}
                />
              </>
            )}
          </section>

          {view === 'ishda' && (active.data?.length ?? 0) >= ACTIVE_LIMIT && (
            <Alert tone="info" title={`Eng so'nggi ${num(ACTIVE_LIMIT)} ta ishdagi buyurtma ko'rsatilmoqda`}>
              Eskiroq buyurtmani № yoki telefon raqami bilan qidiring.
            </Alert>
          )}
        </>
      )}

      <Card
        title={tableTitle(mode, dateField, label)}
        description={tableDescription(mode, visible?.length ?? null, base?.length ?? null, sorts[mode] === undefined)}
        className="cab-block cab-ord-table"
      >
        {(base?.length ?? 0) > 0 && (
          <div className="cab-list__tools">
            <ChipGroup
              label="Holat bo'yicha"
              value={filter}
              onChange={(f) => update({ holat: f === 'all' ? null : f })}
              options={filters
                .filter((f) => f.id === 'all' || f.id === filter || (counts.get(f.id) ?? 0) > 0)
                .map((f) => ({ id: f.id as string, label: f.label, count: counts.get(f.id) ?? 0 }))}
            />
          </div>
        )}
        <DataTable
          caption="Buyurtmalar"
          columns={columns}
          rows={loading ? null : (table.slice?.rows ?? null)}
          rowKey={(o) => String(o.id)}
          sort={table.sort}
          onSortChange={table.setSort}
          refreshing={searching}
          rowActions={menu}
          rowActionsLabel={(o) => `№ ${o.id} — amallar`}
          pagination={table.slice && (visible?.length ?? 0) > PAGE ? { slice: table.slice, onPageChange: table.setPage } : undefined}
          empty={
            <EmptyList
              mode={mode}
              hasBase={(base?.length ?? 0) > 0}
              query={query}
              filtered={filter !== 'all'}
              onClear={() => update({ q: null, holat: null })}
            />
          }
        />
      </Card>

      <OrderSheet
        order={cardId !== null ? cardOrder : null}
        loading={cardId !== null && !cardOrder && fetched.loading}
        missing={cardId !== null && !cardOrder && !fetched.loading && (fetched.data === null || !!fetched.error || fetched.unavailable)}
        missingText={fetched.error ?? (fetched.unavailable ? 'Bu buyurtmani o\'qishga ruxsat yo\'q.' : null)}
        now={now}
        onClose={closeCard}
        onShowCustomer={mode === 'mijoz' ? undefined : (phone) => update({ q: formatPhone(phone), holat: null, [CARD_PARAM]: null }, true)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Qismlar                                                             */
/* ------------------------------------------------------------------ */

function SearchHint({
  query,
  searching,
  dbQuery,
  byIdLoading,
  byIdFound,
  viewHint,
}: {
  query: string;
  searching: boolean;
  dbQuery: ReturnType<typeof parseOrderQuery>;
  byIdLoading: boolean;
  byIdFound: Order | null;
  viewHint: string;
}) {
  if (!query.trim()) {
    return (
      <>
        <b>№</b> yoki <b>telefon</b> — butun bazadan topiladi; ism, manzil va xizmat — {viewHint} ichidan.
      </>
    );
  }
  if (searching) return <>Qidirilmoqda…</>;
  switch (dbQuery.kind) {
    case 'id':
      if (byIdLoading) return <>№ {dbQuery.id} qidirilmoqda…</>;
      return byIdFound ? (
        <>
          <Icon name="check" size={14} /> № {dbQuery.id} topildi — ro'yxatda birinchi.
        </>
      ) : (
        <>№ {dbQuery.id} raqamli buyurtma bazada yo'q.{dbQuery.marked ? '' : ' Telefonida shu raqamlar bor buyurtmalar ko\'rsatildi.'}</>
      );
    case 'phone':
      return <>Mijoz bo'yicha qidiruv: {formatPhone(dbQuery.phone)} — butun bazadan.</>;
    default:
      return (
        <>
          «{query.trim()}» — {viewHint} ichidan qidirildi. Butun bazadan izlash uchun № yoki to'liq telefon raqamini yozing.
        </>
      );
  }
}

function CustomerPanel({
  loading,
  error,
  summary,
  phone,
  limitReached,
  now,
  onClear,
}: {
  loading: boolean;
  error: string | null;
  summary: ReturnType<typeof customerSummary>;
  phone: string;
  limitReached: boolean;
  now: number;
  onClear: () => void;
}) {
  return (
    <Card className="cab-block cab-customer" title="Mijoz" description={formatPhone(phone)}>
      {error ? (
        <Alert tone="danger" title="Mijoz buyurtmalarini o'qib bo'lmadi">
          {error}
        </Alert>
      ) : loading ? (
        <div className="cab-customer__wait">Buyurtmalar qidirilmoqda…</div>
      ) : !summary ? (
        <EmptyState
          icon="search"
          title="Bu raqam bilan buyurtma topilmadi"
          description="Raqamni tekshiring: ilovada mijoz telefoni qanday kiritilgan bo'lsa, shu bo'yicha qidiriladi."
          action={
            <Button variant="outline" size="sm" onClick={onClear}>
              Qidiruvni tozalash
            </Button>
          }
          compact
        />
      ) : (
        <div className="cab-customer__body">
          <div className="cab-customer__who">
            <Avatar name={summary.name || 'Mijoz'} size={44} />
            <div className="cab-customer__text">
              <b className="cab-customer__name">{summary.name || 'Ismi kiritilmagan'}</b>
              <span className="cab-muted cab-small">
                {summary.orders === 1
                  ? `Buyurtma: ${dayLabel(summary.lastAt, now)}`
                  : `Birinchi buyurtma: ${dayLabel(summary.firstAt, now)} · oxirgisi: ${dayLabel(summary.lastAt, now)}`}
              </span>
            </div>
            <div className="cab-customer__actions">
              <AnchorButton variant="outline" size="sm" icon="phone" href={phoneHref(summary.phone)}>
                Qo'ng'iroq
              </AnchorButton>
              <Button variant="plain" size="sm" icon="close" onClick={onClear}>
                Yopish
              </Button>
            </div>
          </div>
          <dl className="cab-customer__stats">
            <div>
              <dt>Buyurtmalar</dt>
              <dd>
                {num(summary.orders)}
                {summary.inWork > 0 && (
                  <small> · {summary.inWork === summary.orders ? (summary.orders === 1 ? 'ishda' : 'hammasi ishda') : `${num(summary.inWork)} tasi ishda`}</small>
                )}
              </dd>
            </div>
            <div>
              <dt>Jami xarid</dt>
              <dd>{summary.delivered > 0 ? som(summary.spent) : <span className="cab-muted">Hali topshirilmagan</span>}</dd>
            </div>
            <div>
              <dt>Qarz</dt>
              <dd className={cx(summary.debt > 0 && 'cab-neg')}>{summary.debt > 0 ? som(summary.debt) : 'Yo\'q'}</dd>
            </div>
          </dl>
          {limitReached && (
            <p className="cab-list__note">Oxirgi {num(CUSTOMER_ORDERS_LIMIT)} ta buyurtma ko'rsatilmoqda (ilovadagi mijoz tarixi bilan bir xil).</p>
          )}
        </div>
      )}
    </Card>
  );
}

function EmptyList({
  mode,
  hasBase,
  query,
  filtered,
  onClear,
}: {
  mode: Mode;
  hasBase: boolean;
  query: string;
  filtered: boolean;
  onClear: () => void;
}) {
  if (!hasBase && !query.trim()) {
    const text: Record<Mode, { title: string; description: string }> = {
      ishda: { title: 'Ishdagi buyurtma yo\'q', description: 'Ilovada yangi buyurtma qabul qilinganda shu yerda darhol ko\'rinadi.' },
      davr: { title: 'Bu davrda buyurtma yo\'q', description: 'Boshqa kun yoki oyni tanlang.' },
      qarz: { title: 'Qarzdor mijoz yo\'q', description: 'Hamma topshirilgan buyurtmalar to\'liq to\'langan.' },
      mijoz: { title: 'Buyurtma topilmadi', description: 'Bu raqam bilan buyurtma yo\'q.' },
    };
    return <EmptyState icon={mode === 'qarz' ? 'check' : 'orders'} title={text[mode].title} description={text[mode].description} compact />;
  }
  return (
    <EmptyState
      icon="search"
      title="Mos buyurtma topilmadi"
      description={query.trim() ? `«${query.trim()}» bo'yicha bu ro'yxatda hech narsa yo'q.` : filtered ? 'Bu filtrda buyurtma yo\'q.' : 'Ro\'yxat bo\'sh.'}
      action={
        query.trim() || filtered ? (
          <Button variant="outline" size="sm" onClick={onClear}>
            Filtr va qidiruvni tozalash
          </Button>
        ) : undefined
      }
      compact
    />
  );
}

/* ------------------------------------------------------------------ */
/* Ustunlar                                                            */
/* ------------------------------------------------------------------ */

function buildColumns({
  mode,
  dateField,
  now,
  cardHref,
}: {
  mode: Mode;
  dateField: 'createdAt' | 'deliveredAt';
  now: number;
  cardHref: (id: number) => string;
}): Column<Order>[] {
  const order: Column<Order> = {
    key: 'order',
    header: 'Buyurtma',
    primary: true,
    sortValue: (o) => o.id,
    cell: (o) => (
      <span className="cab-cell">
        <Link className="cab-ord-link" to={cardHref(o.id)} state={FROM_LIST}>
          <span className="cab-ord-link__id">№&nbsp;{o.id}</span> {o.customerName || 'Mijoz'}
        </Link>
        <span className="cab-cell__sub">{[o.customerPhone ? formatPhone(o.customerPhone) : '', itemsSummary(o)].filter(Boolean).join(' · ')}</span>
      </span>
    ),
  };
  const stage: Column<Order> = {
    key: 'stage',
    header: 'Holat',
    sortValue: (o) => ['olib', 'sex', 'tayyor', 'topshirildi'].indexOf(orderStage(o)),
    cell: (o) => {
      const s = orderStage(o);
      return (
        <span className="cab-cell">
          <span className="cab-cell__badges">
            <Badge tone={STAGE_META[s].tone} dot>
              {STAGE_META[s].label}
            </Badge>
            {isOverdue(o, now) && <Badge tone="danger">Kechikkan</Badge>}
          </span>
          <span className="cab-cell__sub">{progressText(o)}</span>
        </span>
      );
    },
  };

  if (mode === 'ishda') {
    return [
      order,
      stage,
      {
        key: 'deadline',
        header: 'Muddat',
        sortValue: (o) => o.deadline ?? Number.MAX_SAFE_INTEGER,
        cell: (o) => (
          <span className="cab-cell">
            <span className={cx(isOverdue(o, now) && 'cab-neg')}>{deadlineText(o, now) ?? 'Belgilanmagan'}</span>
            <span className="cab-cell__sub">Qabul: {whenText(o.createdAt, now)}</span>
          </span>
        ),
      },
      {
        key: 'staff',
        header: 'Qabul qildi',
        hideOnMobile: true,
        sortValue: (o) => o.createdByName,
        cell: (o) => (
          <span className="cab-cell">
            <span>{o.createdByName || '—'}</span>
            {o.courierName && <span className="cab-cell__sub">Dastavchik: {o.courierName}</span>}
          </span>
        ),
      },
      {
        key: 'sum',
        header: 'Summa',
        align: 'end',
        numeric: true,
        sortValue: (o) => o.totalPrice,
        cell: (o) => (
          <span className="cab-cell is-end">
            <b>{som(o.totalPrice)}</b>
            {o.prepaidAmount > 0 && <span className="cab-cell__sub">oldindan {compact(o.prepaidAmount)}</span>}
          </span>
        ),
      },
    ];
  }

  if (mode === 'qarz') {
    return [
      order,
      {
        key: 'delivered',
        header: 'Topshirilgan',
        sortValue: (o) => o.deliveredAt ?? 0,
        cell: (o) => {
          const days = debtDays(o, now);
          return (
            <span className="cab-cell">
              <span>{o.deliveredAt ? dayLabel(o.deliveredAt, now) : 'Sana yo\'q'}</span>
              {days !== null && (
                <span className={cx('cab-cell__sub', days >= STALE_DEBT_DAYS && 'cab-neg')}>{days === 0 ? 'bugun' : `${num(days)} kun oldin`}</span>
              )}
            </span>
          );
        },
      },
      { key: 'by', header: 'Topshirdi', hideOnMobile: true, sortValue: (o) => o.deliveredByName, cell: (o) => o.deliveredByName || '—' },
      { key: 'total', header: 'Buyurtma', align: 'end', numeric: true, hideOnMobile: true, sortValue: (o) => finalPrice(o), cell: (o) => som(finalPrice(o)) },
      {
        key: 'debt',
        header: 'Qarz',
        align: 'end',
        numeric: true,
        sortValue: (o) => o.debtAmount,
        cell: (o) => <b className="cab-neg">{som(o.debtAmount)}</b>,
      },
    ];
  }

  // Davr va mijoz
  const field = mode === 'mijoz' ? 'createdAt' : dateField;
  return [
    order,
    stage,
    {
      key: 'date',
      header: field === 'createdAt' ? 'Qabul qilindi' : 'Topshirildi',
      sortValue: (o) => o[field] ?? 0,
      cell: (o) => {
        const at = o[field];
        const other = field === 'createdAt' ? o.deliveredAt : o.createdAt;
        return (
          <span className="cab-cell">
            <span>{at ? whenText(at, now) : '—'}</span>
            {other ? (
              <span className="cab-cell__sub">
                {field === 'createdAt' ? 'Topshirildi' : 'Qabul'}: {dayLabel(other, now)}
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      key: 'staff',
      header: field === 'createdAt' ? 'Qabul qildi' : 'Topshirdi',
      hideOnMobile: true,
      sortValue: (o) => (field === 'createdAt' ? o.createdByName : o.deliveredByName),
      cell: (o) => (field === 'createdAt' ? o.createdByName : o.deliveredByName) || '—',
    },
    {
      key: 'sum',
      header: 'Summa',
      align: 'end',
      numeric: true,
      sortValue: (o) => finalPrice(o),
      cell: (o) => (
        <span className="cab-cell is-end">
          <b>{som(finalPrice(o))}</b>
          {isDelivered(o) && o.debtAmount > 0 ? (
            <span className="cab-cell__sub cab-neg">qarz {compact(o.debtAmount)}</span>
          ) : isDelivered(o) && o.discountAmount > 0 ? (
            <span className="cab-cell__sub">chegirma {compact(o.discountAmount)}</span>
          ) : !isDelivered(o) && o.prepaidAmount > 0 ? (
            <span className="cab-cell__sub">oldindan {compact(o.prepaidAmount)}</span>
          ) : null}
        </span>
      ),
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Matnlar                                                             */
/* ------------------------------------------------------------------ */

function tableTitle(mode: Mode, dateField: 'createdAt' | 'deliveredAt', label: string): string {
  switch (mode) {
    case 'ishda':
      return 'Ishdagi buyurtmalar';
    case 'davr':
      return dateField === 'createdAt' ? `${label}: qabul qilinganlar` : `${label}: topshirilganlar`;
    case 'qarz':
      return 'Qarzdor mijozlar';
    case 'mijoz':
      return 'Mijozning buyurtmalari';
  }
}

function tableDescription(mode: Mode, shown: number | null, total: number | null, defaultOrder: boolean): string {
  if (shown === null || total === null) return 'Yuklanmoqda…';
  const amount = shown === total ? `${num(total)} ta` : `${num(shown)} / ${num(total)} ta`;
  if (!defaultOrder) return amount;
  const order: Record<Mode, string> = {
    ishda: 'kechikkanlar birinchi, keyin muddati yaqinlari',
    davr: 'yangilari birinchi',
    qarz: 'katta qarzlar birinchi',
    mijoz: 'yangilari birinchi',
  };
  return `${amount} · ${order[mode]}`;
}

function filterLabelOf(mode: Mode, filter: string): string | null {
  if (filter === 'all') return null;
  const list = mode === 'ishda' ? ACTIVE_FILTERS : mode === 'davr' ? PERIOD_FILTERS : mode === 'qarz' ? DEBT_FILTERS : CUSTOMER_FILTERS;
  return (list as { id: string; label: string }[]).find((f) => f.id === filter)?.label ?? null;
}

function dueSplit(list: Order[] | null): string {
  if (!list) return '';
  let debt = 0;
  let remaining = 0;
  for (const o of list) {
    if (isDelivered(o)) debt += Math.max(0, o.debtAmount);
    else remaining += dueOf(o);
  }
  if (debt === 0 && remaining === 0) return 'Hammasi to\'langan';
  return [debt > 0 ? `Qarz: ${compact(debt)}` : '', remaining > 0 ? `Topshirishda: ${compact(remaining)}` : ''].filter(Boolean).join(' · ');
}

function exportMeta(p: {
  mode: Mode;
  dateField: 'createdAt' | 'deliveredAt';
  period: Parameters<typeof periodText>[0];
  now: number;
  customerName?: string;
  phone: string;
}): { title: string; scope: string; slug: string; period: Parameters<typeof periodText>[0] | null } {
  const asOf = `${dateText(p.now)} holatiga`;
  switch (p.mode) {
    case 'ishda':
      return { title: 'Ishdagi buyurtmalar', scope: asOf, slug: 'ishdagi-buyurtmalar', period: null };
    case 'davr':
      return p.dateField === 'createdAt'
        ? { title: 'Qabul qilingan buyurtmalar', scope: periodText(p.period), slug: 'buyurtmalar', period: p.period }
        : { title: 'Topshirilgan buyurtmalar', scope: periodText(p.period), slug: 'topshirilgan-buyurtmalar', period: p.period };
    case 'qarz':
      return { title: 'Qarzdor mijozlar', scope: asOf, slug: 'qarzdorlar', period: null };
    case 'mijoz':
      return {
        title: `Mijoz: ${p.customerName || formatPhone(p.phone)}`,
        scope: `${formatPhone(p.phone)} · ${asOf}`,
        slug: `mijoz-${p.phone.slice(-9)}`,
        period: null,
      };
  }
}
