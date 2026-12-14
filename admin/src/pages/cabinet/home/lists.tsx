import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { Badge, ChipGroup, DataTable, EmptyState, useTable, type Column } from '@/components/ui';
import type { CourierRow, PieceRow, StaffRow } from '@/lib/cabinet/dashboard';
import type { Dashboard } from '@/lib/cabinet/data/useDashboard';
import { PAYMENT_KIND_LABEL, type PaymentRow } from '@/lib/cabinet/finance';
import { compact, count, num, som } from '@/lib/cabinet/format';
import {
  EXPENSE_SOURCE_LABEL,
  type Expense,
  expenseCategoryKey,
  hasNumericMeasure,
  ORDER_STATUS_LABEL,
  type Order,
  OTHER_CATEGORY,
  paidAtDelivery,
} from '@/lib/cabinet/model';
import type { ServiceRow } from '@/lib/cabinet/tally';
import { UnitAmounts } from '@/lib/cabinet/tally';
import { DAY, dayLabel, dayStartOf, periodLabel } from '@/lib/cabinet/time';
import { formatPhone } from '@/lib/format';
import { formatTime } from '@/lib/dates';

import { orderCardLink } from '../orders/links';
import { MoneySplit } from './charts';

export type ListId =
  | 'tushum'
  | 'chiqim'
  | 'ishbayi'
  | 'topshirildi'
  | 'olindi'
  | 'olib-kelindi'
  | 'xizmatlar'
  | 'qarz'
  | 'kassa'
  | 'olib-kelish'
  | 'navbat'
  | 'yuvilmoqda'
  | 'qadoqlash'
  | 'deyarli'
  | 'tayyor'
  | 'ombor'
  | 'yuvuvchilar'
  | 'qadoqlovchilar'
  | 'dastavchiklar'
  | 'qabul';

const TITLES: Record<ListId, string> = {
  tushum: 'Tushumlar',
  chiqim: 'Chiqimlar',
  ishbayi: 'Ishbayi — xodimlar kesimida',
  topshirildi: 'Topshirilgan buyurtmalar',
  olindi: 'Qabul qilingan buyurtmalar',
  'olib-kelindi': 'Sexga kelgan buyurtmalar',
  xizmatlar: 'Xizmatlar bo\'yicha savdo',
  qarz: 'Qarzdor mijozlar',
  kassa: 'Xodimlar qo\'lidagi pul',
  'olib-kelish': 'Olib kelinishi kutilmoqda',
  navbat: 'Yuvish navbatida',
  yuvilmoqda: 'Hozir yuvilmoqda',
  qadoqlash: 'Qadoqlashda',
  deyarli: 'Deyarli tayyor',
  tayyor: 'Topshirishga tayyor',
  ombor: 'Omborda (uzoq olib ketilmagan)',
  yuvuvchilar: 'Yuvuvchilar',
  qadoqlovchilar: 'Qadoqlovchilar',
  dastavchiklar: 'Dastavchiklar',
  qabul: 'Buyurtma qabul qilganlar',
};

export function isListId(v: string | null): v is ListId {
  return v !== null && v in TITLES;
}

export function listTitle(id: ListId): string {
  return TITLES[id];
}

/** Hozirgi holat ro'yxatlari davrga bog'liq emas. */
export function isCurrentList(id: ListId): boolean {
  return ['qarz', 'kassa', 'olib-kelish', 'navbat', 'yuvilmoqda', 'qadoqlash', 'deyarli', 'tayyor', 'ombor'].includes(id);
}

const PAGE = 15;

function when(ms: number | undefined, d: Dashboard): string {
  if (!ms) return '—';
  return d.period.kind === 'day' && dayStartOf(ms) === d.period.from ? formatTime(ms) : `${dayLabel(ms, d.now)}, ${formatTime(ms)}`;
}

function itemsSummary(o: Order): string {
  if (o.items.length === 0) return 'Xizmat kiritilmagan';
  const u = new UnitAmounts();
  for (const i of o.items) if (hasNumericMeasure(i)) u.add(i.unit, i.quantity);
  const amounts = u.label(' · ');
  return `${o.items.length} xizmat${amounts ? ` · ${amounts}` : ''}`;
}

function Table<T>({
  caption,
  columns,
  rows,
  rowKey,
  initialSort,
  empty,
}: {
  caption: string;
  columns: Column<T>[];
  rows: readonly T[] | null;
  rowKey: (row: T) => string;
  initialSort?: { key: string; dir: 'asc' | 'desc' };
  empty: ReactNode;
}) {
  const table = useTable({ rows, columns, pageSize: PAGE, ...(initialSort ? { initialSort } : {}) });
  return (
    <DataTable
      caption={caption}
      columns={columns}
      rows={table.slice?.rows ?? null}
      rowKey={rowKey}
      sort={table.sort}
      onSortChange={table.setSort}
      pagination={table.slice ? { slice: table.slice, onPageChange: table.setPage } : undefined}
      empty={empty}
    />
  );
}

const nothing = (title: string, description?: string) => (
  <EmptyState icon="info" title={title} {...(description ? { description } : {})} compact />
);

/* ------------------------------------------------------------------ */
/* Tushum                                                              */
/* ------------------------------------------------------------------ */

const METHOD_LABEL: Record<PaymentRow['method'], string> = { naqd: 'Naqd', karta: 'Karta', boshqa: 'Boshqa' };

function PaymentsList({ d }: { d: Dashboard }) {
  const f = d.finance.data;
  const columns = useMemo<Column<PaymentRow>[]>(
    () => [
      {
        key: 'order',
        header: 'Buyurtma',
        primary: true,
        cell: (r) => (
          <span className="cab-cell">
            <b>№&nbsp;{r.orderId}</b>
            {r.customerName && <span className="cab-cell__sub">{r.customerName}</span>}
          </span>
        ),
      },
      { key: 'kind', header: 'Turi', cell: (r) => PAYMENT_KIND_LABEL[r.kind] },
      { key: 'method', header: 'Usul', cell: (r) => <Badge tone={r.method === 'naqd' ? 'success' : r.method === 'karta' ? 'info' : 'neutral'}>{METHOD_LABEL[r.method]}</Badge> },
      { key: 'by', header: 'Qabul qildi', hideOnMobile: true, cell: (r) => r.byName || '—' },
      { key: 'at', header: 'Vaqt', sortValue: (r) => r.at, cell: (r) => when(r.at, d) },
      { key: 'amount', header: 'Summa', align: 'end', numeric: true, sortValue: (r) => r.amount, cell: (r) => <b>{som(r.amount)}</b> },
    ],
    [d],
  );
  return (
    <div className="cab-list">
      {f && (
        <MoneySplit
          label="Tushum usullari"
          segments={[
            { key: 'naqd', label: 'Naqd', value: f.income.cash, color: 'var(--chart-1)' },
            { key: 'karta', label: 'Karta', value: f.income.card, color: 'var(--chart-2)' },
            { key: 'boshqa', label: 'Boshqa', value: f.income.other, color: 'var(--chart-3)' },
          ]}
        />
      )}
      {f && f.income.debtPayments > 0 && (
        <p className="cab-list__note">Shundan qarz to'lovlari: {som(f.income.debtPayments)}</p>
      )}
      <Table
        caption="Tushumlar"
        columns={columns}
        rows={d.payments.data}
        rowKey={(r) => r.key}
        initialSort={{ key: 'at', dir: 'desc' }}
        empty={nothing('Bu davrda pul tushmagan', 'Buyurtma topshirilganda yoki qarz to\'langanda shu yerda ko\'rinadi.')}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Chiqim                                                              */
/* ------------------------------------------------------------------ */

function ExpensesList({ d }: { d: Dashboard }) {
  const e = d.expenses.data;
  const [cat, setCat] = useState<string>('all');
  const rows = useMemo(() => {
    if (!e) return null;
    if (cat === 'all') return e.list;
    const known = new Set(e.byCategory.map((c) => c.id));
    return e.list.filter((x) => {
      const k = expenseCategoryKey(x);
      return (known.has(k) ? k : OTHER_CATEGORY) === cat;
    });
  }, [e, cat]);
  const columns = useMemo<Column<Expense>[]>(
    () => [
      {
        key: 'title',
        header: 'Chiqim',
        primary: true,
        cell: (x) => (
          <span className="cab-cell">
            <b>{x.title || 'Nomsiz'}</b>
            <span className="cab-cell__sub">{x.categoryName || 'Boshqa'}{x.note ? ` · ${x.note}` : ''}</span>
          </span>
        ),
      },
      {
        key: 'source',
        header: 'Qaysi puldan',
        cell: (x) =>
          x.source ? (
            <span className="cab-cell">
              <span>{EXPENSE_SOURCE_LABEL[x.source]}</span>
              {x.source !== 'kassa' && x.employeeName && <span className="cab-cell__sub">{x.employeeName}</span>}
            </span>
          ) : (
            <span className="cab-muted">Belgilanmagan</span>
          ),
      },
      { key: 'by', header: 'Yozdi', hideOnMobile: true, cell: (x) => x.createdByName || '—' },
      { key: 'at', header: 'Vaqt', sortValue: (x) => x.spentAt, cell: (x) => when(x.spentAt, d) },
      { key: 'amount', header: 'Summa', align: 'end', numeric: true, sortValue: (x) => x.amount, cell: (x) => <b>{som(x.amount)}</b> },
    ],
    [d],
  );
  if (!e) return null;
  return (
    <div className="cab-list">
      <div className="cab-sources">
        {(
          [
            ['kassa', 'Kassadan'],
            ['hand', 'Xodim qo\'lidagi puldan'],
            ['personal', 'Shaxsiy puldan'],
            ['unknown', 'Belgilanmagan'],
          ] as const
        )
          .filter(([k]) => k !== 'unknown' || e.bySource.unknown > 0)
          .map(([k, label]) => (
            <div key={k} className="cab-sources__item">
              <span className="cab-sources__label">{label}</span>
              <span className="cab-sources__value">{som(e.bySource[k])}</span>
            </div>
          ))}
      </div>
      {e.byCategory.length > 1 && (
        <ChipGroup
          label="Turkum bo'yicha"
          value={cat}
          onChange={setCat}
          options={[
            { id: 'all', label: 'Hammasi', count: e.list.length },
            ...e.byCategory.map((c) => ({ id: c.id, label: c.name, count: c.count })),
          ]}
        />
      )}
      <Table
        caption="Chiqimlar"
        columns={columns}
        rows={rows}
        rowKey={(x) => x.id}
        initialSort={{ key: 'at', dir: 'desc' }}
        empty={nothing('Chiqim yozilmagan', 'Ilovada yozilgan chiqimlar shu yerda ko\'rinadi.')}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Ishbayi                                                             */
/* ------------------------------------------------------------------ */

const REASON: Record<NonNullable<PieceRow['reason']>, string> = {
  'not-configured': 'Maosh turi belgilanmagan',
  inactive: 'Bloklangan xodim',
  fixed: 'Faqat qat\'iy oylik',
};

function PieceList({ d }: { d: Dashboard }) {
  const columns = useMemo<Column<PieceRow>[]>(
    () => [
      {
        key: 'name',
        header: 'Xodim',
        primary: true,
        cell: (r) => (
          <span className="cab-cell">
            <b>{r.name}</b>
            {r.reason && <span className="cab-cell__sub">{REASON[r.reason]} — hisobga kirmaydi</span>}
          </span>
        ),
      },
      { key: 'wash', header: 'Yuvish', align: 'end', numeric: true, hideOnMobile: true, cell: (r) => (r.wash ? num(r.wash) : '—') },
      { key: 'pack', header: 'Qadoqlash', align: 'end', numeric: true, hideOnMobile: true, cell: (r) => (r.pack ? num(r.pack) : '—') },
      { key: 'courier', header: 'Yetkazish', align: 'end', numeric: true, hideOnMobile: true, cell: (r) => (r.courier ? num(r.courier) : '—') },
      { key: 'dispatch', header: 'Qabul', align: 'end', numeric: true, hideOnMobile: true, cell: (r) => (r.dispatch ? num(r.dispatch) : '—') },
      { key: 'fine', header: 'Jarima', align: 'end', numeric: true, cell: (r) => (r.fine ? <span className="cab-neg">−{num(r.fine)}</span> : '—') },
      { key: 'total', header: 'Ishbayi', align: 'end', numeric: true, sortValue: (r) => r.total, cell: (r) => <b>{r.counted ? som(r.total) : '—'}</b> },
    ],
    [],
  );
  if (d.piece.unavailable) {
    return nothing('Maosh ma\'lumoti hali ochilmagan', 'Ilovaning yangi baza qoidalari joylangach, ishbayi shu yerda xodimlar kesimida ko\'rinadi.');
  }
  return (
    <div className="cab-list">
      <p className="cab-list__note">
        Ishbayi xodimning maosh turiga ko'ra hisoblanadi (ilovadagi Maosh bo'limi bilan bir xil). Qayta yuvish jarimasi ayiriladi.
      </p>
      <Table
        caption="Ishbayi"
        columns={columns}
        rows={d.piece.data}
        rowKey={(r) => r.id}
        empty={nothing('Bu davrda ish yozilmagan')}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Buyurtmalar                                                         */
/* ------------------------------------------------------------------ */

type OrderTime = 'createdAt' | 'pickedUpAt' | 'deliveredAt' | 'readyAt' | 'brought';

const TIME_HEADER: Record<OrderTime, string> = {
  createdAt: 'Qabul qilingan',
  pickedUpAt: 'Olib kelingan',
  deliveredAt: 'Topshirilgan',
  readyAt: 'Tayyor bo\'lgan',
  brought: 'Sexga kelgan',
};

function timeOf(o: Order, t: OrderTime): number | undefined {
  if (t === 'brought') return o.deliveryType === 'ozi_keldi' ? o.createdAt : o.pickedUpAt;
  return o[t];
}

function OrdersList({ d, orders, time, delivered = false, emptyTitle }: { d: Dashboard; orders: Order[] | null; time: OrderTime; delivered?: boolean; emptyTitle: string }) {
  const columns = useMemo<Column<Order>[]>(() => {
    const cols: Column<Order>[] = [
      {
        key: 'order',
        header: 'Buyurtma',
        primary: true,
        cell: (o) => (
          <span className="cab-cell">
            <Link className="cab-ord-link" {...orderCardLink(o.id)}>
              №&nbsp;{o.id} · {o.customerName || 'Mijoz'}
            </Link>
            <span className="cab-cell__sub">{itemsSummary(o)}</span>
          </span>
        ),
      },
      {
        key: 'status',
        header: 'Holat',
        hideOnMobile: delivered,
        cell: (o) => <Badge tone={o.status === 'yetgazildi' ? 'success' : o.status === 'yetgazishga_tayyor' ? 'info' : 'neutral'}>{ORDER_STATUS_LABEL[o.status]}</Badge>,
      },
      {
        key: 'time',
        header: TIME_HEADER[time],
        sortValue: (o) => timeOf(o, time) ?? 0,
        cell: (o) => {
          const t = timeOf(o, time);
          if (!t) return '—';
          if (time === 'readyAt') {
            const days = Math.floor((d.now - t) / DAY);
            return days > 0 ? `${dayLabel(t, d.now)} (${days} kun)` : when(t, d);
          }
          return when(t, d);
        },
      },
    ];
    if (delivered) {
      cols.push(
        { key: 'by', header: 'Topshirdi', hideOnMobile: true, cell: (o) => o.deliveredByName || '—' },
        {
          key: 'paid',
          header: 'To\'landi',
          align: 'end',
          numeric: true,
          cell: (o) => (
            <span className="cab-cell is-end">
              <span>{som(paidAtDelivery(o))}</span>
              {o.debtAmount > 0 && <span className="cab-cell__sub cab-neg">qarz {compact(o.debtAmount)}</span>}
            </span>
          ),
        },
      );
    }
    cols.push({
      key: 'sum',
      header: 'Summa',
      align: 'end',
      numeric: true,
      sortValue: (o) => o.totalPrice - o.discountAmount,
      cell: (o) => (
        <span className="cab-cell is-end">
          <b>{som(o.totalPrice - o.discountAmount)}</b>
          {o.discountAmount > 0 && <span className="cab-cell__sub">chegirma {compact(o.discountAmount)}</span>}
        </span>
      ),
    });
    return cols;
  }, [d, time, delivered]);
  return (
    <Table
      caption="Buyurtmalar"
      columns={columns}
      rows={orders}
      rowKey={(o) => String(o.id)}
      initialSort={{ key: 'time', dir: time === 'readyAt' ? 'asc' : 'desc' }}
      empty={nothing(emptyTitle)}
    />
  );
}

function DebtList({ d }: { d: Dashboard }) {
  const columns = useMemo<Column<Order>[]>(
    () => [
      {
        key: 'order',
        header: 'Mijoz',
        primary: true,
        cell: (o) => (
          <span className="cab-cell">
            <Link className="cab-ord-link" {...orderCardLink(o.id)}>
              {o.customerName || 'Mijoz'}
            </Link>
            <span className="cab-cell__sub">
              № {o.id}
              {o.customerPhone ? ` · ${formatPhone(o.customerPhone)}` : ''}
            </span>
          </span>
        ),
      },
      {
        key: 'at',
        header: 'Topshirilgan',
        sortValue: (o) => o.deliveredAt ?? 0,
        cell: (o) => (o.deliveredAt ? `${dayLabel(o.deliveredAt, d.now)} · ${Math.max(0, Math.floor((d.now - o.deliveredAt) / DAY))} kun oldin` : 'Hali topshirilmagan'),
      },
      { key: 'total', header: 'Buyurtma', align: 'end', numeric: true, hideOnMobile: true, cell: (o) => som(o.totalPrice - o.discountAmount) },
      { key: 'debt', header: 'Qarz', align: 'end', numeric: true, sortValue: (o) => o.debtAmount, cell: (o) => <b className="cab-neg">{som(o.debtAmount)}</b> },
    ],
    [d],
  );
  return (
    <Table
      caption="Qarzdorlar"
      columns={columns}
      rows={d.debts.data?.orders ?? null}
      rowKey={(o) => String(o.id)}
      initialSort={{ key: 'debt', dir: 'desc' }}
      empty={nothing('Qarzdor mijoz yo\'q')}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Kassa va jamoa                                                      */
/* ------------------------------------------------------------------ */

function HandsList({ d }: { d: Dashboard }) {
  type Row = NonNullable<Dashboard['kassa']['data']>['hands'][number];
  const columns = useMemo<Column<Row>[]>(
    () => [
      { key: 'name', header: 'Xodim', primary: true, cell: (h) => <b>{h.label}</b> },
      { key: 'naqd', header: 'Naqd', align: 'end', numeric: true, sortValue: (h) => h.money.naqd, cell: (h) => som(h.money.naqd) },
      { key: 'karta', header: 'Karta', align: 'end', numeric: true, sortValue: (h) => h.money.karta, cell: (h) => som(h.money.karta) },
      { key: 'total', header: 'Jami', align: 'end', numeric: true, sortValue: (h) => h.total, cell: (h) => <b>{som(h.total)}</b> },
    ],
    [],
  );
  if (d.kassa.unavailable) return nothing('Kassa ma\'lumoti hali ochilmagan');
  return (
    <div className="cab-list">
      <p className="cab-list__note">
        Xodimlar mijozdan olgan, lekin hali kassaga topshirmagan pul. Qabul qilish — <Link to="/kabinet/kassa">Kassa</Link> sahifasida yoki
        ilovadagi Kassa bo'limida.
      </p>
      <Table
        caption="Xodimlar qo'lidagi pul"
        columns={columns}
        rows={d.kassa.data?.hands ?? null}
        rowKey={(h) => h.employeeId}
        initialSort={{ key: 'total', dir: 'desc' }}
        empty={nothing('Hamma pul kassaga topshirilgan')}
      />
    </div>
  );
}

function StaffList({ rows, unit, payLabel, empty }: { rows: StaffRow[] | null; unit: string; payLabel: string; empty: string }) {
  const columns = useMemo<Column<StaffRow>[]>(
    () => [
      {
        key: 'name',
        header: 'Xodim',
        primary: true,
        cell: (r) => (
          <span className="cab-cell">
            <b>{r.name}</b>
            {!r.active && <span className="cab-cell__sub">Bloklangan</span>}
            {r.note && <span className="cab-cell__sub">{r.note}</span>}
          </span>
        ),
      },
      { key: 'amounts', header: unit, cell: (r) => r.amounts },
      { key: 'count', header: 'Soni', align: 'end', numeric: true, sortValue: (r) => r.count, cell: (r) => num(r.count) },
      { key: 'pay', header: payLabel, align: 'end', numeric: true, sortValue: (r) => r.pay, cell: (r) => <PayCell counted={r.counted} pay={r.pay} note={r.payNote} /> },
    ],
    [unit, payLabel],
  );
  return <Table caption="Xodimlar" columns={columns} rows={rows} rowKey={(r) => r.id} initialSort={{ key: 'pay', dir: 'desc' }} empty={nothing(empty)} />;
}

/** Ulush katagi: hisobga kirmasa — "—" va sababi (qat'iy oylik va h.k.). */
function PayCell({ counted, pay, note }: { counted: boolean; pay: number; note: string | undefined }) {
  if (counted && pay !== 0) return <>{som(pay)}</>;
  return (
    <span className="cab-cell is-end">
      <span>—</span>
      {!counted && note && <span className="cab-cell__sub">{note}</span>}
    </span>
  );
}

function CourierList({ rows }: { rows: CourierRow[] | null }) {
  const columns = useMemo<Column<CourierRow>[]>(
    () => [
      { key: 'name', header: 'Dastavchik', primary: true, cell: (r) => <b>{r.name}</b> },
      { key: 'delivered', header: 'Topshirdi', align: 'end', numeric: true, sortValue: (r) => r.delivered, cell: (r) => (r.delivered ? `${num(r.delivered)} · ${compact(r.deliveredSum)}` : '—') },
      { key: 'brought', header: 'Olib keldi', align: 'end', numeric: true, sortValue: (r) => r.brought, cell: (r) => (r.brought ? num(r.brought) : '—') },
      { key: 'hand', header: 'Qo\'lida', align: 'end', numeric: true, sortValue: (r) => r.handTotal, cell: (r) => (Math.abs(r.handTotal) >= 1 ? <b>{som(r.handTotal)}</b> : '—') },
      { key: 'pay', header: 'Ulush', align: 'end', numeric: true, hideOnMobile: true, sortValue: (r) => r.pay, cell: (r) => <PayCell counted={r.counted} pay={r.pay} note={r.payNote} /> },
    ],
    [],
  );
  return <Table caption="Dastavchiklar" columns={columns} rows={rows} rowKey={(r) => r.id} initialSort={{ key: 'hand', dir: 'desc' }} empty={nothing('Bu davrda yetkazish bo\'lmagan')} />;
}

function ServicesList({ rows }: { rows: ServiceRow[] | null }) {
  const columns = useMemo<Column<ServiceRow>[]>(
    () => [
      { key: 'name', header: 'Xizmat', primary: true, cell: (r) => <b>{r.name}</b> },
      { key: 'amount', header: 'Hajm', cell: (r) => r.parts.map((p) => p[0]).join(' · ') },
      { key: 'count', header: 'Soni', align: 'end', numeric: true, sortValue: (r) => r.count, cell: (r) => num(r.count) },
      { key: 'sum', header: 'Summa', align: 'end', numeric: true, sortValue: (r) => r.sum, cell: (r) => <b>{som(r.sum)}</b> },
    ],
    [],
  );
  return <Table caption="Xizmatlar" columns={columns} rows={rows} rowKey={(r) => r.productId} initialSort={{ key: 'sum', dir: 'desc' }} empty={nothing('Bu davrda xizmat kelmagan')} />;
}

/* ------------------------------------------------------------------ */
/* Ro'yxat tanlovi                                                     */
/* ------------------------------------------------------------------ */

/** Panel ostidagi izoh: davr va jami. */
export function listSubtitle(id: ListId, d: Dashboard): string {
  const p = isCurrentList(id) ? 'Hozirgi holat' : periodLabel(d.period, d.now);
  const c = d.work.data?.current;
  const n = (list: unknown[] | undefined | null) => (list ? ` · ${count(list.length)}` : '');
  switch (id) {
    case 'tushum':
      return `${p}${d.finance.data ? ` · ${som(d.finance.data.income.total)}` : ''}`;
    case 'chiqim':
      return `${p}${d.expenses.data ? ` · ${som(d.expenses.data.total)}` : ''}`;
    case 'ishbayi':
      return `${p}${d.finance.data && !d.finance.data.payrollUnavailable ? ` · ${som(d.finance.data.piece)}` : ''}`;
    case 'topshirildi':
      return `${p}${n(d.work.data?.delivered)}`;
    case 'olindi':
      return `${p}${n(d.sales.data?.created)}`;
    case 'olib-kelindi':
      return `${p}${n(d.sales.data?.brought)}`;
    case 'qarz':
      return `${p}${d.debts.data ? ` · ${som(d.debts.data.total)}` : ''}`;
    case 'kassa':
      return `${p}${d.kassa.data ? ` · ${som(d.kassa.data.inHands.naqd + d.kassa.data.inHands.karta)}` : ''}`;
    case 'olib-kelish':
      return `${p}${n(c?.pickup)}`;
    case 'navbat':
      return `${p}${n(c?.queued)}`;
    case 'yuvilmoqda':
      return `${p}${n(c?.washing)}`;
    case 'qadoqlash':
      return `${p}${n(c?.packaging)}`;
    case 'deyarli':
      return `${p}${n(c?.almostReady)}`;
    case 'tayyor':
      return `${p}${n(c?.ready)}`;
    case 'ombor':
      return `${p}${n(c?.warehouse)}`;
    default:
      return p;
  }
}

export function ListContent({ id, d }: { id: ListId; d: Dashboard }) {
  const c = d.work.data?.current ?? null;
  const t = d.team.data;
  switch (id) {
    case 'tushum':
      return <PaymentsList d={d} />;
    case 'chiqim':
      return <ExpensesList d={d} />;
    case 'ishbayi':
      return <PieceList d={d} />;
    case 'topshirildi':
      return <OrdersList d={d} orders={d.work.data?.delivered ?? null} time="deliveredAt" delivered emptyTitle="Bu davrda buyurtma topshirilmagan" />;
    case 'olindi':
      return <OrdersList d={d} orders={d.sales.data?.created ?? null} time="createdAt" emptyTitle="Bu davrda buyurtma qabul qilinmagan" />;
    case 'olib-kelindi':
      return (
        <div className="cab-list">
          <ServicesList rows={d.sales.data?.rows ?? null} />
          <h3 className="cab-list__h">Buyurtmalar</h3>
          <OrdersList d={d} orders={d.sales.data?.brought ?? null} time="brought" emptyTitle="Bu davrda sexga buyurtma kelmagan" />
        </div>
      );
    case 'xizmatlar':
      return <ServicesList rows={d.sales.data?.rows ?? null} />;
    case 'qarz':
      return <DebtList d={d} />;
    case 'kassa':
      return <HandsList d={d} />;
    case 'olib-kelish':
      return <OrdersList d={d} orders={c?.pickup ?? null} time="createdAt" emptyTitle="Olib kelinadigan buyurtma yo'q" />;
    case 'navbat':
      return <OrdersList d={d} orders={c?.queued ?? null} time="brought" emptyTitle="Navbat bo'sh" />;
    case 'yuvilmoqda':
      return <OrdersList d={d} orders={c?.washing ?? null} time="brought" emptyTitle="Hozir yuvilayotgan buyurtma yo'q" />;
    case 'qadoqlash':
      return <OrdersList d={d} orders={c?.packaging ?? null} time="brought" emptyTitle="Qadoqlashda buyurtma yo'q" />;
    case 'deyarli':
      return <OrdersList d={d} orders={c?.almostReady ?? null} time="brought" emptyTitle="Deyarli tayyor buyurtma yo'q" />;
    case 'tayyor':
      return <OrdersList d={d} orders={c?.ready ?? null} time="readyAt" emptyTitle="Topshirishga tayyor buyurtma yo'q" />;
    case 'ombor':
      return <OrdersList d={d} orders={c?.warehouse ?? null} time="readyAt" emptyTitle="Omborda buyurtma yo'q" />;
    case 'yuvuvchilar':
      return <StaffList rows={t?.washers ?? null} unit="Yuvdi" payLabel="Ishbayi" empty="Bu davrda yuvish yozilmagan" />;
    case 'qadoqlovchilar':
      return <StaffList rows={t?.packers ?? null} unit="Qadoqladi" payLabel="Ishbayi" empty="Bu davrda qadoqlash yozilmagan" />;
    case 'dastavchiklar':
      return <CourierList rows={t?.couriers ?? null} />;
    case 'qabul':
      return <StaffList rows={t?.dispatchers ?? null} unit="Qabul qildi" payLabel="Ulush" empty="Bu davrda buyurtma qabul qilinmagan" />;
  }
}
