import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import {
  Alert,
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  ChipGroup,
  type Column,
  DataTable,
  EmptyState,
  type MenuItem,
  SearchInput,
  useTable,
} from '@/components/ui';
import { cx } from '@/components/ui/logic';
import { useCash } from '@/lib/cabinet/data/queries';
import { useCabinetData } from '@/lib/cabinet/data/store';
import { compact, count, num, som } from '@/lib/cabinet/format';
import { activePieces, type PieceKind, PIECE_KINDS } from '@/lib/cabinet/model';
import {
  dailyPieceSeries,
  DEPARTMENT_LABEL,
  type DepartmentKey,
  isPayrollMonth,
  listAmount,
  type MonthPayroll,
  payrollDepartments,
  payrollTotals,
  payStatus,
  type PayStatus,
  todayRanking,
} from '@/lib/cabinet/payroll';
import { payLabel } from '@/lib/cabinet/staff';
import { workLines } from '@/lib/cabinet/tally';
import { dayKeyOf, dayStartOf, periodDayStarts, ymdOf } from '@/lib/cabinet/time';
import { useOwnerAuth } from '@/lib/owner-auth';

import { KpiCard } from '../home/Hero';
import { BlockState, Empty, Money } from '../home/parts';
import { DOC_BACK_STATE, reportsHref } from '../reports/link';
import { useMonthParam, usePayrollActions } from './actions';
import { usePayrollMonth } from './data';
import { CloseMonthDialog, monthTitle, PaymentDialog } from './dialogs';
import { MonthSwitcher } from './MonthSwitcher';
import { Composition, Hint, PaidCell, PaidMeter, STATUS_META, StatusBadge } from './parts';
import { PayChart, PayLegend } from './PayChart';

const PAGE = 10;
const TODAY_TOP = 6;

type StatusFilter = 'all' | PayStatus;
const STATUS_FILTERS: StatusFilter[] = ['all', 'due', 'settled', 'over', 'closed', 'unset'];
type DeptFilter = 'all' | DepartmentKey;

interface Row {
  r: MonthPayroll;
  id: string;
  name: string;
  dept: DepartmentKey;
  roles: string[];
  status: PayStatus;
  active: boolean;
  amount: number;
}

const UNAVAILABLE = 'Maosh bo\'limi bazada hali ochilmagan — yangi qoidalar joylangach ishlaydi.';

/**
 * Maosh — oy bo'yicha har bir xodimning hisobi (ilovadagi "Maosh"
 * sahifasi bilan AYNAN bir xil hisob).
 *
 *  * Tepada: hisoblangan, berilgan, qoldiq va oyni yopish holati;
 *  * tarkib (qat'iy, ishbayi, bonus, jarima) va to'lov chizig'i;
 *  * bo'limlar bo'yicha xarajat, kunlik ishbayi grafigi, bugun kim ishladi;
 *  * xodimlar jadvali — filtr, qidiruv, sahifalash; qatordan to'g'ridan
 *    avans, oylik va oyni yopish.
 */
export function PayrollPage() {
  const { profile } = useOwnerAuth();
  const { store } = useCabinetData();
  const navigate = useNavigate();
  const { now, month, current, setMonth, params, setParams, monthSearch } = useMonthParam();
  const data = usePayrollMonth(month);
  const actions = usePayrollActions();
  const cash = useCash();
  const kassa = cash.data?.kassa ?? null;

  const isCurrent = month === current;
  const erpMonth = isPayrollMonth(month);
  const today = dayStartOf(now);
  const toEmployee = useCallback((id: string) => `/kabinet/maosh/${encodeURIComponent(id)}${monthSearch}`, [monthSearch]);

  // Qatorlar
  const departments = useMemo(() => payrollDepartments(data.rows, data.employees), [data.rows, data.employees]);
  const rows = useMemo<Row[]>(() => {
    const active = new Map(data.employees.map((e) => [e.id, e.active]));
    const out: Row[] = [];
    for (const d of departments) {
      for (const r of d.rows) {
        out.push({
          r,
          id: r.employeeId,
          name: r.name || 'Xodim',
          dept: d.key,
          roles: d.roles.get(r.employeeId) ?? [],
          status: payStatus(r),
          active: active.get(r.employeeId) ?? false,
          amount: listAmount(r),
        });
      }
    }
    // Ilovadagi tartib: ko'p hisoblangan tepada (bo'limdan qat'i nazar).
    const order = new Map(data.rows.map((r, i) => [r.employeeId, i]));
    return out.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  }, [departments, data.rows, data.employees]);
  const totals = useMemo(() => payrollTotals(data.rows), [data.rows]);

  // Filtrlar URL'da — xodim sahifasidan qaytganda saqlanadi.
  const rawStatus = params.get('holat') as StatusFilter | null;
  const status: StatusFilter = rawStatus && STATUS_FILTERS.includes(rawStatus) ? rawStatus : 'all';
  const rawDept = params.get('bolim') as DeptFilter | null;
  const dept: DeptFilter = rawDept && (rawDept === 'all' || rawDept in DEPARTMENT_LABEL) ? rawDept : 'all';
  const query = params.get('q') ?? '';
  const setParam = useCallback(
    (key: 'holat' | 'bolim' | 'q', value: string) => {
      const next = new URLSearchParams(params);
      if (value) next.set(key, value);
      else next.delete(key);
      setParams(next, { replace: true });
    },
    [params, setParams],
  );

  const statusCounts = useMemo(() => {
    const c: Record<StatusFilter, number> = { all: 0, due: 0, settled: 0, over: 0, closed: 0, unset: 0 };
    for (const r of rows) {
      if (dept !== 'all' && r.dept !== dept) continue;
      c.all++;
      c[r.status]++;
    }
    return c;
  }, [rows, dept]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/[ʻʼ'`‘’]/g, '');
    return rows.filter((row) => {
      if (dept !== 'all' && row.dept !== dept) return false;
      if (status !== 'all' && row.status !== status) return false;
      if (!q) return true;
      const hay = `${row.name} ${DEPARTMENT_LABEL[row.dept]} ${row.roles.join(' ')}`.toLowerCase().replace(/[ʻʼ'`‘’]/g, '');
      return hay.includes(q);
    });
  }, [rows, dept, status, query]);

  // Ko'rsatkichlar
  const target = rows.filter((x) => x.active && x.r.configured);
  const closedCount = target.filter((x) => x.r.closed).length;
  const dueRows = rows.filter((x) => x.status === 'due');
  const overRows = rows.filter((x) => x.status === 'over');
  // Hali beriladigan pul — faqat qoldig'i bor xodimlar bo'yicha (ortiqcha
  // berilgani boshqaning qoldig'ini "yopmaydi"; yopilgan oy hisobga kirmaydi).
  const dueSum = dueRows.reduce((a, x) => a + x.r.remaining, 0);
  const overSum = overRows.reduce((a, x) => a - x.r.remaining, 0);
  const onlyOver = dueRows.length === 0 && overRows.length > 0;
  const unset = rows.filter((x) => x.status === 'unset' && x.active).length;

  // Kunlik ishbayi
  const dayStarts = useMemo(() => periodDayStarts(data.period), [data.period]);
  const ids = useMemo(() => new Set(data.rows.map((r) => r.employeeId)), [data.rows]);
  const series = useMemo(
    () => dailyPieceSeries({ days: data.days, dayStarts, today, ids, staff: data.staff, dayKey: dayKeyOf }),
    [data.days, dayStarts, today, ids, data.staff],
  );
  const chartKinds = useMemo<PieceKind[]>(() => {
    const used = new Set<PieceKind>();
    for (const r of data.rows) if (r.pay) for (const k of activePieces(r.pay)) used.add(k);
    return PIECE_KINDS.filter((k) => used.has(k));
  }, [data.rows]);
  const piecePeak = series.reduce((best, p) => (p.total > best.total ? p : best), { day: 0, total: 0 } as { day: number; total: number });

  // Bugun
  const ranking = useMemo(
    () => (isCurrent ? todayRanking(data.days.get(dayKeyOf(now)) ?? new Map(), data.employees, data.staff) : []),
    [isCurrent, data.days, data.employees, data.staff, now],
  );
  const [allToday, setAllToday] = useState(false);

  // Dialoglar
  const [dialog, setDialog] = useState<{ type: 'advance' | 'salary' | 'close'; id: string } | null>(null);
  const dialogRow = dialog ? (data.rows.find((r) => r.employeeId === dialog.id) ?? null) : null;
  const canPay = (r: MonthPayroll) => actions.lock === null && r.configured && !r.closed && actions.cash !== 'unknown';
  const canErp = (r: MonthPayroll) => canPay(r) && actions.cash === 'ready' && erpMonth;

  const columns = useMemo<Column<Row>[]>(
    () => [
      {
        key: 'name',
        header: 'Xodim',
        primary: true,
        sortValue: (x) => x.name,
        cell: (x) => (
          <span className="cab-member">
            <Avatar name={x.name} size={36} />
            <span className="cab-member__text">
              <Link className="cab-member__name" to={toEmployee(x.id)}>
                {x.name}
              </Link>
              <span className="cab-member__role">
                {DEPARTMENT_LABEL[x.dept]} · {x.r.pay ? payLabel(x.r.pay, compact) : 'maosh turi yo\'q'}
              </span>
              <span className="cab-cell__badges">
                {!x.active && (
                  <Badge tone="danger" icon="ban">
                    Bloklangan
                  </Badge>
                )}
                {x.roles.map((role) => (
                  <Badge key={role}>{role}</Badge>
                ))}
              </span>
            </span>
          </span>
        ),
      },
      {
        key: 'accrued',
        header: 'Hisoblangan',
        align: 'end',
        numeric: true,
        sortValue: (x) => x.amount,
        cell: (x) =>
          x.r.configured ? (
            <span className={cx('cab-cell', x.r.accrued < 0 && 'cab-neg')}>
              <b>{som(x.r.accrued)}</b>
              {x.r.piece !== 0 && x.r.fixed !== 0 && <span className="cab-cell__sub">ishbayi {som(x.r.piece)}</span>}
            </span>
          ) : (
            <span className="cab-cell cab-muted" title="Maosh turi belgilanmagan — barcha ish turlari bo'yicha taxminiy">
              <span>{som(x.amount)}</span>
              <span className="cab-cell__sub">taxminiy</span>
            </span>
          ),
      },
      { key: 'paid', header: 'Berilgan', align: 'end', numeric: true, sortValue: (x) => x.r.paid, cell: (x) => <PaidCell r={x.r} /> },
      {
        key: 'remaining',
        header: 'Qoldiq',
        align: 'end',
        numeric: true,
        sortValue: (x) => (x.r.configured ? x.r.remaining : -Infinity),
        cell: (x) => {
          if (!x.r.configured) return <span className="cab-muted">—</span>;
          const v = x.r.remaining;
          if (Math.abs(v) < 0.5) return <span className="cab-muted">0</span>;
          return <b className={v < 0 ? 'cab-neg' : 'cab-due'}>{v < 0 ? `−${som(-v)}` : som(v)}</b>;
        },
      },
      { key: 'status', header: 'Holat', sortValue: (x) => STATUS_FILTERS.indexOf(x.status), cell: (x) => <StatusBadge status={x.status} /> },
    ],
    [toEmployee],
  );

  const table = useTable({ rows: data.loading ? null : visible, columns, pageSize: PAGE });
  const setPage = table.setPage;
  useEffect(() => setPage(1), [status, dept, query, month]); // eslint-disable-line react-hooks/exhaustive-deps

  const menu = useCallback(
    (x: Row): MenuItem[] => {
      const items: MenuItem[] = [{ id: 'open', label: 'Hisobni ochish', icon: 'arrow-right', onSelect: () => navigate(toEmployee(x.id)) }];
      if (x.r.configured && !x.r.closed) {
        items.push(
          { id: 'advance', label: 'Avans berish', icon: 'wallet', disabled: !canPay(x.r), onSelect: () => setDialog({ type: 'advance', id: x.id }) },
          { id: 'salary', label: 'Oylik to\'lash', icon: 'money', disabled: !canPay(x.r), onSelect: () => setDialog({ type: 'salary', id: x.id }) },
        );
        if (erpMonth && actions.cash !== 'off') {
          items.push({ id: 'close', label: 'Oyni yopish', icon: 'verified', disabled: !canErp(x.r), onSelect: () => setDialog({ type: 'close', id: x.id }) });
        }
      }
      if (!x.r.configured) {
        items.push({ id: 'pay', label: 'Maosh turini belgilash', icon: 'settings', onSelect: () => navigate(`/kabinet/xodimlar/${encodeURIComponent(x.id)}`) });
      }
      items.push({ id: 'staff', label: 'Xodim kartasi', icon: 'people', onSelect: () => navigate(`/kabinet/xodimlar/${encodeURIComponent(x.id)}`) });
      return items;
    },
    // canPay/canErp — shu render qiymatlari.
    [navigate, toEmployee, erpMonth, actions.cash, actions.lock], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const deptOptions = useMemo(() => {
    const counts = new Map<DepartmentKey, number>();
    for (const r of rows) counts.set(r.dept, (counts.get(r.dept) ?? 0) + 1);
    return [
      { id: 'all' as DeptFilter, label: 'Barcha bo\'limlar', count: rows.length },
      ...departments.map((d) => ({ id: d.key as DeptFilter, label: d.title, count: counts.get(d.key) ?? 0 })),
    ];
  }, [rows, departments]);

  const title = monthTitle(month);
  const showTools = rows.length > 0;
  const loading = data.loading;
  const blockError = data.error;

  return (
    <div className="cab-home cab-pay-page">
      <header className="cab-home__head cab-pay-head">
        <div>
          <p className="cab-home__eyebrow">{profile?.name ?? 'Biznes'}</p>
          <h1 className="cab-home__title">Maosh</h1>
          <p className="cab-home__sub">Har bir xodimning oylik hisobi · ilovadagi maosh hisobi bilan bir xil</p>
        </div>
        <div className="cab-pay-head__end">
          <MonthSwitcher month={month} current={current} onChange={setMonth} closed={data.green} />
          <ButtonLink variant="outline" icon="download" to={reportsHref({ oy: month }, 'maosh')} state={DOC_BACK_STATE}>
            Hisobot
          </ButtonLink>
        </div>
      </header>

      {actions.lock && rows.length > 0 && (
        <Alert tone="warning" title="Hozir to'lov yozib bo'lmaydi">
          {actions.lock}
        </Alert>
      )}
      {blockError && (
        <Alert
          tone="danger"
          title="Maosh ma'lumotini o'qib bo'lmadi"
          action={
            <Button variant="outline" size="sm" icon="refresh" onClick={() => store.retryFailed()}>
              Qayta urinish
            </Button>
          }
        >
          {blockError}
        </Alert>
      )}
      {data.ratesUnset && !data.unavailable && (
        <Alert tone="warning" title="Ishbayi narxlari kiritilmagan">
          Ilovada Maosh → «Maosh sozlamasi»da har bir xizmat uchun yuvish va qadoqlash narxini, dastavchik va dispetcher ulushini kiriting —
          shundan keyingi ish ishbayiga yoziladi.
        </Alert>
      )}
      {!data.unavailable && !erpMonth && (
        <Alert tone="info" title="Maosh hisobi 2026-yil dekabrdan boshlangan">
          Bu oyda bonus, jarima va oyni yopish yo'q — faqat ish va berilgan avans/oylik yozuvlari ko'rinadi.
        </Alert>
      )}
      {!data.unavailable && erpMonth && (data.extras.off || actions.cash === 'off') && (
        <Alert tone="info" title="Kassa va maosh qoidalari hali to'liq joylanmagan">
          Avans va oylik yoziladi, lekin kassadan chiqim bo'lmaydi. Bonus, jarima va oyni yopish — yangi baza qoidalari joylangach.
        </Alert>
      )}

      {data.unavailable ? (
        <Card className="cab-block">
          <BlockState loading={false} error={null} unavailable unavailableText={UNAVAILABLE}>
            {() => null}
          </BlockState>
        </Card>
      ) : (
        <>
          <section className="cab-kpis cab-staff-kpis" aria-label="Oy ko'rsatkichlari">
            <KpiCard
              label={`${title}: hisoblangan`}
              icon="wallet"
              tone="piece"
              loading={loading}
              error={blockError}
              value={<Money value={totals.accrued} size="lg" />}
              foot={
                rows.length === 0
                  ? 'Xodim yo\'q'
                  : `${count(rows.filter((x) => x.r.configured).length, 'ta xodim')}${isCurrent ? ' · bugungacha' : ''}${unset > 0 ? ` · ${unset} tasi sozlanmagan` : ''}`
              }
            />
            <KpiCard
              label="Berilgan"
              icon="money"
              tone="done"
              loading={loading}
              error={blockError}
              value={<Money value={totals.paid} size="lg" />}
              foot={totals.paid === 0 ? 'Bu oy hisobidan hali to\'lov yo\'q' : `Avans ${compact(totals.advances)} · Oylik ${compact(totals.salaryPaid)}`}
            />
            <KpiCard
              label={onlyOver ? 'Ortiqcha berilgan' : 'Qoldiq — beriladi'}
              icon="clock"
              tone={onlyOver ? 'debt' : 'income'}
              loading={loading}
              error={blockError}
              value={<Money value={onlyOver ? overSum : dueSum} size="lg" />}
              foot={
                onlyOver
                  ? `${count(overRows.length, 'ta xodimga')} hisobdan ko'p berilgan`
                  : [
                      dueRows.length > 0
                        ? `${count(dueRows.length, 'ta xodimga')} beriladi`
                        : rows.some((x) => x.r.configured && !x.r.closed)
                          ? 'Hammaga hisob bo\'yicha berilgan'
                          : 'Beriladigan qoldiq yo\'q',
                      overSum >= 0.5 ? `ortiqcha ${compact(overSum)}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
              }
            />
            <KpiCard
              label="Oy yopildi"
              icon="verified"
              tone="sales"
              loading={loading}
              error={blockError}
              value={
                <span className="cab-kpi__count">
                  {num(closedCount)}
                  <small> / {num(target.length)}</small>
                </span>
              }
              foot={
                target.length === 0
                  ? 'Maoshi sozlangan faol xodim yo\'q'
                  : closedCount === target.length
                    ? 'Oy to\'liq yopilgan — kalendarda yashil'
                    : !erpMonth
                      ? 'Bu oy yopilmaydi'
                      : `${target.length - closedCount} tasi ochiq`
              }
            />
          </section>

          <div className="cab-pay-grid">
            <Card title="Oy hisobi" description={`${title} · nimadan yig'ildi va qanchasi berildi`} className="cab-block">
              <BlockState loading={loading} error={blockError} rows={5}>
                {() =>
                  rows.length === 0 ? (
                    <Empty icon="people">Bu oyda hisob yo'q — faol xodim qo'shilgach shu yerda ko'rinadi.</Empty>
                  ) : (
                    <div className="cab-pay-summary">
                      <Composition t={totals} />
                      <PaidMeter accrued={totals.accrued} advances={totals.advances} salary={totals.salaryPaid} split={{ due: dueSum, over: overSum }} />
                    </div>
                  )
                }
              </BlockState>
            </Card>

            <Card title="Bo'limlar bo'yicha" description="Har bir bo'lim xodimlariga hisoblangan maosh" className="cab-block">
              <BlockState loading={loading} error={blockError} rows={5}>
                {() =>
                  departments.length === 0 ? (
                    <Empty icon="people">Xodim yo'q.</Empty>
                  ) : (
                    <DeptBars
                      departments={departments.map((d) => ({
                        key: d.key,
                        title: d.title,
                        people: d.rows.length,
                        amount: d.rows.reduce((s, r) => s + listAmount(r), 0),
                      }))}
                      active={dept}
                      onPick={(k) => {
                        setParam('bolim', k === dept ? '' : k);
                        requestAnimationFrame(() => document.querySelector('.cab-pay-table')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
                      }}
                    />
                  )
                }
              </BlockState>
            </Card>
          </div>

          <div className={cx('cab-pay-grid', isCurrent && 'is-wide')}>
            <Card
              title="Kunlik ishbayi"
              description={
                chartKinds.length > 0 ? (
                  <span className="cab-legend">
                    <PayLegend kinds={chartKinds} />
                  </span>
                ) : (
                  'Ish turlari bo\'yicha, so\'mda'
                )
              }
              className="cab-block"
            >
              <BlockState loading={loading} error={blockError} rows={6}>
                {() =>
                  chartKinds.length === 0 ? (
                    <Empty icon="chart">Ishbayi oladigan xodim yo'q — hammasi qat'iy oylikda yoki maosh turi belgilanmagan.</Empty>
                  ) : (
                    <>
                      <PayChart points={series} now={now} kinds={chartKinds} />
                      <p className="cab-list__note">
                        {totals.piece === 0
                          ? 'Bu oyda hali ishbayi yozilmagan.'
                          : `Oy bo'yicha ishbayi: ${som(totals.piece)}${piecePeak.total > 0 ? ` · eng ko'p — ${ymdOf(piecePeak.day).d}-kuni (${som(piecePeak.total)})` : ''}.`}
                      </p>
                    </>
                  )
                }
              </BlockState>
            </Card>

            {isCurrent && (
              <Card title="Bugun" description="Kim qancha ishlab topdi — jonli" className="cab-block">
                <BlockState loading={loading} error={blockError} rows={4}>
                  {() =>
                    ranking.length === 0 ? (
                      <Empty icon="clock">Xizmat yuvilib, qadoqlanib, topshirilganda bu yerda ko'rinadi.</Empty>
                    ) : (
                      <>
                        <ol className="cab-today">
                          {(allToday ? ranking : ranking.slice(0, TODAY_TOP)).map((t) => {
                            const lines = workLines(t.work, som);
                            return (
                              <li key={t.id}>
                                <Avatar name={t.name || 'Xodim'} size={32} />
                                <span className="cab-today__text">
                                  <Link to={toEmployee(t.id)} className="cab-today__name">
                                    {t.name || 'Xodim'}
                                  </Link>
                                  <span className="cab-today__sub">{lines.map((l) => `${l.label}: ${l.value}`).join(' · ')}</span>
                                </span>
                                <b className="cab-today__sum">{som(t.earned)}</b>
                              </li>
                            );
                          })}
                        </ol>
                        {ranking.length > TODAY_TOP && (
                          <button type="button" className="cab-more" onClick={() => setAllToday((v) => !v)}>
                            {allToday ? 'Qisqartirish' : `Yana ${ranking.length - TODAY_TOP} ta xodim`}
                          </button>
                        )}
                      </>
                    )
                  }
                </BlockState>
              </Card>
            )}
          </div>

          <Card
            title="Xodimlar hisobi"
            description={`${title} · ${count(rows.length, 'ta xodim')} · bosib batafsil ko'ring`}
            className="cab-block cab-team cab-pay-table"
          >
            {showTools && (
              <div className="cab-list__tools cab-pay-tools">
                {departments.length > 1 && (
                  <ChipGroup label="Bo'lim bo'yicha" value={dept} onChange={(v) => setParam('bolim', v === 'all' ? '' : v)} options={deptOptions} />
                )}
                <div className="cab-pay-tools__row">
                  <ChipGroup
                    label="Holat bo'yicha"
                    value={status}
                    onChange={(v) => setParam('holat', v === 'all' ? '' : v)}
                    options={STATUS_FILTERS.filter((f) => f === 'all' || statusCounts[f] > 0 || f === status).map((f) => ({
                      id: f,
                      label: f === 'all' ? 'Hammasi' : STATUS_META[f].label,
                      count: statusCounts[f],
                    }))}
                  />
                  <SearchInput value={query} onChange={(v) => setParam('q', v)} placeholder="Ism yoki bo'lim" aria-label="Xodimni qidirish" />
                </div>
              </div>
            )}
            <DataTable
              caption="Xodimlar hisobi"
              columns={columns}
              rows={table.slice?.rows ?? null}
              rowKey={(x) => x.id}
              sort={table.sort}
              onSortChange={table.setSort}
              rowActions={menu}
              rowActionsLabel={(x) => `${x.name} — amallar`}
              pagination={table.slice && visible.length > PAGE ? { slice: table.slice, onPageChange: table.setPage } : undefined}
              empty={
                rows.length === 0 ? (
                  <EmptyState
                    icon="people"
                    title="Bu oyda hisob yo'q"
                    description="Faol xodimlar va shu oyda ishi yoki to'lovi bor xodimlar shu yerda chiqadi."
                    action={
                      <Button variant="outline" icon="people" onClick={() => navigate('/kabinet/xodimlar')}>
                        Xodimlar
                      </Button>
                    }
                    compact
                  />
                ) : (
                  <EmptyState
                    icon="search"
                    title="Mos xodim topilmadi"
                    description={query ? `«${query}» bo'yicha hech kim yo'q.` : 'Bu filtrda xodim yo\'q.'}
                    action={
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const next = new URLSearchParams(params);
                          next.delete('holat');
                          next.delete('bolim');
                          next.delete('q');
                          setParams(next, { replace: true });
                        }}
                      >
                        Filtrni tozalash
                      </Button>
                    }
                    compact
                  />
                )
              }
            />
            {data.extras.error && <Hint icon="alert">Bonus/jarima yoki yopilgan oylarni o'qib bo'lmadi: {data.extras.error}</Hint>}
          </Card>
        </>
      )}

      <PaymentDialog
        kind={dialog && dialog.type !== 'close' ? dialog.type : null}
        row={dialog && dialog.type !== 'close' ? dialogRow : null}
        month={month}
        kassa={kassa}
        onClose={() => setDialog(null)}
        actions={actions}
      />
      <CloseMonthDialog
        open={dialog?.type === 'close' && dialogRow !== null}
        row={dialog?.type === 'close' ? dialogRow : null}
        month={month}
        current={current}
        kassa={kassa}
        onClose={() => setDialog(null)}
        actions={actions}
      />
    </div>
  );
}

/** Bo'limlar: gorizontal ustun — eng ko'p xarajatli bo'limga nisbatan. Bosilsa jadval shu bo'lim bilan. */
function DeptBars({
  departments,
  active,
  onPick,
}: {
  departments: { key: DepartmentKey; title: string; people: number; amount: number }[];
  active: DeptFilter;
  onPick: (k: DepartmentKey) => void;
}) {
  const max = Math.max(1, ...departments.map((d) => Math.abs(d.amount)));
  const total = departments.reduce((s, d) => s + d.amount, 0);
  return (
    <ul className="cab-dept">
      {departments.map((d) => (
        <li key={d.key}>
          <button type="button" className={cx('cab-dept__row', active === d.key && 'is-active')} aria-pressed={active === d.key} onClick={() => onPick(d.key)}>
            <span className="cab-dept__head">
              <span className="cab-dept__name">{d.title}</span>
              <span className="cab-dept__people">{count(d.people, 'kishi')}</span>
              <b className="cab-dept__sum">{som(d.amount)}</b>
            </span>
            <span className="cab-dept__track" aria-hidden="true">
              <span style={{ width: `${(Math.max(0, d.amount) / max) * 100}%` }} />
            </span>
            {total > 0 && <span className="cab-dept__share">{Math.round((Math.max(0, d.amount) / total) * 100)}%</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
