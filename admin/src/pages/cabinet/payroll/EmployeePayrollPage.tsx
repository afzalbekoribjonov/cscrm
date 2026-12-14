import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';

import { Icon } from '@/components/Icon';
import { Alert, Avatar, Badge, Button, ButtonLink, Card, type Column, DataTable, EmptyState, IconButton, Skeleton, useTable } from '@/components/ui';
import { cx } from '@/components/ui/logic';
import { useCash } from '@/lib/cabinet/data/queries';
import { useCabinetData } from '@/lib/cabinet/data/store';
import { count, som } from '@/lib/cabinet/format';
import { activePieces, fullName } from '@/lib/cabinet/model';
import {
  accountLines,
  ADJUSTMENT_META,
  type AdjustmentKind,
  employeeClosedMonths,
  isPayrollMonth,
  methodOf,
  MonthPayroll,
  PAYMENT_KIND_LABEL,
  type PaymentKind,
  type PayrollAdjustment,
  type PayrollPayment,
  payrollDepartments,
  rawName,
} from '@/lib/cabinet/payroll';
import { payLabel, workSeries } from '@/lib/cabinet/staff';
import { workLines, WorkTally } from '@/lib/cabinet/tally';
import { dayKeyOf, dayLabel, dayStartOf, periodDayStarts, WEEKDAY_NAMES, weekdayOf } from '@/lib/cabinet/time';

import { BlockState, Empty, Money } from '../home/parts';
import { useEmployeeDialogs } from '../staff/dialogs';
import { useStaffActions } from '../staff/actions';
import { BackLink } from '../staff/EmployeePage';
import { KindLegend, WorkChart } from '../staff/WorkChart';
import { CASH_UNKNOWN, useMonthParam, usePayrollActions } from './actions';
import { usePayrollMonth } from './data';
import {
  AdjustmentDialog,
  CloseMonthDialog,
  DeleteAdjustmentDialog,
  DeletePaymentDialog,
  monthTitle,
  PaymentDialog,
  ReopenDialog,
  when,
} from './dialogs';
import { MonthSwitcher } from './MonthSwitcher';
import { Hint, PaidMeter } from './parts';

const DAYS_PAGE = 10;
const LIST_TOP = 6;

interface DayRow {
  day: number;
  work: WorkTally;
  earned: number;
}

type ResultKind = 'due' | 'over' | 'settled' | 'zero';
const RESULT_LABEL: Record<ResultKind, string> = {
  due: 'Qoldiq (beriladi)',
  over: 'Ortiqcha berilgan',
  settled: 'To\'liq berilgan',
  zero: 'Qoldiq',
};

/**
 * Xodimning oylik hisobi (ilovadagi `EmployeePayrollScreen`): hisob
 * qatorlari, to'lovlar, bonus/jarimalar, kunlar bo'yicha ish. Amallar
 * ilovadagi shartlar bilan: maosh turi belgilangan va oy yopilmagan
 * bo'lsa — avans va oylik; kassa ochiq va oy maosh hisobida bo'lsa —
 * bonus, mukofot, jarima va oyni yopish.
 */
export function EmployeePayrollPage() {
  const { id = '' } = useParams();
  const { store } = useCabinetData();
  const { now, month, current, setMonth, monthSearch } = useMonthParam();
  const data = usePayrollMonth(month);
  const actions = usePayrollActions();
  const staffActions = useStaffActions();
  const cash = useCash();
  const kassa = cash.data?.kassa ?? null;

  const employee = data.employees.find((e) => e.id === id) ?? null;
  const name = employee ? fullName(employee) : 'Xodim';
  const listUrl = `/kabinet/maosh${monthSearch}`;
  const today = dayStartOf(now);
  const isCurrent = month === current;
  const erpMonth = isPayrollMonth(month);

  // Ilovadagidek: hisob BEVOSITA quriladi (ro'yxatga kirmagan oy ham ochiladi).
  const row = useMemo(
    () =>
      new MonthPayroll(
        id,
        employee ? rawName(employee) : '',
        data.staff.get(id) ?? null,
        data.work.get(id) ?? new WorkTally(),
        data.payments.filter((p) => p.employeeId === id),
        data.adjustments.filter((a) => a.employeeId === id),
        data.closes.get(month)?.get(id) ?? null,
      ),
    [id, employee, data.staff, data.work, data.payments, data.adjustments, data.closes, month],
  );
  const pay = row.pay;
  const green = useMemo(() => employeeClosedMonths(data.closes, id), [data.closes, id]);
  const dept = useMemo(() => {
    if (!employee) return null;
    return payrollDepartments([row], [employee])[0] ?? null;
  }, [row, employee]);

  const earnedOf = useMemo(() => (w: WorkTally) => (pay ? w.piecePay(activePieces(pay)) : w.allPiecePay), [pay]);
  const dayStarts = useMemo(() => periodDayStarts(data.period), [data.period]);
  const series = useMemo(
    () => workSeries({ days: data.days, employeeId: id, dayStarts, today, earned: (w) => (w ? earnedOf(w) : 0), dayKey: dayKeyOf }),
    [data.days, id, dayStarts, today, earnedOf],
  );
  const dayRows = useMemo<DayRow[]>(() => {
    const out: DayRow[] = [];
    for (const day of dayStarts) {
      const w = data.days.get(dayKeyOf(day))?.get(id);
      if (w && !w.isEmpty) out.push({ day, work: w, earned: earnedOf(w) });
    }
    return out.reverse();
  }, [data.days, dayStarts, id, earnedOf]);
  const [selectedDay, setSelectedDay] = useState<number | undefined>(undefined);
  const selected = selectedDay !== undefined ? dayRows.find((d) => d.day === selectedDay) : undefined;

  const dayColumns = useMemo<Column<DayRow>[]>(
    () => [
      {
        key: 'day',
        header: 'Kun',
        primary: true,
        sortValue: (d) => d.day,
        cell: (d) => (
          <span className="cab-cell">
            <b>{dayLabel(d.day, now)}</b>
            <span className="cab-cell__sub">{WEEKDAY_NAMES[weekdayOf(d.day)]}</span>
          </span>
        ),
      },
      {
        key: 'work',
        header: 'Ish',
        cell: (d) => (
          <span className="cab-cell__sub cab-pay-work">
            {workLines(d.work, som)
              .map((l) => `${l.label}: ${l.value}`)
              .join(' · ')}
          </span>
        ),
      },
      {
        key: 'earned',
        header: pay ? 'Ishbayi' : 'Ishbayi (taxminiy)',
        align: 'end',
        numeric: true,
        sortValue: (d) => d.earned,
        cell: (d) => <span className={cx(d.earned < 0 && 'cab-neg')}>{som(d.earned)}</span>,
      },
    ],
    [now, pay],
  );
  const dayTable = useTable({ rows: data.loading ? null : dayRows, columns: dayColumns, pageSize: DAYS_PAGE });

  // Amallar
  const [payKind, setPayKind] = useState<PaymentKind | null>(null);
  const [adjKind, setAdjKind] = useState<AdjustmentKind | null>(null);
  const [closing, setClosing] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [delPayment, setDelPayment] = useState<PayrollPayment | null>(null);
  const [delAdjustment, setDelAdjustment] = useState<PayrollAdjustment | null>(null);
  const [allPayments, setAllPayments] = useState(false);
  const [allAdjustments, setAllAdjustments] = useState(false);
  const staffDialogs = useEmployeeDialogs({
    employees: data.employees,
    staff: data.unavailable ? null : data.staff,
    hands: () => 0,
    actions: staffActions,
    now,
    onPinChanged: () => undefined,
  });

  const locked = actions.lock !== null;
  const canAct = pay !== null && !row.closed;
  const erp = actions.cash === 'ready' && erpMonth;
  const payBlocked = locked || actions.cash === 'unknown';

  if (data.loading && !employee) {
    return (
      <div className="cab-home cab-pay-page cab-emp-page" aria-busy="true">
        <BackLink to={listUrl} label="Maosh" />
        <div className="cab-emp-head">
          <Skeleton width={56} height={56} radius="50%" />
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
      <div className="cab-home cab-pay-page cab-emp-page">
        <BackLink to={listUrl} label="Maosh" />
        {data.error ? (
          <Alert tone="danger" title="Ma'lumotni o'qib bo'lmadi">
            {data.error}
          </Alert>
        ) : data.unavailable ? (
          <Alert tone="info" title="Maosh bo'limi hali ochilmagan">
            Maosh yo'llari bazada hali ochilmagan — yangi qoidalar joylangach ishlaydi.
          </Alert>
        ) : (
          <EmptyState
            icon="people"
            title="Xodim topilmadi"
            description="U o'chirilgan bo'lishi mumkin (masalan, ilovada). Berilgan to'lovlar kassa jurnalida saqlanib qoladi."
            action={
              <ButtonLink to={listUrl} variant="outline" icon="chevron-left">
                Maosh ro'yxati
              </ButtonLink>
            }
          />
        )}
      </div>
    );
  }

  const lines = accountLines(row, som);
  const remaining = row.remaining;
  // Natija: qoldiq bor, ortiqcha berilgan, to'liq berilgan yoki hali hech narsa yo'q.
  const result: ResultKind = remaining <= -0.5 ? 'over' : remaining >= 0.5 ? 'due' : row.paid > 0 ? 'settled' : 'zero';
  const close = row.close;
  const drift = close ? row.accrued - close.accrued : 0;
  const payments = allPayments ? row.payments : row.payments.slice(0, LIST_TOP);
  const adjustments = allAdjustments ? row.adjustments : row.adjustments.slice(0, LIST_TOP);
  const todayWork = isCurrent ? data.days.get(dayKeyOf(now))?.get(id) : undefined;
  const showEarned = pay?.type !== 'fixed';
  const seriesEmpty = series.every((p) => p.total === 0);

  return (
    <div className="cab-home cab-pay-page cab-emp-page">
      <BackLink to={listUrl} label="Maosh" />

      <header className="cab-emp-head">
        <Avatar name={name} size={56} />
        <div className="cab-emp-head__main">
          <h1 className="cab-home__title">{name}</h1>
          <p className="cab-emp-head__meta">
            {dept && <span>{dept.title}</span>}
            <span aria-hidden="true">·</span>
            <span className={cx(!pay && 'cab-warn')}>{pay ? payLabel(pay, som) : 'Maosh turi belgilanmagan'}</span>
          </p>
          <div className="cab-cell__badges">
            {!employee.active && (
              <Badge tone="danger" icon="ban">
                Bloklangan
              </Badge>
            )}
            {row.closed && (
              <Badge tone="success" icon="verified">
                Oy yopilgan
              </Badge>
            )}
            {(dept?.roles.get(id) ?? []).map((r) => (
              <Badge key={r}>{r}</Badge>
            ))}
          </div>
        </div>
        <div className="cab-emp-head__actions" role="group" aria-label="Xodim">
          <Button variant="outline" icon="money" disabled={staffActions.lock !== null || data.unavailable} onClick={() => staffDialogs.open('pay', employee)}>
            Maosh turi
          </Button>
          <ButtonLink to={`/kabinet/xodimlar/${encodeURIComponent(id)}`} variant="outline" icon="people">
            Xodim kartasi
          </ButtonLink>
        </div>
      </header>

      <div className="cab-sticky cab-pay-sticky">
        <MonthSwitcher month={month} current={current} onChange={setMonth} closed={green} closedHint="Oy yopilgan — maosh to'liq berilgan" />
      </div>

      {data.error && (
        <Alert
          tone="danger"
          title="Maosh ma'lumotini o'qib bo'lmadi"
          action={
            <Button variant="outline" size="sm" icon="refresh" onClick={() => store.retryFailed()}>
              Qayta urinish
            </Button>
          }
        >
          {data.error}
        </Alert>
      )}
      {data.unavailable && (
        <Alert tone="info" title="Maosh bo'limi hali ochilmagan">
          Maosh yo'llari bazada hali ochilmagan — yangi qoidalar joylangach ishlaydi.
        </Alert>
      )}
      {close && (
        <Alert
          tone="success"
          title="Oy yopilgan — maosh to'liq berilgan"
          action={
            <Button variant="outline" size="sm" icon="restore" disabled={locked} onClick={() => setReopening(true)}>
              Qayta ochish
            </Button>
          }
        >
          {when(close.at)}
          {close.byName ? ` · ${close.byName}` : ''}. Yopilgandagi hisob: {som(close.accrued)}, berilgan {som(close.paid)}.
          {Math.abs(drift) >= 1 && (
            <>
              {' '}
              <b>
                Yopilgandan keyin hisob {drift > 0 ? `${som(drift)} ko'paydi` : `${som(-drift)} kamaydi`}
              </b>{' '}
              (keyingi ish yoki tuzatish). Farqni berish uchun oyni qayta oching.
            </>
          )}
        </Alert>
      )}
      {actions.lock && canAct && (
        <Alert tone="warning" title="Hozir yozib bo'lmaydi">
          {actions.lock}
        </Alert>
      )}
      {!data.unavailable && !erpMonth && (
        <Alert tone="info" title="Maosh hisobi 2026-yil dekabrdan boshlangan">
          Bu oyda bonus, jarima va oyni yopish yo'q — faqat avans va oylik yozish mumkin.
        </Alert>
      )}

      <div className="cab-pay-emp-grid">
        <div className="cab-pay-emp-col">
          <Card title="Oylik hisob" description={monthTitle(month)} className="cab-block">
            <BlockState loading={data.loading} error={data.error} unavailable={data.unavailable} rows={6}>
              {() => (
                <>
                  {!pay && (
                    <Alert
                      tone="warning"
                      title="Maosh turi belgilanmagan"
                      action={
                        <Button size="sm" variant="outline" disabled={staffActions.lock !== null} onClick={() => staffDialogs.open('pay', employee)}>
                          Belgilash
                        </Button>
                      }
                    >
                      Belgilangach hisob shu yerda chiqadi. Hozircha barcha ish turlari bo'yicha taxminan: <b>{som(row.work.allPiecePay)}</b>.
                    </Alert>
                  )}
                  {(pay || lines.length > 0) && (
                    <dl className="cab-pay-lines">
                      {lines.map((l) => (
                        <div key={l.key}>
                          <dt>
                            {l.label}
                            {l.detail && <small>{l.detail}</small>}
                          </dt>
                          <dd className={cx(l.value < 0 && 'cab-neg')}>{l.value < 0 ? `−${som(-l.value)}` : som(l.value)}</dd>
                        </div>
                      ))}
                      <div className="is-total">
                        <dt>Jami hisoblangan</dt>
                        <dd>{som(row.accrued)}</dd>
                      </div>
                      {row.advances > 0 && (
                        <div>
                          <dt>Avans</dt>
                          <dd className="cab-neg">−{som(row.advances)}</dd>
                        </div>
                      )}
                      {row.salaryPaid > 0 && (
                        <div>
                          <dt>Oylik berilgan</dt>
                          <dd className="cab-neg">−{som(row.salaryPaid)}</dd>
                        </div>
                      )}
                      <div className={cx('is-result', `is-${result}`)}>
                        <dt>{RESULT_LABEL[result]}</dt>
                        <dd>
                          <Money value={Math.abs(remaining)} size="md" />
                        </dd>
                      </div>
                    </dl>
                  )}
                  {pay && row.accrued > 0 && <PaidMeter accrued={row.accrued} advances={row.advances} salary={row.salaryPaid} />}

                  {canAct && (
                    <div className="cab-pay-actions" role="group" aria-label="Maosh amallari">
                      <Button icon="wallet" variant="outline" disabled={payBlocked} onClick={() => setPayKind('advance')}>
                        Avans
                      </Button>
                      <Button icon="money" variant="outline" disabled={payBlocked} onClick={() => setPayKind('salary')}>
                        Oylik to'lash
                      </Button>
                      {erp && (
                        <>
                          <Button icon="gift" variant="outline" disabled={locked} onClick={() => setAdjKind('bonus')}>
                            Bonus
                          </Button>
                          <Button icon="award" variant="outline" disabled={locked} onClick={() => setAdjKind('reward')}>
                            Mukofot
                          </Button>
                          <Button icon="gavel" variant="outline" disabled={locked} onClick={() => setAdjKind('fine')}>
                            Jarima
                          </Button>
                          <Button icon="verified" className="cab-pay-close" disabled={locked} onClick={() => setClosing(true)}>
                            Oyni yopish
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                  {canAct && actions.cash === 'unknown' && !locked && <Hint icon="clock">{CASH_UNKNOWN}</Hint>}
                  {canAct && erpMonth && actions.cash === 'off' && (
                    <Hint>Bonus, jarima va oyni yopish kassa qoidalari joylangach ochiladi. Avans va oylik kassasiz yoziladi.</Hint>
                  )}
                </>
              )}
            </BlockState>
          </Card>

          {isCurrent && (
            <Card title="Bugun" description="Shu kungi ish — jonli" className="cab-block">
              <BlockState loading={data.loading} error={data.error} unavailable={data.unavailable} rows={2}>
                {() =>
                  !todayWork || todayWork.isEmpty ? (
                    <Empty icon="clock">Bugun hali ish yozilmagan.</Empty>
                  ) : (
                    <div className="cab-pay-today">
                      <ul>
                        {workLines(todayWork, som).map((l) => (
                          <li key={l.label}>
                            <span>{l.label}</span>
                            <b>{l.value}</b>
                          </li>
                        ))}
                      </ul>
                      {showEarned && (
                        <p>
                          Bugungi ishbayi{pay ? '' : ' (taxminiy)'}: <b>{som(earnedOf(todayWork))}</b>
                        </p>
                      )}
                    </div>
                  )
                }
              </BlockState>
            </Card>
          )}
        </div>

        <div className="cab-pay-emp-col">
          <Card
            title="To'lovlar"
            description={row.payments.length === 0 ? 'Bu oy hisobidan hali to\'lov yo\'q' : `${count(row.payments.length, 'ta')} · jami ${som(row.paid)}`}
            className="cab-block"
          >
            <BlockState loading={data.loading} error={data.error} unavailable={data.unavailable} rows={3}>
              {() =>
                row.payments.length === 0 ? (
                  <Empty icon="wallet">Avans yoki oylik berilganda shu yerda ko'rinadi.</Empty>
                ) : (
                  <>
                    <ul className="cab-pay-list">
                      {payments.map((p) => (
                        <li key={p.id}>
                          <span className={cx('cab-pay-list__icon', `is-${p.kind}`)} aria-hidden="true">
                            <Icon name={p.kind === 'advance' ? 'wallet' : 'money'} size={17} />
                          </span>
                          <span className="cab-pay-list__text">
                            <b>{PAYMENT_KIND_LABEL[p.kind]}</b>
                            <span>
                              {[when(p.at), p.method ? `${methodOf(p.method) === 'karta' ? 'karta' : 'naqd'} · kassadan` : 'kassasiz', p.byName, p.note]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </span>
                          <b className="cab-pay-list__sum">{som(p.amount)}</b>
                          {!row.closed && (
                            <IconButton icon="trash" label={`${PAYMENT_KIND_LABEL[p.kind]}ni o'chirish`} size="sm" disabled={locked} onClick={() => setDelPayment(p)} />
                          )}
                        </li>
                      ))}
                    </ul>
                    {row.payments.length > LIST_TOP && (
                      <button type="button" className="cab-more" onClick={() => setAllPayments((v) => !v)}>
                        {allPayments ? 'Qisqartirish' : `Yana ${row.payments.length - LIST_TOP} ta to'lov`}
                      </button>
                    )}
                  </>
                )
              }
            </BlockState>
          </Card>

          {(row.adjustments.length > 0 || (canAct && erp)) && (
            <Card
              title="Bonus, mukofot, jarima"
              description={row.adjustments.length === 0 ? 'Pul harakati emas — oylik hisobiga qo\'shiladi yoki ayiriladi' : count(row.adjustments.length, 'ta yozuv')}
              className="cab-block"
            >
              <BlockState loading={data.loading} error={data.error} unavailable={data.unavailable} rows={2}>
                {() =>
                  row.adjustments.length === 0 ? (
                    <Empty icon="gift">Hali yozuv yo'q. Bonus yoki jarima sababi bilan yoziladi — xodim ilovada ko'radi.</Empty>
                  ) : (
                    <>
                      <ul className="cab-pay-list">
                        {adjustments.map((a) => {
                          const fine = a.kind === 'fine';
                          return (
                            <li key={a.id}>
                              <span className={cx('cab-pay-list__icon', `is-${a.kind}`)} aria-hidden="true">
                                <Icon name={fine ? 'gavel' : a.kind === 'bonus' ? 'gift' : 'award'} size={17} />
                              </span>
                              <span className="cab-pay-list__text">
                                <b>{ADJUSTMENT_META[a.kind].label}</b>
                                <span>{[when(a.at), a.note, a.byName].filter(Boolean).join(' · ')}</span>
                              </span>
                              <b className={cx('cab-pay-list__sum', fine ? 'cab-neg' : 'cab-pos')}>
                                {fine ? '−' : '+'}
                                {som(a.amount)}
                              </b>
                              {!row.closed && (
                                <IconButton icon="trash" label={`${ADJUSTMENT_META[a.kind].label}ni o'chirish`} size="sm" disabled={locked} onClick={() => setDelAdjustment(a)} />
                              )}
                            </li>
                          );
                        })}
                      </ul>
                      {row.adjustments.length > LIST_TOP && (
                        <button type="button" className="cab-more" onClick={() => setAllAdjustments((v) => !v)}>
                          {allAdjustments ? 'Qisqartirish' : `Yana ${row.adjustments.length - LIST_TOP} ta yozuv`}
                        </button>
                      )}
                    </>
                  )
                }
              </BlockState>
            </Card>
          )}
        </div>
      </div>

      <Card
        title="Kunlar bo'yicha"
        description={
          dayRows.length === 0 ? (
            'Bu oyda ish yozilmagan'
          ) : (
            <span className="cab-legend">
              <span>{count(dayRows.length, 'kun ishladi')}</span>
              <KindLegend />
            </span>
          )
        }
        className="cab-block"
      >
        <BlockState loading={data.loading} error={data.error} unavailable={data.unavailable} rows={6}>
          {() =>
            seriesEmpty ? (
              <Empty icon="activity">Bu oyda ish yozilmagan. Ilovada yuvish, qadoqlash, olib kelish yoki topshirish belgilanganda shu yerda ko'rinadi.</Empty>
            ) : (
              <>
                <WorkChart points={series} now={now} onSelect={(d) => setSelectedDay((cur) => (cur === d ? undefined : d))} selectedDay={selectedDay} showEarned={showEarned} />
                {selected ? (
                  <div className="cab-pay-day">
                    <div className="cab-pay-day__head">
                      <b>
                        {dayLabel(selected.day, now)}, {WEEKDAY_NAMES[weekdayOf(selected.day)]}
                      </b>
                      {showEarned && <span>Ishbayi: {som(selected.earned)}</span>}
                      <IconButton icon="close" label="Yopish" size="sm" onClick={() => setSelectedDay(undefined)} />
                    </div>
                    <ul>
                      {workLines(selected.work, som).map((l) => (
                        <li key={l.label}>
                          <span>{l.label}</span>
                          <b>{l.value}</b>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : selectedDay !== undefined ? (
                  <p className="cab-list__note">Tanlangan kunda ish yozilmagan.</p>
                ) : (
                  <p className="cab-list__note">Ustunni bosing — o'sha kunning tarkibi ko'rinadi.</p>
                )}
                <DataTable
                  caption="Kunlar bo'yicha ish"
                  columns={dayColumns}
                  rows={dayTable.slice?.rows ?? null}
                  rowKey={(d) => String(d.day)}
                  sort={dayTable.sort}
                  onSortChange={dayTable.setSort}
                  pagination={dayTable.slice && dayRows.length > DAYS_PAGE ? { slice: dayTable.slice, onPageChange: dayTable.setPage } : undefined}
                  empty={<Empty icon="activity">Ish yozilmagan.</Empty>}
                />
                <p className="cab-list__note">
                  Jami: {count(dayRows.length, 'kun')}
                  {showEarned ? ` · ishbayi ${som(dayRows.reduce((s, d) => s + d.earned, 0))}` : ''}
                  {pay ? '' : ' · maosh turi belgilanmagan — barcha ish turlari bo\'yicha taxminiy'}
                </p>
              </>
            )
          }
        </BlockState>
      </Card>

      <PaymentDialog kind={payKind} row={payKind ? row : null} month={month} kassa={kassa} onClose={() => setPayKind(null)} actions={actions} />
      <AdjustmentDialog kind={adjKind} row={adjKind ? row : null} month={month} onClose={() => setAdjKind(null)} actions={actions} />
      <CloseMonthDialog open={closing} row={row} month={month} current={current} kassa={kassa} onClose={() => setClosing(false)} actions={actions} />
      <ReopenDialog open={reopening} employeeId={id} month={month} onClose={() => setReopening(false)} actions={actions} />
      <DeletePaymentDialog
        payment={delPayment}
        exists={(pid) => data.payments.some((p) => p.id === pid)}
        employeeName={row.name}
        onClose={() => setDelPayment(null)}
        actions={actions}
      />
      <DeleteAdjustmentDialog
        adjustment={delAdjustment}
        exists={(aid) => data.adjustments.some((a) => a.id === aid)}
        onClose={() => setDelAdjustment(null)}
        actions={actions}
      />
      {staffDialogs.element}
    </div>
  );
}
