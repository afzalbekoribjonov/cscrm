import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import {
  Alert,
  Avatar,
  Button,
  Card,
  ChipGroup,
  DataTable,
  EmptyState,
  type MenuItem,
  SearchInput,
  useTable,
  type Column,
} from '@/components/ui';
import { cx } from '@/components/ui/logic';
import { useCash, useEmployees, usePolicies, useStaff, useWorkDaysIn } from '@/lib/cabinet/data/queries';
import { useCabinetData } from '@/lib/cabinet/data/store';
import { compact, count, num, som } from '@/lib/cabinet/format';
import { DEFAULT_POLICIES, type Employee, fixedMonthly, PIECE_KINDS } from '@/lib/cabinet/model';
import {
  earnedPiece,
  kindCounts,
  matchesMember,
  sectionCoverage,
  SECTION_META,
  type TeamMember,
  teamMembers,
  WORK_KIND_META,
  workCount,
} from '@/lib/cabinet/staff';
import { tallyByEmployee } from '@/lib/cabinet/tally';
import { dayKeyOf, periodLabel } from '@/lib/cabinet/time';
import { formatPhone } from '@/lib/format';
import { useOwnerAuth } from '@/lib/owner-auth';

import { KpiCard } from '../home/Hero';
import { BlockState, Empty, Money } from '../home/parts';
import { PeriodBar } from '../home/PeriodBar';
import { useStaffActions, useStaffMeta } from './actions';
import { CreateEmployeeDialog, useEmployeeDialogs } from './dialogs';
import { LastActive, MemberBadges, usePeriodParams } from './parts';
import { KindLegend, TeamWork } from './WorkChart';

const PAGE = 10;
const TOP_WORKERS = 8;

type Filter = 'all' | 'active' | 'blocked' | 'weak' | 'noaccess' | 'locked';
const FILTERS: Filter[] = ['all', 'active', 'blocked', 'weak', 'noaccess', 'locked'];
const FILTER_LABEL: Record<Filter, string> = {
  all: 'Hammasi',
  active: 'Faol',
  blocked: 'Bloklangan',
  weak: 'Eski PIN',
  noaccess: 'Vakolatsiz',
  locked: 'Kirish yopiq',
};

interface Row extends TeamMember {
  employee: Employee;
  earned: ReturnType<typeof earnedPiece>;
  total: number;
  locked: boolean;
}

/**
 * Xodimlar — jamoa boshqaruvi.
 *
 *  * Tepada — jonli ko'rsatkichlar: jamoa, tanlangan davrda kim ishladi,
 *    xodimlar qo'lidagi pul va ishbayi (bosh sahifadagi raqam bilan bir xil).
 *  * "Kim qancha ishladi" va bo'limlar qamrovi (qaysi bo'limda hech kim yo'q).
 *  * Jamoa jadvali — filtr, qidiruv, sahifalash; har bir qatordan tezkor
 *    amallar. Xodim kartasida — to'liq ish, pul, vakolat va maosh.
 */
export function StaffPage() {
  const { profile } = useOwnerAuth();
  const { store } = useCabinetData();
  const navigate = useNavigate();
  const { now, period, setPeriod, params, setParams, periodSearch } = usePeriodParams();

  const employees = useEmployees();
  const cash = useCash();
  const staff = useStaff();
  const policies = usePolicies();
  const work = useWorkDaysIn(period);
  const meta = useStaffMeta();
  const actions = useStaffActions();

  const list = useMemo(() => employees.data ?? [], [employees.data]);
  const staffMap = staff.unavailable || staff.error ? null : (staff.data ?? null);
  const team = useMemo(
    () => (work.data ? tallyByEmployee(work.data, dayKeyOf(period.from), dayKeyOf(period.to)) : new Map()),
    [work.data, period],
  );

  const rows = useMemo<Row[]>(() => {
    const byId = new Map(list.map((e) => [e.id, e]));
    return teamMembers({
      employees: list,
      cash: cash.data ?? null,
      staff: staffMap,
      policies: policies.data ?? DEFAULT_POLICIES,
      work: team,
      weak: meta.weak ?? new Set(),
      lastActive: meta.lastActive,
    }).map((m) => {
      const employee = byId.get(m.id)!;
      return {
        ...m,
        employee,
        earned: earnedPiece(employee, staff.loading ? undefined : staffMap === null ? null : staffMap.get(m.id), m.work),
        total: workCount(m.work),
        locked: m.active && (employee.lockedUntil ?? 0) > now,
      };
    });
  }, [list, cash.data, staffMap, staff.loading, policies.data, team, meta.weak, meta.lastActive, now]);

  // Filtr va qidiruv URL'da — kartadan qaytganda saqlanadi.
  const rawFilter = params.get('filtr') as Filter | null;
  const filter: Filter = rawFilter && FILTERS.includes(rawFilter) ? rawFilter : 'all';
  const query = params.get('q') ?? '';
  const setParam = useCallback(
    (key: 'filtr' | 'q', value: string) => {
      const next = new URLSearchParams(params);
      if (value) next.set(key, value);
      else next.delete(key);
      setParams(next, { replace: true });
    },
    [params, setParams],
  );

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: rows.length, active: 0, blocked: 0, weak: 0, noaccess: 0, locked: 0 };
    for (const r of rows) {
      if (r.active) c.active++;
      else c.blocked++;
      if (r.weakPin) c.weak++;
      if (r.active && r.noAccess) c.noaccess++;
      if (r.locked) c.locked++;
    }
    return c;
  }, [rows]);

  const visible = useMemo(
    () =>
      rows.filter((r) => {
        if (filter === 'active' && !r.active) return false;
        if (filter === 'blocked' && r.active) return false;
        if (filter === 'weak' && !r.weakPin) return false;
        if (filter === 'noaccess' && !(r.active && r.noAccess)) return false;
        if (filter === 'locked' && !r.locked) return false;
        return matchesMember(r, query);
      }),
    [rows, filter, query],
  );

  // Ko'rsatkichlar
  const activeRows = rows.filter((r) => r.active);
  const worked = rows.filter((r) => r.total > 0);
  const totalWork = worked.reduce((s, r) => s + r.total, 0);
  const holders = rows.filter((r) => Math.abs(r.handTotal) >= 1);
  const inHands = holders.reduce((s, r) => s + r.handTotal, 0);
  const overLimit = rows.filter((r) => r.overLimit).length;
  const pieceTotal = rows.reduce((s, r) => s + (r.earned.counted ? r.earned.amount : 0), 0);
  const fixedTotal = staffMap ? activeRows.reduce((s, r) => s + (r.pay ? fixedMonthly(r.pay) : 0), 0) : 0;
  const noPay = staffMap ? activeRows.filter((r) => !r.pay).length : 0;

  // Dialoglar
  const [creating, setCreating] = useState(false);
  const toCard = useCallback((id: string) => `/kabinet/xodimlar/${encodeURIComponent(id)}${periodSearch}`, [periodSearch]);
  const dialogs = useEmployeeDialogs({
    employees: list,
    staff: staffMap,
    hands: (id) => rows.find((r) => r.id === id)?.handTotal ?? 0,
    actions,
    now,
    onPinChanged: meta.reload,
  });

  const pending = staff.loading || work.loading;
  const columns = useMemo<Column<Row>[]>(
    () => [
      {
        key: 'name',
        header: 'Xodim',
        primary: true,
        sortValue: (r) => r.name,
        cell: (r) => (
          <span className="cab-member">
            <Avatar name={r.name} size={36} />
            <span className="cab-member__text">
              <Link className="cab-member__name" to={toCard(r.id)}>
                {r.name}
              </Link>
              <span className={cx('cab-member__role', r.noAccess && 'cab-warn')}>{r.role}</span>
              <span className="cab-cell__badges">
                <MemberBadges active={r.active} weakPin={r.weakPin} noAccess={r.noAccess} lockedUntil={r.employee.lockedUntil} now={now} />
              </span>
            </span>
          </span>
        ),
      },
      { key: 'phone', header: 'Telefon', hideOnMobile: true, cell: (r) => (r.phone ? formatPhone(r.phone) : '—') },
      {
        key: 'work',
        header: 'Ishi',
        sortValue: (r) => r.total,
        cell: (r) => {
          if (work.unavailable) return <span className="cab-muted">Ochilmagan</span>;
          if (!r.work) return <span className="cab-muted">—</span>;
          const c = kindCounts(r.work);
          return (
            <span className="cab-cell">
              <b>{count(r.total, 'ta ish')}</b>
              <span className="cab-cell__sub">
                {PIECE_KINDS.filter((k) => c[k] > 0)
                  .map((k) => `${WORK_KIND_META[k].label} ${num(c[k])}`)
                  .join(' · ')}
              </span>
            </span>
          );
        },
      },
      {
        key: 'piece',
        header: 'Ishbayi',
        align: 'end',
        numeric: true,
        sortValue: (r) => (r.earned.counted ? r.earned.amount : -Infinity),
        cell: (r) => {
          if (work.unavailable) return <span className="cab-muted">Ochilmagan</span>;
          // Yuklanayotganda "belgilanmagan" deb chalg'itmaslik uchun.
          if (pending) return <span className="cab-muted">…</span>;
          return r.earned.counted && !(r.pay?.type === 'fixed' && r.earned.amount === 0) ? (
            <span className={cx(r.earned.amount < 0 && 'cab-neg')}>{som(r.earned.amount)}</span>
          ) : (
            <span className="cab-muted cab-small">{r.earned.note ?? '—'}</span>
          );
        },
      },
      {
        key: 'hand',
        header: 'Qo\'lida',
        align: 'end',
        numeric: true,
        sortValue: (r) => r.handTotal,
        cell: (r) =>
          cash.unavailable ? (
            <span className="cab-muted">Ochilmagan</span>
          ) : cash.loading || cash.error ? (
            <span className="cab-muted">—</span>
          ) : Math.abs(r.handTotal) < 1 ? (
            <span className="cab-muted">0</span>
          ) : (
            <span className={cx(r.handTotal < 0 ? 'cab-neg' : r.overLimit ? 'cab-warn' : undefined)} title={r.overLimit ? 'Chegaradan oshgan' : undefined}>
              {som(r.handTotal)}
            </span>
          ),
      },
      {
        key: 'last',
        header: 'Oxirgi faollik',
        sortValue: (r) => r.lastActiveAt ?? 0,
        cell: (r) => <LastActive at={r.lastActiveAt} now={now} />,
      },
    ],
    [toCard, now, work.unavailable, pending, cash.unavailable, cash.loading, cash.error],
  );

  const table = useTable({ rows: employees.loading ? null : visible, columns, pageSize: PAGE });
  const setPage = table.setPage;
  // Filtr yoki qidiruv o'zgarsa — birinchi sahifa (3-sahifada bo'sh qolib ketmasin).
  useEffect(() => setPage(1), [filter, query]); // eslint-disable-line react-hooks/exhaustive-deps

  const menu = useCallback(
    (r: Row): MenuItem[] => {
      const locked = actions.lock !== null;
      return [
        { id: 'open', label: 'Kartasini ochish', icon: 'arrow-right', onSelect: () => navigate(toCard(r.id)) },
        { id: 'access', label: 'Vakolatlar', icon: 'shield', disabled: locked, onSelect: () => dialogs.open('access', r.employee) },
        { id: 'pin', label: 'PIN-kod', icon: 'key', disabled: locked, onSelect: () => dialogs.open('pin', r.employee) },
        { id: 'pay', label: 'Maosh turi', icon: 'money', disabled: locked || staffMap === null, onSelect: () => dialogs.open('pay', r.employee) },
        r.active
          ? { id: 'block', label: 'Bloklash', icon: 'ban', disabled: locked, onSelect: () => dialogs.open('block', r.employee) }
          : { id: 'unblock', label: 'Faollashtirish', icon: 'unlock', disabled: locked, onSelect: () => void dialogs.unblock(r.employee) },
        { id: 'delete', label: 'O\'chirish', icon: 'trash', tone: 'danger', disabled: locked, onSelect: () => dialogs.open('delete', r.employee) },
      ];
    },
    [actions.lock, dialogs, navigate, staffMap, toCard],
  );

  // "Kim qancha ishladi" — eng ko'p ishlaganlar.
  const workers = useMemo(
    () =>
      [...worked]
        .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'uz'))
        .slice(0, TOP_WORKERS)
        .map((r) => ({ id: r.id, name: r.name, counts: kindCounts(r.work), total: r.total, to: toCard(r.id), muted: !r.active })),
    [worked, toCard],
  );
  const coverage = useMemo(() => sectionCoverage(list), [list]);
  const weakActive = rows.filter((r) => r.weakPin && r.active).length;
  const label = periodLabel(period, now);

  return (
    <div className="cab-home cab-staff-page">
      <header className="cab-home__head cab-kassa-head">
        <div>
          <p className="cab-home__eyebrow">{profile?.name ?? 'Biznes'}</p>
          <h1 className="cab-home__title">Xodimlar</h1>
          <p className="cab-home__sub">Jamoa, vakolatlar va har bir xodimning ishi · ilova bilan bir xil</p>
        </div>
        <Button icon="user-plus" disabled={actions.lock !== null} onClick={() => setCreating(true)}>
          Xodim qo'shish
        </Button>
      </header>

      {actions.lock && (
        <Alert tone="warning" title="Hozir o'zgartirib bo'lmaydi">
          {actions.lock}
        </Alert>
      )}
      {employees.error && (
        <Alert
          tone="danger"
          title="Xodimlar ro'yxatini o'qib bo'lmadi"
          action={
            <Button variant="outline" size="sm" icon="refresh" onClick={() => store.retryFailed()}>
              Qayta urinish
            </Button>
          }
        >
          {employees.error}
        </Alert>
      )}
      {weakActive > 0 && filter !== 'weak' && !actions.lock && (
        <Alert
          tone="warning"
          title={`${weakActive} ta xodimda eski PIN-kod`}
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setParam('filtr', 'weak');
                // Jadval pastda — ko'rinadigan joyga olib boramiz (ogohlantirish
                // yo'qolgandan keyin, aks holda joy siljib ketadi).
                requestAnimationFrame(() => document.querySelector('.cab-team')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
              }}
            >
              Ko'rsatish
            </Button>
          }
        >
          Ular 8 xonadan qisqa PIN bilan kirishyapti. Har biriga yangi PIN bering — qatordagi «…» yoki kartasidagi «PIN-kod» tugmasi.
        </Alert>
      )}

      <div className="cab-sticky">
        <PeriodBar period={period} now={now} onChange={setPeriod} />
      </div>

      <section className="cab-kpis cab-staff-kpis" aria-label="Jamoa ko'rsatkichlari">
        <KpiCard
          label="Faol xodimlar"
          icon="people"
          tone="sales"
          loading={employees.loading}
          error={employees.error}
          value={<span className="cab-kpi__count">{num(activeRows.length)}</span>}
          foot={
            rows.length === 0
              ? 'Hali xodim yo\'q'
              : [counts.blocked > 0 ? `${counts.blocked} ta bloklangan` : 'Hammasi faol', counts.noaccess > 0 ? `${counts.noaccess} tasida vakolat yo'q` : '']
                  .filter(Boolean)
                  .join(' · ')
          }
        />
        <KpiCard
          label={`${label}: ishladi`}
          icon="activity"
          tone="done"
          loading={employees.loading || work.loading}
          error={work.error}
          value={
            work.unavailable ? (
              <span className="cab-kpi__na">Ochilmagan</span>
            ) : (
              <span className="cab-kpi__count">
                {num(worked.length)}
                <small> / {num(activeRows.length)}</small>
              </span>
            )
          }
          foot={work.unavailable ? 'Ish hisobi qoidalari hali joylanmagan' : totalWork > 0 ? `Jami ${count(totalWork, 'ta ish')}` : 'Bu davrda ish yozilmagan'}
        />
        <KpiCard
          label="Xodimlar qo'lida"
          icon="money"
          tone="income"
          loading={employees.loading || cash.loading}
          error={cash.error}
          onClick={cash.unavailable ? undefined : () => navigate('/kabinet/kassa')}
          value={cash.unavailable ? <span className="cab-kpi__na">Ochilmagan</span> : <Money value={inHands} size="lg" />}
          foot={
            cash.unavailable
              ? 'Kassa qoidalari hali joylanmagan'
              : holders.length === 0
                ? 'Hamma pul kassada'
                : `${holders.length} kishida${overLimit > 0 ? ` · ${overLimit} tasida chegaradan oshgan` : ''} · Kassada qabul qilinadi`
          }
        />
        <KpiCard
          label={`${label}: ishbayi`}
          icon="chart"
          tone="piece"
          loading={employees.loading || work.loading || staff.loading}
          error={work.error ?? staff.error}
          value={staffMap === null || work.unavailable ? <span className="cab-kpi__na">Ochilmagan</span> : <Money value={pieceTotal} size="lg" />}
          foot={
            staffMap === null
              ? 'Maosh qoidalari hali joylanmagan'
              : [fixedTotal > 0 ? `Qat'iy oyliklar: ${compact(fixedTotal)}/oy` : '', noPay > 0 ? `${noPay} tasida maosh turi yo'q` : '']
                  .filter(Boolean)
                  .join(' · ') || 'Bosh sahifadagi «Ishbayi» bilan bir xil'
          }
        />
      </section>

      <div className="cab-staff-grid">
        <Card
          title="Kim qancha ishladi"
          description={
            <span className="cab-legend">
              <span>{label} · bajarilgan ishlar soni</span>
            </span>
          }
          className="cab-block"
        >
          <BlockState loading={work.loading || employees.loading} error={work.error} unavailable={work.unavailable} rows={5}>
            {() =>
              workers.length === 0 ? (
                <Empty icon="activity">Bu davrda ish yozilmagan. Ilovada yuvish, qadoqlash, olib kelish yoki topshirish belgilanganda shu yerda ko'rinadi.</Empty>
              ) : (
                <>
                  <KindLegend />
                  <TeamWork rows={workers} />
                  {worked.length > TOP_WORKERS && (
                    <p className="cab-list__note">
                      Eng ko'p ishlagan {TOP_WORKERS} kishi. Qolgan {worked.length - TOP_WORKERS} tasi — pastdagi jadvalda («Ishi» ustuni bo'yicha saralang).
                    </p>
                  )}
                </>
              )
            }
          </BlockState>
        </Card>

        <Card title="Bo'limlar" description="Har bir bo'limni kim ocha oladi (faol xodimlar)" className="cab-block">
          <BlockState loading={employees.loading} error={employees.error} rows={5}>
            {() =>
              activeRows.length === 0 ? (
                <Empty icon="people">
                  {rows.length === 0
                    ? 'Xodim qo\'shilgach, kim qaysi bo\'limni ochishi shu yerda ko\'rinadi.'
                    : 'Faol xodim yo\'q — hamma bo\'lim ishlari hozir faqat sizda.'}
                </Empty>
              ) : (
              <ul className="cab-cover">
                {coverage.map((c) => (
                  <li key={c.section} className={cx(c.people.length === 0 && 'is-empty')}>
                    <span className="cab-cover__label">{SECTION_META[c.section].label}</span>
                    <span className="cab-cover__count">{c.people.length === 0 ? 'Hech kim' : `${c.people.length} kishi`}</span>
                    <span className="cab-cover__people">
                      {c.people.length === 0 ? (
                        <span className="cab-warn">Bu bo'lim ishlari faqat sizda qoladi.</span>
                      ) : (
                        c.people.map((p) => (
                          <Link key={p.id} className="cab-cover__chip" to={toCard(p.id)}>
                            {p.name}
                          </Link>
                        ))
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              )
            }
          </BlockState>
        </Card>
      </div>

      <Card title="Jamoa" description={`${num(rows.length)} ta xodim · ish va ishbayi — ${label.toLowerCase()}`} className="cab-block cab-team">
        {rows.length > 0 && (
        <div className="cab-list__tools">
          <ChipGroup
            label="Holat bo'yicha"
            value={filter}
            onChange={(f) => setParam('filtr', f === 'all' ? '' : f)}
            options={FILTERS.filter((f) => f === 'all' || f === 'active' || f === 'blocked' || counts[f] > 0 || filter === f).map((f) => ({
              id: f,
              label: FILTER_LABEL[f],
              count: counts[f],
            }))}
          />
          <SearchInput
            value={query}
            onChange={(v) => setParam('q', v)}
            placeholder="Ism, telefon yoki lavozim"
            aria-label="Xodimlarni qidirish"
          />
        </div>
        )}
        <DataTable
          caption="Xodimlar"
          columns={columns}
          rows={table.slice?.rows ?? null}
          rowKey={(r) => r.id}
          sort={table.sort}
          onSortChange={table.setSort}
          rowActions={menu}
          rowActionsLabel={(x) => `${x.name} — amallar`}
          pagination={table.slice && visible.length > PAGE ? { slice: table.slice, onPageChange: table.setPage } : undefined}
          empty={
            rows.length === 0 ? (
              <EmptyState
                icon="people"
                title="Hali xodim yo'q"
                description="Birinchi xodimni qo'shing — u telefon raqami va PIN-kod bilan ilovaga kiradi."
                action={
                  <Button icon="user-plus" disabled={actions.lock !== null} onClick={() => setCreating(true)}>
                    Xodim qo'shish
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
                      next.delete('filtr');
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
        {meta.error && <p className="cab-list__note">Oxirgi faollik va PIN holatini olib bo'lmadi: {meta.error}</p>}
      </Card>

      <CreateEmployeeDialog
        open={creating}
        onClose={() => setCreating(false)}
        actions={actions}
        employees={list}
        onCreated={meta.reload}
        onOpenEmployee={(id) => navigate(toCard(id))}
      />
      {dialogs.element}
    </div>
  );
}
