import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { Icon } from '@/components/Icon';
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  Card,
  ChartCard,
  ChipGroup,
  DataTable,
  EmptyState,
  SearchInput,
  Tabs,
  useTable,
  type Column,
} from '@/components/ui';
import { cx } from '@/components/ui/logic';
import { canChangeExpense, type CashMove, cashSummary } from '@/lib/cabinet/cash';
import { useNow } from '@/lib/cabinet/data/provider';
import {
  EMPLOYEE_MOVES_LIMIT,
  useCash,
  useCategories,
  useEmployeeMoves,
  useEmployees,
  useExpensesIn,
  useMovesIn,
  usePolicies,
} from '@/lib/cabinet/data/queries';
import { useCabinetData } from '@/lib/cabinet/data/store';
import { count, som } from '@/lib/cabinet/format';
import {
  composition,
  flowSeries,
  groupCounts,
  type HandRow,
  handRows,
  matchesExpense,
  matchesMove,
  MOVE_GROUP_LABEL,
  type MoveGroup,
  moveEffect,
  moveGroup,
  expenseSub,
  moveSub,
  moveTitle,
  SOURCE_LABEL,
  type SourceKey,
  sourceKey,
  sourceTotals,
} from '@/lib/cabinet/kassa-view';
import { DEFAULT_CATEGORIES, DEFAULT_POLICIES, type Expense, ZERO_PAIR } from '@/lib/cabinet/model';
import { dayLabel, dayPeriod, dayStartOf, type Period, periodFromParams, periodLabel, periodToParams } from '@/lib/cabinet/time';
import { formatTime } from '@/lib/dates';
import { useOwnerAuth } from '@/lib/owner-auth';

import { RankBars } from '../home/charts';
import { DOC_BACK_STATE, reportsHref } from '../reports/link';
import { BlockState, Money } from '../home/parts';
import { PeriodBar } from '../home/PeriodBar';
import { Sheet } from '../Sheet';
import { useKassaActions } from './actions';
import { AcceptDialog, DeleteExpenseDialog, ExpenseDialog, type ExpenseDialogState, ManualDialog, type ManualMode } from './dialogs';
import { FLOW, FlowChart } from './FlowChart';

const PAGE = 15;
const TAB_PARAM = 'bolim';
type Tab = 'jurnal' | 'chiqimlar';

const UNAVAILABLE =
  'Kassa ma\'lumoti hali ochilmagan: ilovaning 2026-12 baza qoidalari joylanmagan. Joylangach kassa, qo\'llardagi pul va jurnal shu yerda jonli ko\'rinadi.';

function when(ms: number, period: Period, now: number): string {
  if (!ms) return '—';
  return period.kind === 'day' && dayStartOf(ms) === period.from ? formatTime(ms) : `${dayLabel(ms, now)}, ${formatTime(ms)}`;
}

/**
 * Kassa — ishxona puli bilan ishlash.
 *
 *  * Tepada — HOZIRGI holat (jonli): kassadagi pul (naqd/karta) va
 *    xodimlar qo'lidagi, hali topshirilmagan pul. Shu yerdan pul kassaga
 *    qabul qilinadi.
 *  * Pastda — tanlangan DAVR: kirim/chiqim, kunlik oqim, tarkib, kassa
 *    jurnali va chiqimlar (sahifalab).
 *
 * Har bir yozuv ilovadagi `CashService` bilan bir xil: qoldiq va jurnal
 * bitta atomar yozuvda, bir vaqtda ilovada ham pul qabul qilinsa —
 * hech narsa ustidan yozilmaydi (`increment`).
 */
export function KassaPage() {
  const { profile } = useOwnerAuth();
  const { ownerUid, now: nowSource } = useCabinetData();
  const now = useNow(nowSource);
  const [params, setParams] = useSearchParams();
  const today = dayStartOf(now);
  const search = params.toString();
  const period = useMemo(() => periodFromParams(new URLSearchParams(search), today), [search, today]);
  const tab: Tab = params.get(TAB_PARAM) === 'chiqimlar' ? 'chiqimlar' : 'jurnal';

  const cash = useCash();
  const employees = useEmployees();
  const policies = usePolicies();
  const categories = useCategories();
  const moves = useMovesIn(cash.unavailable ? null : period);
  const expenses = useExpensesIn(period);
  const actions = useKassaActions();

  const cashKnown = !cash.loading;
  const cashReady = cashKnown && !cash.unavailable && !cash.error;
  const kassa = cash.data?.kassa ?? ZERO_PAIR;
  const hands = useMemo(
    () => (cash.data ? handRows(cash.data, employees.data ?? [], ownerUid, policies.data ?? DEFAULT_POLICIES) : []),
    [cash.data, employees.data, ownerUid, policies.data],
  );
  const inHands = useMemo(() => hands.reduce((s, h) => s + h.total, 0), [hands]);

  // Dialoglar
  const [acceptFor, setAcceptFor] = useState<HandRow | null>(null);
  const [manual, setManual] = useState<ManualMode | null>(null);
  const [expenseState, setExpenseState] = useState<ExpenseDialogState>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const [sheetFor, setSheetFor] = useState<HandRow | null>(null);

  // Ochiq oyna JONLI qatorni ko'rsatadi; pul qolmagan bo'lsa — nol qoldiqli nusxa.
  const liveRow = useCallback(
    (snap: HandRow | null): HandRow | null => {
      if (!snap) return null;
      return hands.find((h) => h.employeeId === snap.employeeId) ?? { ...snap, money: ZERO_PAIR, total: 0, acceptable: ZERO_PAIR, overLimit: false, negative: false };
    },
    [hands],
  );

  const setPeriod = useCallback(
    (p: Period) => {
      const next = new URLSearchParams(periodToParams(p, now));
      if (tab !== 'jurnal') next.set(TAB_PARAM, tab);
      setParams(next);
    },
    [now, setParams, tab],
  );
  const setTab = useCallback(
    (t: Tab) => {
      const next = new URLSearchParams(params);
      if (t === 'jurnal') next.delete(TAB_PARAM);
      else next.set(TAB_PARAM, t);
      setParams(next, { replace: true });
    },
    [params, setParams],
  );

  const lock = actions.lock;
  const writeDisabled = lock !== null || !cashKnown;
  const canAccept = cashReady && lock === null;

  return (
    <div className="cab-home cab-kassa-page">
      <header className="cab-home__head cab-kassa-head">
        <div>
          <p className="cab-home__eyebrow">{profile?.name ?? 'Biznes'}</p>
          <h1 className="cab-home__title">Kassa</h1>
          <p className="cab-home__sub">Jonli qoldiq · har bir yozuv ilovadagi kassa bilan bir xil</p>
        </div>
        <div className="cab-kassa-actions" role="group" aria-label="Kassa amallari">
          <Button variant="outline" icon="plus" disabled={writeDisabled || !cashReady} onClick={() => setManual('income')}>
            Kirim
          </Button>
          <Button variant="outline" icon="minus" disabled={writeDisabled || !cashReady} onClick={() => setManual('withdraw')}>
            Pul olish
          </Button>
          <Button icon="edit" disabled={writeDisabled} onClick={() => setExpenseState({ mode: 'add' })}>
            Xarajat
          </Button>
          <ButtonLink variant="outline" icon="download" to={reportsHref(periodToParams(period, now), 'kassa')} state={DOC_BACK_STATE}>
            Hisobot
          </ButtonLink>
        </div>
      </header>

      {lock && (cashReady || !cashKnown) && (
        <Alert tone="warning" title="Hozir yozib bo'lmaydi">
          {lock}
        </Alert>
      )}

      {/* ---------------- Hozirgi holat ---------------- */}
      <section className="cab-kassa-top" aria-label="Hozirgi holat">
        <Card className="cab-block cab-kassa-hero">
          <BlockState loading={cash.loading} error={cash.error} unavailable={cash.unavailable} unavailableText={UNAVAILABLE} rows={4}>
            {() => (
              <div className="cab-kassa-hero__grid">
                <div className="cab-kassa-hero__main">
                  <span className="cab-kassa-hero__label">
                    <Icon name="money" size={16} />
                    Kassadagi pul
                  </span>
                  <Money value={kassa.naqd + kassa.karta} size="xl" />
                  <div className="cab-kassa-hero__pair">
                    <span>
                      <i style={{ background: 'var(--chart-1)' }} aria-hidden="true" />
                      Naqd <b className={cx(kassa.naqd <= -1 && 'cab-neg')}>{som(kassa.naqd)}</b>
                    </span>
                    <span>
                      <i style={{ background: 'var(--chart-3)' }} aria-hidden="true" />
                      Karta <b className={cx(kassa.karta <= -1 && 'cab-neg')}>{som(kassa.karta)}</b>
                    </span>
                  </div>
                  <PairBar naqd={kassa.naqd} karta={kassa.karta} />
                  {(kassa.naqd <= -1 || kassa.karta <= -1) && (
                    <p className="cab-kassa-hero__note">
                      <Icon name="alert" size={14} />
                      {kassa.naqd <= -1 && kassa.karta <= -1 ? 'Naqd va karta' : kassa.naqd <= -1 ? 'Naqd' : 'Karta'} qoldig'i manfiy — kassadan
                      bor puldan ko'p chiqim yozilgan. Kassani sanab, jurnalni tekshiring.
                    </p>
                  )}
                </div>
                <div className="cab-kassa-hero__side">
                  <div className="cab-kassa-hero__stat">
                    <span className="cab-kassa-hero__label">Xodimlar qo'lida</span>
                    <b className={cx(inHands >= 1 && 'cab-warn', inHands <= -1 && 'cab-neg')}>{som(inHands)}</b>
                    <small>
                      {hands.length === 0
                        ? 'Hamma pul kassada'
                        : `${count(hands.length, 'kishida')}${hands.some((h) => h.overLimit) ? ` · ${hands.filter((h) => h.overLimit).length} tasi chegaradan oshgan` : ''}`}
                    </small>
                  </div>
                  <div className="cab-kassa-hero__stat">
                    <span className="cab-kassa-hero__label">Jami pul</span>
                    <b>{som(kassa.naqd + kassa.karta + inHands)}</b>
                    <small>Kassa va qo'llardagi pul birga</small>
                  </div>
                </div>
              </div>
            )}
          </BlockState>
        </Card>

        {/* Kassa ma'lumoti yopiq bo'lsa izoh yuqorida bir marta turadi. */}
        {!cash.unavailable && (
          <Card
            className="cab-block cab-kassa-hands"
            title="Xodimlar qo'lidagi pul"
            description="Mijozdan olingan, hali kassaga topshirilmagan"
          >
            <BlockState loading={cash.loading} error={cash.error} rows={4}>
              {() => (
                <HandsTable
                  rows={hands}
                  canAccept={canAccept}
                  onAccept={setAcceptFor}
                  onOpen={setSheetFor}
                  limit={policies.data?.handLimitEnabled ? policies.data.handLimit : null}
                />
              )}
            </BlockState>
          </Card>
        )}
      </section>

      {/* ---------------- Davr ---------------- */}
      <div className="cab-sticky">
        <PeriodBar period={period} now={now} onChange={setPeriod} />
      </div>

      {!cash.unavailable && <PeriodSummary moves={moves.data ?? null} loading={moves.loading} error={moves.error} period={period} now={now} />}

      {!cash.unavailable && (
        <FlowSection moves={moves.data ?? null} loading={moves.loading} error={moves.error} period={period} now={now} onDay={(d) => setPeriod(dayPeriod(d))} />
      )}

      <Card className="cab-block cab-kassa-lists" padded={false}>
        <Tabs<Tab>
          label="Kassa bo'limlari"
          value={cash.unavailable ? 'chiqimlar' : tab}
          onChange={setTab}
          items={[
            ...(cash.unavailable ? [] : [{ id: 'jurnal' as const, label: 'Kassa jurnali', ...(moves.data ? { count: moves.data.length } : {}) }]),
            { id: 'chiqimlar' as const, label: 'Chiqimlar', ...(expenses.data ? { count: expenses.data.length } : {}) },
          ]}
        >
          {tab === 'jurnal' && !cash.unavailable ? (
            <BlockState loading={moves.loading} error={moves.error} rows={6}>
              {() => <MovesList moves={moves.data ?? []} period={period} now={now} />}
            </BlockState>
          ) : (
            <BlockState loading={expenses.loading} error={expenses.error} rows={6}>
              {() => (
                <ExpensesList
                  list={expenses.data ?? []}
                  period={period}
                  now={now}
                  lock={lock}
                  cashReady={cashReady}
                  onEdit={(e) => setExpenseState({ mode: 'edit', expense: e })}
                  onDelete={setDeleting}
                />
              )}
            </BlockState>
          )}
        </Tabs>
      </Card>

      <HandSheet
        row={liveRow(sheetFor)}
        open={sheetFor !== null}
        onClose={() => setSheetFor(null)}
        canAccept={canAccept}
        onAccept={(r) => {
          // Modal ustiga modal ochilmaydi (fokus, Esc va orqa fon bitta
          // oynaga tegishli bo'lsin): avval panel yopiladi va fokus xodim
          // nomiga qaytadi, keyingi kadrda oyna ochiladi — yopilganda
          // fokus yana o'sha nomga qaytadi.
          setSheetFor(null);
          requestAnimationFrame(() => setAcceptFor(r));
        }}
        now={now}
      />
      <AcceptDialog row={liveRow(acceptFor)} open={acceptFor !== null} onClose={() => setAcceptFor(null)} actions={actions} />
      <ManualDialog mode={manual} onClose={() => setManual(null)} kassa={kassa} actions={actions} />
      <ExpenseDialog
        state={expenseState}
        onClose={() => setExpenseState(null)}
        categories={categories.data ?? DEFAULT_CATEGORIES}
        cashReady={cashReady}
        kassa={kassa}
        actions={actions}
        now={now}
      />
      <DeleteExpenseDialog expense={deleting} onClose={() => setDeleting(null)} actions={actions} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Bo'laklar                                                           */
/* ------------------------------------------------------------------ */

/** Naqd va karta ulushi — bitta chiziq (2px tirqish bilan). */
function PairBar({ naqd, karta }: { naqd: number; karta: number }) {
  const a = Math.max(0, naqd);
  const b = Math.max(0, karta);
  if (a + b <= 0) return <div className="cab-split__bar" aria-hidden="true"><span className="is-empty" /></div>;
  return (
    <div className="cab-split__bar" aria-hidden="true">
      {a > 0 && <span style={{ flexGrow: a, background: 'var(--chart-1)' }} />}
      {b > 0 && <span style={{ flexGrow: b, background: 'var(--chart-3)' }} />}
    </div>
  );
}

export function HandBadges({ row, limit }: { row: HandRow; limit: number | null }) {
  return (
    <>
      {row.overLimit && limit !== null && <Badge tone="danger">Chegaradan oshdi</Badge>}
      {row.negative && <Badge tone="warning">Manfiy qoldiq</Badge>}
      {row.inactive && <Badge tone="neutral">Bloklangan</Badge>}
    </>
  );
}

function HandsTable({
  rows,
  canAccept,
  onAccept,
  onOpen,
  limit,
}: {
  rows: HandRow[];
  canAccept: boolean;
  onAccept: (r: HandRow) => void;
  onOpen: (r: HandRow) => void;
  limit: number | null;
}) {
  const columns = useMemo<Column<HandRow>[]>(
    () => [
      {
        key: 'name',
        header: 'Kimda',
        primary: true,
        cell: (h) => (
          <span className="cab-cell">
            <button type="button" className="cab-link is-start" onClick={() => onOpen(h)} aria-label={`${h.label} — qo'lidagi pul va harakatlar`}>
              {h.label}
            </button>
            <span className="cab-cell__badges">
              <HandBadges row={h} limit={limit} />
            </span>
          </span>
        ),
      },
      { key: 'naqd', header: 'Naqd', align: 'end', numeric: true, sortValue: (h) => h.money.naqd, cell: (h) => <span className={cx(h.money.naqd < 0 && 'cab-neg')}>{som(h.money.naqd)}</span> },
      { key: 'karta', header: 'Karta', align: 'end', numeric: true, sortValue: (h) => h.money.karta, cell: (h) => <span className={cx(h.money.karta < 0 && 'cab-neg')}>{som(h.money.karta)}</span> },
      { key: 'total', header: 'Jami', align: 'end', numeric: true, sortValue: (h) => h.total, cell: (h) => <b>{som(h.total)}</b> },
      {
        key: 'act',
        header: 'Amal',
        align: 'end',
        cell: (h) =>
          h.acceptable.naqd + h.acceptable.karta > 0 ? (
            <Button size="sm" variant="secondary" icon="download" disabled={!canAccept} onClick={() => onAccept(h)}>
              Qabul qilish
            </Button>
          ) : (
            <span className="cab-muted" title="Qabul qilinadigan (musbat) pul yo'q">—</span>
          ),
      },
    ],
    [canAccept, onAccept, onOpen, limit],
  );
  const table = useTable({ rows, columns, pageSize: 8, initialSort: { key: 'total', dir: 'desc' } });
  if (rows.length === 0) {
    return (
      <div className="cab-empty-ok">
        <Icon name="check" size={18} />
        <p>Hamma pul kassada — xodimlar qo'lida qabul qilinmagan pul yo'q.</p>
      </div>
    );
  }
  return (
    <DataTable
      caption="Xodimlar qo'lidagi pul"
      columns={columns}
      rows={table.slice?.rows ?? null}
      rowKey={(h) => h.employeeId}
      sort={table.sort}
      onSortChange={table.setSort}
      pagination={table.slice && rows.length > 8 ? { slice: table.slice, onPageChange: table.setPage } : undefined}
    />
  );
}

function PeriodSummary({ moves, loading, error, period, now }: { moves: CashMove[] | null; loading: boolean; error: string | null; period: Period; now: number }) {
  const s = useMemo(() => (moves ? cashSummary(moves) : null), [moves]);
  const tiles: { key: string; label: string; value: number | null; sub: string; tone?: 'pos' | 'neg' }[] = s
    ? [
        { key: 'in', label: 'Kassaga kirdi', value: s.inflow.naqd + s.inflow.karta, sub: `Naqd ${som(s.inflow.naqd)} · Karta ${som(s.inflow.karta)}`, tone: 'pos' },
        { key: 'out', label: 'Kassadan chiqdi', value: s.outflow.naqd + s.outflow.karta, sub: `Naqd ${som(s.outflow.naqd)} · Karta ${som(s.outflow.karta)}`, tone: 'neg' },
        {
          key: 'net',
          label: 'Sof o\'zgarish',
          value: s.inflow.naqd + s.inflow.karta - s.outflow.naqd - s.outflow.karta,
          sub: 'Kassa qoldig\'i shuncha o\'zgardi',
        },
        { key: 'collect', label: 'Xodimlar mijozdan oldi', value: s.collected.naqd + s.collected.karta, sub: 'Qabul qilingani — "kirdi"da' },
        { key: 'hand', label: 'Qo\'ldagi puldan chiqim', value: s.handSpent.naqd + s.handSpent.karta, sub: 'Topshiriladigan puldan sarflangan' },
      ]
    : [];
  return (
    <section className="cab-kassa-sum" aria-label={`${periodLabel(period, now)} — kassa xulosasi`}>
      {loading || !s ? (
        Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="cab-kassa-tile is-loading">
            <BlockState loading error={error} rows={2}>
              {() => null}
            </BlockState>
          </div>
        ))
      ) : (
        tiles.map((t) => (
          <div key={t.key} className="cab-kassa-tile">
            <span className="cab-kassa-tile__label">{t.label}</span>
            <b className={cx('cab-kassa-tile__value', t.key === 'net' && t.value !== null && t.value < 0 && 'cab-neg')}>{t.value === null ? '—' : som(t.value)}</b>
            <span className="cab-kassa-tile__sub">{t.sub}</span>
          </div>
        ))
      )}
    </section>
  );
}

/**
 * Davr oqimi: kunlik grafik (bir necha kun) yoki kirim/chiqim ustunlari
 * (bir kun) va tarkib. Kassaga pul kirmagan va chiqmagan davrda — ikki
 * bo'sh karta emas, bitta qisqa izoh.
 */
function FlowSection({
  moves,
  loading,
  error,
  period,
  now,
  onDay,
}: {
  moves: CashMove[] | null;
  loading: boolean;
  error: string | null;
  period: Period;
  now: number;
  onDay: (day: number) => void;
}) {
  const hasFlow = !!moves && moves.some((m) => moveGroup(m) === 'in' || moveGroup(m) === 'out');
  if (moves && !loading && !error && !hasFlow) {
    const collected = moves.filter((m) => m.kind === 'collect').reduce((s, m) => s + m.amount, 0);
    return (
      <div className="cab-kassa-quiet" role="status">
        <Icon name="info" size={18} />
        <p>
          <b>{periodLabel(period, now)}: kassaga pul kirmagan va chiqmagan.</b>{' '}
          {collected > 0
            ? `Xodimlar mijozlardan ${som(collected)} olgan — kassaga qabul qilinganda shu yerda ko'rinadi.`
            : 'Qabul qilingan pul, kirim va chiqimlar shu yerda ko\'rinadi.'}
        </p>
      </div>
    );
  }
  return (
    <div className="cab-kassa-grid">
      <ChartCard
        title="Kassa oqimi"
        description={
          <span className="cab-legend">
            <span><i className="is-bar" style={{ background: FLOW.inflow.color }} />{FLOW.inflow.label}</span>
            <span><i className="is-bar" style={{ background: FLOW.outflow.color }} />{FLOW.outflow.label}</span>
            {period.kind !== 'day' && <span className="cab-legend__hint">Kunni bosing — o'sha kun ochiladi</span>}
          </span>
        }
        status={loading ? 'loading' : error ? 'error' : 'ready'}
        {...(error ? { error } : {})}
        height={period.kind === 'day' ? 120 : 240}
      >
        {period.kind === 'day' ? <DayFlow moves={moves ?? []} /> : moves && <FlowChart points={flowSeries(moves, period, now)} now={now} onSelect={onDay} />}
      </ChartCard>
      <Card className="cab-block" title="Tarkib" description={`${periodLabel(period, now)} · kassaga nima kirdi va nimaga chiqdi`}>
        <BlockState loading={loading} error={error} rows={5}>
          {() => <Composition moves={moves ?? []} />}
        </BlockState>
      </Card>
    </div>
  );
}

/** Bitta kun: kirgan va chiqqan pul — ikki gorizontal ustun. */
function DayFlow({ moves }: { moves: CashMove[] }) {
  const s = cashSummary(moves);
  const inflow = s.inflow.naqd + s.inflow.karta;
  const outflow = s.outflow.naqd + s.outflow.karta;
  if (inflow === 0 && outflow === 0) {
    return <EmptyState icon="info" title="Bu kunda kassada pul harakati yo'q" compact />;
  }
  return (
    <RankBars
      rows={[
        { key: 'in', label: FLOW.inflow.label, value: inflow, color: FLOW.inflow.color, sub: `Naqd ${som(s.inflow.naqd)} · Karta ${som(s.inflow.karta)}` },
        { key: 'out', label: FLOW.outflow.label, value: outflow, color: FLOW.outflow.color, sub: `Naqd ${som(s.outflow.naqd)} · Karta ${som(s.outflow.karta)}` },
      ]}
    />
  );
}

function Composition({ moves }: { moves: CashMove[] }) {
  const c = useMemo(() => composition(moves), [moves]);
  if (c.inflow.length === 0 && c.outflow.length === 0) {
    return <EmptyState icon="info" title="Bu davrda kassaga pul kirmagan va chiqmagan" compact />;
  }
  return (
    <div className="cab-kassa-comp">
      {c.inflow.length > 0 && (
        <div>
          <h3 className="cab-kassa-comp__title">Kirdi</h3>
          <RankBars color={FLOW.inflow.color} rows={c.inflow.map((p) => ({ key: p.key, label: p.label, value: p.value, sub: count(p.count) }))} />
        </div>
      )}
      {c.outflow.length > 0 && (
        <div>
          <h3 className="cab-kassa-comp__title">Chiqdi</h3>
          <RankBars color={FLOW.outflow.color} rows={c.outflow.map((p) => ({ key: p.key, label: p.label, value: p.value, sub: count(p.count) }))} />
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Kassa jurnali                                                       */
/* ------------------------------------------------------------------ */

function MoveAmount({ m }: { m: CashMove }) {
  const { value, onKassa } = moveEffect(m);
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return (
    <span className="cab-cell is-end">
      <b className={cx(!onKassa ? 'cab-muted' : value > 0 ? 'cab-pos' : 'cab-neg')}>
        {sign}
        {som(Math.abs(value)).replace(/^−/, '')}
      </b>
      {!onKassa && <span className="cab-cell__sub">{m.kind === 'collect' ? 'xodim qo\'lida' : 'xodim qo\'lidan'}</span>}
    </span>
  );
}

export function moveColumns(period: Period, now: number, withEmployee = true): Column<CashMove>[] {
  return [
    { key: 'at', header: 'Vaqt', sortValue: (m) => m.at, cell: (m) => when(m.at, period, now) },
    {
      key: 'kind',
      header: 'Harakat',
      primary: true,
      cell: (m) => (
        <span className="cab-cell">
          <b>{moveTitle(m)}</b>
          <span className="cab-cell__sub">
            {moveSub(m)}
          </span>
        </span>
      ),
    },
    ...(withEmployee
      ? [{ key: 'emp', header: 'Xodim', cell: (m: CashMove) => m.employeeName || <span className="cab-dash">—</span> }]
      : []),
    { key: 'by', header: 'Kim yozdi', hideOnMobile: true, cell: (m) => m.byName || '—' },
    { key: 'amount', header: 'Summa', align: 'end', numeric: true, sortValue: (m) => moveEffect(m).value, cell: (m) => <MoveAmount m={m} /> },
  ];
}

function MovesList({ moves, period, now }: { moves: CashMove[]; period: Period; now: number }) {
  const [group, setGroup] = useState<MoveGroup | 'all'>('all');
  const [query, setQuery] = useState('');
  const counts = useMemo(() => groupCounts(moves), [moves]);
  const rows = useMemo(
    () => moves.filter((m) => (group === 'all' || moveGroup(m) === group) && matchesMove(m, query)),
    [moves, group, query],
  );
  const columns = useMemo(() => moveColumns(period, now), [period, now]);
  const table = useTable({ rows, columns, pageSize: PAGE, initialSort: { key: 'at', dir: 'desc' } });
  if (moves.length === 0) {
    return <EmptyState icon="info" title="Bu davrda kassada harakat bo'lmagan" description="To'lovlar, qabul qilingan pul, kirim va chiqimlar shu yerda ko'rinadi." compact />;
  }
  return (
    <div className="cab-list cab-kassa-list cab-moves">
      <div className="cab-list__tools">
        <ChipGroup
          label="Harakat turi bo'yicha"
          value={group}
          onChange={setGroup}
          options={[
            { id: 'all', label: 'Hammasi', count: counts.all },
            ...(['in', 'out', 'collect', 'hand'] as const).filter((g) => counts[g] > 0).map((g) => ({ id: g, label: MOVE_GROUP_LABEL[g], count: counts[g] })),
          ]}
        />
        <SearchInput value={query} onChange={setQuery} placeholder="Xodim, izoh, № buyurtma…" aria-label="Jurnaldan qidirish" />
      </div>
      <DataTable
        caption="Kassa jurnali"
        columns={columns}
        rows={table.slice?.rows ?? null}
        rowKey={(m) => m.id}
        sort={table.sort}
        onSortChange={table.setSort}
        pagination={table.slice ? { slice: table.slice, onPageChange: table.setPage } : undefined}
        empty={<EmptyState icon="search" title="Mos yozuv topilmadi" description="Filtrni yoki qidiruvni o'zgartiring." compact />}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Chiqimlar                                                           */
/* ------------------------------------------------------------------ */

function ExpensesList({
  list,
  period,
  now,
  lock,
  cashReady,
  onEdit,
  onDelete,
}: {
  list: Expense[];
  period: Period;
  now: number;
  lock: string | null;
  cashReady: boolean;
  onEdit: (e: Expense) => void;
  onDelete: (e: Expense) => void;
}) {
  const [source, setSource] = useState<SourceKey | 'all'>('all');
  const [query, setQuery] = useState('');
  const totals = useMemo(() => sourceTotals(list), [list]);
  const rows = useMemo(
    () => list.filter((e) => (source === 'all' || sourceKey(e) === source) && matchesExpense(e, query)),
    [list, source, query],
  );
  const columns = useMemo<Column<Expense>[]>(
    () => [
      {
        key: 'title',
        header: 'Chiqim',
        primary: true,
        cell: (x) => (
          <span className="cab-cell">
            <b>{x.title || 'Nomsiz'}</b>
            {expenseSub(x) && <span className="cab-cell__sub">{expenseSub(x)}</span>}
          </span>
        ),
      },
      {
        key: 'source',
        header: 'Qaysi puldan',
        cell: (x) => (
          <span className="cab-cell">
            <span>{SOURCE_LABEL[sourceKey(x)]}{x.method ? ` · ${x.method === 'karta' ? 'karta' : 'naqd'}` : ''}</span>
            {x.source && x.source !== 'kassa' && x.employeeName && <span className="cab-cell__sub">{x.employeeName}</span>}
          </span>
        ),
      },
      { key: 'by', header: 'Yozdi', hideOnMobile: true, cell: (x) => x.createdByName || '—' },
      { key: 'at', header: 'Sana', sortValue: (x) => x.spentAt, cell: (x) => when(x.spentAt, period, now) },
      { key: 'amount', header: 'Summa', align: 'end', numeric: true, sortValue: (x) => x.amount, cell: (x) => <b>{som(x.amount)}</b> },
    ],
    [period, now],
  );
  const table = useTable({ rows, columns, pageSize: PAGE, initialSort: { key: 'at', dir: 'desc' } });
  if (list.length === 0) {
    return <EmptyState icon="info" title="Bu davrda chiqim yozilmagan" description="Ilovada yoki shu yerda yozilgan xarajatlar ko'rinadi." compact />;
  }
  return (
    <div className="cab-list cab-kassa-list">
      <div className="cab-sources">
        {(['kassa', 'hand', 'personal', 'unknown'] as const)
          .filter((k) => k === 'kassa' || k === 'hand' || totals[k].count > 0)
          .map((k) => (
            <div key={k} className={cx('cab-sources__item', k === 'hand' && totals.hand.amount > 0 && 'is-accent')}>
              <span className="cab-sources__label">{SOURCE_LABEL[k]}</span>
              <span className="cab-sources__value">{som(totals[k].amount)}</span>
              <span className="cab-sources__sub">{count(totals[k].count)}</span>
            </div>
          ))}
      </div>
      <div className="cab-list__tools">
        <ChipGroup
          label="Pul manbai bo'yicha"
          value={source}
          onChange={setSource}
          options={[
            { id: 'all', label: 'Hammasi', count: list.length },
            ...(['kassa', 'hand', 'personal', 'unknown'] as const).filter((k) => totals[k].count > 0).map((k) => ({ id: k, label: SOURCE_LABEL[k], count: totals[k].count })),
          ]}
        />
        <SearchInput value={query} onChange={setQuery} placeholder="Nomi, turkum, xodim…" aria-label="Chiqimlardan qidirish" />
      </div>
      <DataTable
        caption="Chiqimlar"
        columns={columns}
        rows={table.slice?.rows ?? null}
        rowKey={(x) => x.id}
        sort={table.sort}
        onSortChange={table.setSort}
        pagination={table.slice ? { slice: table.slice, onPageChange: table.setPage } : undefined}
        rowActions={(x) => {
          const allowed = lock === null && canChangeExpense(x, cashReady);
          return [
            { id: 'edit', label: 'Tahrirlash', icon: 'edit', onSelect: () => onEdit(x), disabled: !allowed },
            { id: 'delete', label: 'O\'chirish', icon: 'trash', tone: 'danger', onSelect: () => onDelete(x), disabled: !allowed },
          ];
        }}
        empty={<EmptyState icon="search" title="Mos chiqim topilmadi" description="Filtrni yoki qidiruvni o'zgartiring." compact />}
      />
      {!cashReady && list.some((x) => x.cash) && (
        <p className="cab-list__note">Kassa jurnaliga yozilgan chiqimlar kassa ochilgach tahrirlanadi — aks holda pul joyiga qaytmay qoladi.</p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Bir xodim qo'lidagi pul                                             */
/* ------------------------------------------------------------------ */

function HandSheet({
  row,
  open,
  onClose,
  canAccept,
  onAccept,
  now,
}: {
  row: HandRow | null;
  open: boolean;
  onClose: () => void;
  canAccept: boolean;
  onAccept: (r: HandRow) => void;
  now: number;
}) {
  const moves = useEmployeeMoves(open && row ? row.employeeId : null);
  const period = useMemo(() => dayPeriod(dayStartOf(now)), [now]);
  const columns = useMemo(() => moveColumns({ ...period, kind: 'range' }, now, false), [period, now]);
  const table = useTable({ rows: moves.data ?? null, columns, pageSize: PAGE, initialSort: { key: 'at', dir: 'desc' } });
  if (!row) return null;
  const acceptable = row.acceptable.naqd + row.acceptable.karta;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={row.label}
      subtitle="Qo'lidagi pul va oxirgi harakatlar"
      actions={
        acceptable > 0 ? (
          <Button size="sm" icon="download" disabled={!canAccept} onClick={() => onAccept(row)}>
            Qabul qilish
          </Button>
        ) : undefined
      }
    >
      <div className="cab-list cab-moves">
        <div className="cab-sources">
          <div className="cab-sources__item">
            <span className="cab-sources__label">Naqd</span>
            <span className={cx('cab-sources__value', row.money.naqd < 0 && 'cab-neg')}>{som(row.money.naqd)}</span>
          </div>
          <div className="cab-sources__item">
            <span className="cab-sources__label">Karta</span>
            <span className={cx('cab-sources__value', row.money.karta < 0 && 'cab-neg')}>{som(row.money.karta)}</span>
          </div>
          <div className="cab-sources__item is-accent">
            <span className="cab-sources__label">Jami qo'lida</span>
            <span className="cab-sources__value">{som(row.total)}</span>
          </div>
        </div>
        {row.overLimit && <Alert tone="danger">Qo'ldagi pul chegarasidan oshgan — kassaga topshirishi kerak.</Alert>}
        {row.negative && (
          <Alert tone="warning">Qo'lidagi puldan ko'proq chiqim qilgan — manfiy qoldiq keyingi to'lovlardan qoplanadi.</Alert>
        )}
        <BlockState loading={moves.loading} error={moves.error} unavailable={moves.unavailable} rows={6}>
          {() => (
            <>
              <DataTable
                caption={`${row.label} — harakatlar`}
                columns={columns}
                rows={table.slice?.rows ?? null}
                rowKey={(m) => m.id}
                sort={table.sort}
                onSortChange={table.setSort}
                pagination={table.slice ? { slice: table.slice, onPageChange: table.setPage } : undefined}
                empty={<EmptyState icon="info" title="Harakat yo'q" compact />}
              />
              {(moves.data?.length ?? 0) >= EMPLOYEE_MOVES_LIMIT && (
                <p className="cab-list__note">Oxirgi {EMPLOYEE_MOVES_LIMIT} ta harakat ko'rsatildi. Eskilarini — kassa jurnalida davr tanlab.</p>
              )}
            </>
          )}
        </BlockState>
      </div>
    </Sheet>
  );
}

