import { useCallback, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { Icon } from '@/components/Icon';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  ChartCard,
  DataTable,
  DropdownMenu,
  EmptyState,
  Skeleton,
  useTable,
} from '@/components/ui';
import { cx } from '@/components/ui/logic';
import {
  EMPLOYEE_MOVES_LIMIT,
  useCash,
  useEmployeeMoves,
  useEmployees,
  usePolicies,
  useStaff,
  useWorkDaysIn,
} from '@/lib/cabinet/data/queries';
import { useCabinetData } from '@/lib/cabinet/data/store';
import { compact, count, num, som } from '@/lib/cabinet/format';
import { handRows } from '@/lib/cabinet/kassa-view';
import { activePieces, DEFAULT_POLICIES, type Employee, fullName, overHandLimit, PIECE_KINDS, SECTIONS, type StaffPay, ZERO_PAIR } from '@/lib/cabinet/model';
import {
  earnedPiece,
  kindCounts,
  knownPermissions,
  PERMISSION_GROUPS,
  PERMISSION_META,
  PIECE_LABEL,
  payLabel,
  payLines,
  roleLabel,
  SALARY_META,
  SECTION_META,
  WORK_KIND_META,
  workSeries,
} from '@/lib/cabinet/staff';
import { tallyByEmployee } from '@/lib/cabinet/tally';
import { dayKeyOf, dayLabel, dayPeriod, periodLabel, rangePeriod, trendDays } from '@/lib/cabinet/time';
import { formatDay, formatTime } from '@/lib/dates';
import { formatPhone } from '@/lib/format';

import { KpiCard } from '../home/Hero';
import { BlockState, Empty, Money } from '../home/parts';
import { PeriodBar } from '../home/PeriodBar';
import { useKassaActions } from '../kassa/actions';
import { AcceptDialog } from '../kassa/dialogs';
import { moveColumns } from '../kassa/KassaPage';
import { useStaffActions, useStaffMeta } from './actions';
import { useEmployeeDialogs } from './dialogs';
import { LastActive, MemberBadges, usePeriodParams } from './parts';
import { KindLegend, WorkChart } from './WorkChart';

const MOVES_PAGE = 6;

/**
 * Xodim kartasi — bitta xodim haqida HAMMASI bir joyda: kim, qanday
 * vakolat bilan ishlaydi, tanlangan davrda nima qildi va qancha ishbayi
 * yig'di, qo'lida qancha pul bor (shu yerdan kassaga qabul qilinadi),
 * maosh turi. Barcha o'zgarishlar ilovadagi bilan bir xil yoziladi.
 */
export function EmployeePage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { ownerUid } = useCabinetData();
  const { now, today, period, setPeriod, periodSearch } = usePeriodParams();

  const employees = useEmployees();
  const cash = useCash();
  const staff = useStaff();
  const policies = usePolicies();
  // Grafik: bitta kun tanlansa — oxirgi 14 kun; aks holda davrning o'zi.
  const chartDays = useMemo(() => trendDays(period), [period]);
  const chartPeriod = useMemo(() => rangePeriod(chartDays[0]!, chartDays[chartDays.length - 1]!), [chartDays]);
  const work = useWorkDaysIn(chartPeriod);
  const moves = useEmployeeMoves(id || null);
  const meta = useStaffMeta();
  const actions = useStaffActions();
  const kassa = useKassaActions();

  const list = useMemo(() => employees.data ?? [], [employees.data]);
  const live = list.find((e) => e.id === id) ?? null;
  // O'chirilayotganda (yoki ochiq turganda o'chirilsa) — oxirgi ko'rinish qoladi.
  const lastSeen = useRef<Employee | null>(null);
  if (live) lastSeen.current = live;
  const [leaving, setLeaving] = useState(false);
  const employee = live ?? (leaving ? lastSeen.current : null);

  const staffMap = staff.unavailable || staff.error ? null : (staff.data ?? null);
  const pay = staffMap?.get(id);
  const policy = policies.data ?? DEFAULT_POLICIES;

  const tally = useMemo(
    () => (work.data ? tallyByEmployee(work.data, dayKeyOf(period.from), dayKeyOf(period.to)).get(id) : undefined),
    [work.data, period, id],
  );
  const w = tally && !tally.isEmpty ? tally : tally && tally.rewashFine > 0 ? tally : undefined;
  const earned = employee ? earnedPiece(employee, staff.loading ? undefined : staffMap === null ? null : pay, w) : null;
  const series = useMemo(
    () =>
      employee && work.data
        ? workSeries({
            days: work.data,
            employeeId: id,
            dayStarts: chartDays,
            today,
            earned: (x) => earnedPiece(employee, staffMap === null ? null : pay, x).amount,
            dayKey: dayKeyOf,
          })
        : null,
    [employee, work.data, id, chartDays, today, staffMap, pay],
  );

  const hand = cash.data?.hands.get(id)?.money ?? ZERO_PAIR;
  const handTotal = hand.naqd + hand.karta;
  const handRow = useMemo(
    () => (cash.data ? (handRows(cash.data, list, ownerUid, policy).find((h) => h.employeeId === id) ?? null) : null),
    [cash.data, list, ownerUid, policy, id],
  );
  const [accepting, setAccepting] = useState(false);
  const acceptable = handRow ? handRow.acceptable.naqd + handRow.acceptable.karta : 0;

  const listUrl = `/kabinet/xodimlar${periodSearch}`;
  const dialogs = useEmployeeDialogs({
    employees: list,
    staff: staffMap,
    hands: () => handTotal,
    actions,
    now,
    onPinChanged: meta.reload,
    onDeleting: (_, pending) => setLeaving(pending),
    onDeleted: () => navigate(listUrl, { replace: true }),
  });

  const selectDay = useCallback((day: number) => setPeriod(dayPeriod(day)), [setPeriod]);
  const moveCols = useMemo(() => moveColumns({ ...dayPeriod(today), kind: 'range' }, now, false), [today, now]);
  const moveTable = useTable({ rows: moves.data ?? null, columns: moveCols, pageSize: MOVES_PAGE, initialSort: { key: 'at', dir: 'desc' } });

  if (employees.loading) {
    return (
      <div className="cab-home cab-emp-page" aria-busy="true">
        <BackLink to={listUrl} />
        <div className="cab-emp-head">
          <Skeleton width={64} height={64} radius="50%" />
          <div className="cab-emp-head__main">
            <Skeleton width="40%" height={30} />
            <Skeleton width="60%" height={16} />
          </div>
        </div>
      </div>
    );
  }

  if (!employee) {
    return (
      <div className="cab-home cab-emp-page">
        <BackLink to={listUrl} />
        {employees.error ? (
          <Alert tone="danger" title="Xodimlar ro'yxatini o'qib bo'lmadi">
            {employees.error}
          </Alert>
        ) : (
          <EmptyState
            icon="people"
            title="Xodim topilmadi"
            description="U o'chirilgan bo'lishi mumkin (masalan, ilovada). Ish tarixi va kassa yozuvlari hisobotlarda saqlanib qoladi."
            action={
              <ButtonLink to={listUrl} variant="outline" icon="chevron-left">
                Xodimlar ro'yxati
              </ButtonLink>
            }
          />
        )}
      </div>
    );
  }

  const name = fullName(employee);
  const role = roleLabel(employee);
  const weak = meta.weak?.has(id) ?? false;
  const locked = employee.active && (employee.lockedUntil ?? 0) > now;
  const lastActive = meta.lastActive ? (meta.lastActive.has(id) ? meta.lastActive.get(id)! : null) : undefined;
  const lock = actions.lock !== null;
  const label = periodLabel(period, now);
  const counts = kindCounts(w);
  const total = counts.wash + counts.pack + counts.courier + counts.dispatch;
  const overLimit = overHandLimit(policy, handTotal);
  const lines = payLines(w, staffMap === null ? null : pay, earned?.counted ?? false, som);
  const seriesEmpty = !!series && series.every((p) => p.total === 0);
  const showEarned = !!earned?.counted && pay?.type !== 'fixed';

  return (
    <div className="cab-home cab-emp-page">
      <BackLink to={listUrl} />

      <header className="cab-emp-head">
        <Avatar name={name} size={64} />
        <div className="cab-emp-head__main">
          <h1 className="cab-home__title">{name}</h1>
          <p className="cab-emp-head__meta">
            <span className={cx(role.empty && 'cab-warn')}>{role.label}</span>
            {employee.phone && (
              <>
                <span aria-hidden="true">·</span>
                <a className="cab-link" href={`tel:+${employee.phone.replace(/\D/g, '')}`}>
                  {formatPhone(employee.phone)}
                </a>
              </>
            )}
          </p>
          <div className="cab-cell__badges">
            {employee.active && !locked && (
              <Badge tone="success" dot>
                Faol
              </Badge>
            )}
            <MemberBadges active={employee.active} weakPin={weak} noAccess={role.empty} lockedUntil={employee.lockedUntil} now={now} />
          </div>
          <p className="cab-emp-head__sub">
            {employee.createdAt > 0 && <>Qo'shilgan: {formatDay(employee.createdAt, now)} · </>}
            Oxirgi faollik: <LastActive at={lastActive} now={now} />
          </p>
        </div>
        <div className="cab-emp-head__actions" role="group" aria-label="Xodim amallari">
          <Button variant="outline" icon="shield" disabled={lock} onClick={() => dialogs.open('access', employee)}>
            Vakolatlar
          </Button>
          <Button variant="outline" icon="key" disabled={lock} onClick={() => dialogs.open('pin', employee)}>
            PIN-kod
          </Button>
          <DropdownMenu
            label="Boshqa amallar"
            items={[
              { id: 'name', label: 'Ismni tahrirlash', icon: 'edit', disabled: lock, onSelect: () => dialogs.open('name', employee) },
              { id: 'pay', label: 'Maosh turi', icon: 'money', disabled: lock || staffMap === null, onSelect: () => dialogs.open('pay', employee) },
              employee.active
                ? { id: 'block', label: 'Bloklash', icon: 'ban', disabled: lock, onSelect: () => dialogs.open('block', employee) }
                : { id: 'unblock', label: 'Faollashtirish', icon: 'unlock', disabled: lock, onSelect: () => void dialogs.unblock(employee) },
              { id: 'delete', label: 'O\'chirish', icon: 'trash', tone: 'danger', disabled: lock, onSelect: () => dialogs.open('delete', employee) },
            ]}
          />
        </div>
      </header>

      {actions.lock && (
        <Alert tone="warning" title="Hozir o'zgartirib bo'lmaydi">
          {actions.lock}
        </Alert>
      )}
      {!employee.active && (
        <Alert
          tone="danger"
          title="Xodim bloklangan"
          action={
            <Button size="sm" variant="outline" icon="unlock" disabled={lock} onClick={() => void dialogs.unblock(employee)}>
              Faollashtirish
            </Button>
          }
        >
          Tizimga kira olmaydi, ishbayisi hisobotlarda hisobga kirmaydi. Faollashtirilsa — hammasi qaytadi.
        </Alert>
      )}
      {locked && (
        <Alert
          tone="warning"
          title="Kirish vaqtincha yopiq"
          action={
            <Button size="sm" variant="outline" icon="key" disabled={lock} onClick={() => dialogs.open('pin', employee)}>
              Yangi PIN
            </Button>
          }
        >
          Ko'p marta xato PIN kiritilgan — {formatTime(employee.lockedUntil!)} gacha kira olmaydi. Yangi PIN berilsa, darhol ochiladi.
        </Alert>
      )}
      {/* Kirish yopiq bo'lsa — yuqoridagi ogohlantirish yetarli (ikkalasi ham "Yangi PIN"). */}
      {weak && !locked && employee.active && (
        <Alert
          tone="warning"
          title="Eski PIN-kod"
          action={
            <Button size="sm" variant="outline" icon="key" disabled={lock} onClick={() => dialogs.open('pin', employee)}>
              Yangi PIN
            </Button>
          }
        >
          8 xonadan qisqa PIN bilan kirmoqda. Xavfsizlik uchun 8–12 xonali yangi PIN bering.
        </Alert>
      )}
      {employee.active && role.empty && (
        <Alert
          tone="info"
          title="Vakolat berilmagan"
          action={
            <Button size="sm" variant="outline" icon="shield" disabled={lock} onClick={() => dialogs.open('access', employee)}>
              Vakolat berish
            </Button>
          }
        >
          Hech qanday bo'lim yoki vakolat yo'q — ilovada faqat o'z faoliyatini ko'radi.
        </Alert>
      )}

      <div className="cab-sticky">
        <PeriodBar period={period} now={now} onChange={setPeriod} />
      </div>

      <section className="cab-kpis cab-staff-kpis" aria-label={`${name} — ko'rsatkichlar`}>
        <KpiCard
          label={`${label}: ishi`}
          icon="activity"
          tone="done"
          loading={work.loading}
          error={work.error}
          value={work.unavailable ? <span className="cab-kpi__na">Ochilmagan</span> : <span className="cab-kpi__count">{count(total, 'ta ish')}</span>}
          foot={
            work.unavailable
              ? 'Ish hisobi qoidalari hali joylanmagan'
              : total === 0
                ? 'Bu davrda ish yozilmagan'
                : PIECE_KINDS.filter((k) => counts[k] > 0)
                    .map((k) => `${WORK_KIND_META[k].label} ${num(counts[k])}`)
                    .join(' · ')
          }
        />
        <KpiCard
          label={`${label}: ishbayi`}
          icon="chart"
          tone="piece"
          loading={work.loading || staff.loading}
          error={work.error ?? staff.error}
          value={
            staffMap === null || work.unavailable ? (
              <span className="cab-kpi__na">Ochilmagan</span>
            ) : earned?.counted ? (
              <Money value={earned.amount} size="lg" />
            ) : (
              <span className="cab-kpi__na">Hisoblanmaydi</span>
            )
          }
          foot={
            staffMap === null
              ? 'Maosh qoidalari hali joylanmagan'
              : !earned?.counted
                ? (earned?.note ?? '')
                : earned.fine > 0
                  ? `Jarima ayirildi: ${som(earned.fine)}`
                  : pay?.type === 'fixed'
                    ? 'Qat\'iy oylik — ishbayi yo\'q'
                    : 'Bosh sahifadagi «Ishbayi» bilan bir xil'
          }
        />
        <KpiCard
          label="Qo'lida (hozir)"
          icon="money"
          tone={overLimit ? 'debt' : 'income'}
          loading={cash.loading}
          error={cash.error}
          value={cash.unavailable ? <span className="cab-kpi__na">Ochilmagan</span> : <Money value={handTotal} size="lg" />}
          foot={
            cash.unavailable
              ? 'Kassa qoidalari hali joylanmagan'
              : Math.abs(handTotal) < 1
                ? 'Topshirilmagan pul yo\'q'
                : `Naqd ${compact(hand.naqd)} · Karta ${compact(hand.karta)}${overLimit ? ' · chegaradan oshgan' : ''}`
          }
        />
        <KpiCard
          label="Maosh turi"
          icon="card"
          tone="sales"
          loading={staff.loading}
          error={staff.error}
          onClick={lock || staffMap === null ? undefined : () => dialogs.open('pay', employee)}
          value={
            staffMap === null ? (
              <span className="cab-kpi__na">Ochilmagan</span>
            ) : (
              <span className="cab-kpi__text">{pay ? SALARY_META[pay.type].label : 'Belgilanmagan'}</span>
            )
          }
          foot={staffMap === null ? 'Maosh qoidalari hali joylanmagan' : pay ? payLabel(pay, som) : 'Belgilang — aks holda ishbayi hisoblanmaydi'}
        />
      </section>

      <ChartCard
        title="Kunlik ishi"
        description={
          series && !seriesEmpty ? (
            <span className="cab-legend">
              <KindLegend kinds={PIECE_KINDS.filter((k) => series.some((p) => p.counts[k] > 0))} />
              <span className="cab-legend__hint">Kunni bosing — o'sha kun ochiladi</span>
            </span>
          ) : undefined
        }
        status={work.error ? 'error' : work.unavailable ? 'empty' : !series ? 'loading' : seriesEmpty ? 'empty' : 'ready'}
        {...(work.error ? { error: work.error } : {})}
        emptyTitle={work.unavailable ? 'Ish hisobi hali ochilmagan' : 'Bu kunlarda ish yozilmagan'}
        emptyDescription={
          work.unavailable
            ? 'Ilovaning 2026-12 baza qoidalari joylangach, kunlik ish shu yerda ko\'rinadi.'
            : 'Xodim ilovada yuvish, qadoqlash, olib kelish yoki topshirishni belgilaganda grafik paydo bo\'ladi.'
        }
        height={240}
        table={
          series
            ? {
                columns: ['Kun', ...PIECE_KINDS.map((k) => WORK_KIND_META[k].label), 'Jami', ...(showEarned ? ['Ishbayi'] : [])],
                rows: series
                  .filter((p) => !p.future)
                  .map((p) => [dayLabel(p.day, now), ...PIECE_KINDS.map((k) => num(p.counts[k])), num(p.total), ...(showEarned ? [som(p.earned)] : [])]),
              }
            : undefined
        }
      >
        {series && (
          <WorkChart points={series} now={now} onSelect={selectDay} selectedDay={period.kind === 'day' ? period.from : undefined} showEarned={showEarned} />
        )}
      </ChartCard>

      {/* Kompyuterda ikki mustaqil ustun (qisqa karta yonida bo'shliq qolmaydi);
          telefonda bitta ustun, muhimlik tartibida: ish, pul, maosh, vakolat. */}
      <div className="cab-flow">
        <div className="cab-col">
          <div className="cab-slot cab-o1">
            <Card title="Ish va ishbayi" description={`${label} · ishbayi faqat belgilangan ish turlari bo'yicha`} className="cab-block">
              <BlockState loading={work.loading || staff.loading} error={work.error} unavailable={work.unavailable} rows={4}>
                {() =>
                  lines.length === 0 ? (
                    <Empty icon="activity">Bu davrda ish yozilmagan.</Empty>
                  ) : (
                    <>
                      <ul className="cab-paylines">
                        {lines.map((l) => (
                          <li key={l.key} className={cx(!l.included && 'is-out')}>
                            {l.key !== 'fine' ? (
                              <i style={{ background: WORK_KIND_META[l.key].color }} aria-hidden="true" />
                            ) : (
                              <i className="is-fine" aria-hidden="true" />
                            )}
                            <span className="cab-paylines__label">{l.label}</span>
                            <b className={cx('cab-paylines__value', l.value < 0 && 'cab-neg')}>{som(l.value)}</b>
                            <span className="cab-paylines__detail">
                              {l.detail}
                              {!l.included && earned?.counted && ' · ishbayiga kirmaydi'}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {earned && (
                        <div className="cab-paylines__total">
                          <span>Hisobga kirgan ishbayi</span>
                          {earned.counted ? <b className={cx(earned.amount < 0 && 'cab-neg')}>{som(earned.amount)}</b> : <b className="cab-muted">{earned.note}</b>}
                        </div>
                      )}
                      {staffMap !== null && !pay && employee.active && (
                        <p className="cab-list__note">
                          Maosh turi belgilanmagan — shu sababli ishbayi hisoblanmaydi.{' '}
                          <button type="button" className="cab-link" disabled={lock} onClick={() => dialogs.open('pay', employee)}>
                            Belgilash
                          </button>
                        </p>
                      )}
                    </>
                  )
                }
              </BlockState>
            </Card>
          </div>
          <div className="cab-slot cab-o3">
            <Card
              title="Maosh turi"
              description="Ishbayi narxlari ilovadagi «Maosh sozlamasi»da"
              className="cab-block"
              actions={
                !staff.unavailable &&
                !staff.error && (
                  <Button size="sm" variant="outline" icon="edit" disabled={lock || staffMap === null} onClick={() => dialogs.open('pay', employee)}>
                    O'zgartirish
                  </Button>
                )
              }
            >
              <BlockState loading={staff.loading} error={staff.error} unavailable={staffMap === null && !staff.loading && !staff.error} rows={3}>
                {() => <PaySummary pay={pay} />}
              </BlockState>
            </Card>
          </div>
          <div className="cab-slot cab-o4">
            <Card
              title="Vakolatlar"
              description="Ilovada nimalarni ko'ra va qila oladi"
              className="cab-block"
              actions={
                <Button size="sm" variant="outline" icon="edit" disabled={lock} onClick={() => dialogs.open('access', employee)}>
                  O'zgartirish
                </Button>
              }
            >
              <AccessSummary employee={employee} />
            </Card>
          </div>
        </div>
        <div className="cab-col">
          <div className="cab-slot cab-o2">
            <Card
              title="Qo'lidagi pul"
              description="Jonli · mijozlardan olingan, kassaga hali topshirilmagan"
              className="cab-block"
              actions={
                acceptable > 0 ? (
                  <Button size="sm" icon="download" disabled={kassa.lock !== null} onClick={() => setAccepting(true)}>
                    Qabul qilish
                  </Button>
                ) : undefined
              }
            >
              <BlockState loading={cash.loading} error={cash.error} unavailable={cash.unavailable} rows={4}>
                {() => (
                  <div className="cab-list cab-moves">
                    <div className="cab-sources">
                      <div className="cab-sources__item">
                        <span className="cab-sources__label">Naqd</span>
                        <span className={cx('cab-sources__value', hand.naqd < 0 && 'cab-neg')}>{som(hand.naqd)}</span>
                      </div>
                      <div className="cab-sources__item">
                        <span className="cab-sources__label">Karta</span>
                        <span className={cx('cab-sources__value', hand.karta < 0 && 'cab-neg')}>{som(hand.karta)}</span>
                      </div>
                      <div className="cab-sources__item is-accent">
                        <span className="cab-sources__label">Jami qo'lida</span>
                        <span className="cab-sources__value">{som(handTotal)}</span>
                      </div>
                    </div>
                    {overLimit && <Alert tone="danger">Qo'ldagi pul chegarasidan ({som(policy.handLimit)}) oshgan — kassaga topshirishi kerak.</Alert>}
                    {(hand.naqd <= -1 || hand.karta <= -1) && (
                      <Alert tone="warning">Qo'lidagi puldan ko'proq chiqim qilgan — manfiy qoldiq keyingi to'lovlardan qoplanadi.</Alert>
                    )}
                    <h3 className="cab-subhead">Oxirgi harakatlar</h3>
                    <BlockState loading={moves.loading} error={moves.error} unavailable={moves.unavailable} rows={4}>
                      {() => (
                        <>
                          <DataTable
                            caption={`${name} — kassa harakatlari`}
                            columns={moveCols}
                            rows={moveTable.slice?.rows ?? null}
                            rowKey={(m) => m.id}
                            sort={moveTable.sort}
                            onSortChange={moveTable.setSort}
                            pagination={moveTable.slice && (moves.data?.length ?? 0) > MOVES_PAGE ? { slice: moveTable.slice, onPageChange: moveTable.setPage } : undefined}
                            empty={<EmptyState icon="info" title="Harakat yo'q" description="Xodim mijozdan pul olganda yoki kassaga topshirganda shu yerda ko'rinadi." compact />}
                          />
                          {(moves.data?.length ?? 0) >= EMPLOYEE_MOVES_LIMIT && (
                            <p className="cab-list__note">Oxirgi {EMPLOYEE_MOVES_LIMIT} ta harakat. Eskilari — Kassa jurnalida davr tanlab.</p>
                          )}
                        </>
                      )}
                    </BlockState>
                  </div>
                )}
              </BlockState>
            </Card>
          </div>
        </div>
      </div>

      {dialogs.element}
      <AcceptDialog row={handRow} open={accepting && handRow !== null} onClose={() => setAccepting(false)} actions={kassa} />
    </div>
  );
}

export function BackLink({ to, label = 'Xodimlar' }: { to: string; label?: string }) {
  return (
    <nav className="cab-back" aria-label="Orqaga">
      <Link to={to} className="cab-back__link">
        <Icon name="chevron-left" size={18} />
        {label}
      </Link>
    </nav>
  );
}

/** Bo'limlar (hammasi, berilgani ajratilgan) va berilgan vakolatlar guruh bo'yicha. */
function AccessSummary({ employee }: { employee: Employee }) {
  const perms = knownPermissions(employee);
  return (
    <div className="cab-access-sum">
      <div>
        <p className="cab-access-sum__title">Bo'limlar</p>
        <ul className="cab-access-sum__sections">
          {SECTIONS.map((s) => {
            const on = employee.sections.has(s);
            return (
              <li key={s} className={cx(on ? 'is-on' : 'is-off')} title={SECTION_META[s].hint}>
                <Icon name={on ? 'check' : 'minus'} size={14} strokeWidth={2.4} />
                {SECTION_META[s].label}
                <span className="ui-sr-only">{on ? ' — ochiq' : ' — yopiq'}</span>
              </li>
            );
          })}
        </ul>
      </div>
      {PERMISSION_GROUPS.map((g) => {
        const granted = g.members.filter((p) => perms.has(p));
        return (
          <div key={g.key}>
            <p className="cab-access-sum__title">
              {g.label} <span className="cab-muted">{granted.length}/{g.members.length}</span>
            </p>
            {granted.length === 0 ? (
              <p className="cab-muted cab-small">Berilmagan</p>
            ) : (
              <ul className="cab-access-sum__perms">
                {granted.map((p) => (
                  <li key={p} title={PERMISSION_META[p].hint}>
                    {PERMISSION_META[p].label}
                    {PERMISSION_META[p].sensitive && (
                      <Badge tone="warning" className="cab-access__flag">
                        Muhim
                      </Badge>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

function PaySummary({ pay }: { pay: StaffPay | undefined }) {
  if (!pay) {
    return (
      <div className="cab-state is-off">
        <Icon name="info" size={18} />
        <p>Belgilanmagan — ishbayi hisoblanmaydi va qat'iy oylik yozilmaydi.</p>
      </div>
    );
  }
  const pieces = activePieces(pay);
  return (
    <dl className="cab-pay-sum">
      <div>
        <dt>Turi</dt>
        <dd>
          <b>{SALARY_META[pay.type].label}</b>
          <span className="cab-muted cab-small">{SALARY_META[pay.type].hint}</span>
        </dd>
      </div>
      {pay.type !== 'piece' && (
        <div>
          <dt>Oylik</dt>
          <dd>
            <b>{som(pay.monthly)}</b>
          </dd>
        </div>
      )}
      {pay.type !== 'fixed' && (
        <div>
          <dt>Ishbayi</dt>
          <dd className="cab-pay-sum__pieces">
            {pieces.size === 0 ? (
              <span className="cab-warn">Ish turi tanlanmagan</span>
            ) : (
              PIECE_KINDS.filter((k) => pieces.has(k)).map((k) => (
                <Badge key={k} tone="brand">
                  {PIECE_LABEL[k]}
                </Badge>
              ))
            )}
          </dd>
        </div>
      )}
    </dl>
  );
}
