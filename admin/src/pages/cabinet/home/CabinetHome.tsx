import { useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { Alert, ButtonLink, ChartCard } from '@/components/ui';
import { useNow } from '@/lib/cabinet/data/provider';
import { useCabinetData } from '@/lib/cabinet/data/store';
import { useDashboard } from '@/lib/cabinet/data/useDashboard';
import { som } from '@/lib/cabinet/format';
import { dayLabel, dayPeriod, dayStartOf, type Period, periodFromParams, periodToParams, weekdayOf, WEEKDAY_NAMES } from '@/lib/cabinet/time';
import { useOwnerAuth } from '@/lib/owner-auth';

import { reportsHref } from '../reports/link';
import { Sheet } from '../Sheet';
import { DebtBlock, ExpensesBlock, IncomeMixBlock, KassaBlock, QualityBlock, SalesBlock, TeamBlock, WorkBlock } from './blocks';
import { DailyChart, SERIES } from './DailyChart';
import { KpiGrid, NetHero } from './Hero';
import { isListId, ListContent, listSubtitle, listTitle, type ListId } from './lists';
import { PeriodBar } from './PeriodBar';

const LIST_PARAM = 'royxat';

/**
 * Biznes boshqaruvi — bosh sahifa.
 *
 * Istalgan kun (yoki oraliq, oy) uchun to'liq hisobot: davr URL'da,
 * ma'lumot bazadan JONLI. Har bir raqam bosilsa — uning tafsiloti
 * (sahifalangan ro'yxat) ochiladi.
 */
export function CabinetHome() {
  const { profile } = useOwnerAuth();
  const { store, now: nowSource } = useCabinetData();
  const now = useNow(nowSource);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const openedHere = useRef(false);

  // `now` har daqiqada yangilanadi, davr esa faqat URL yoki KUN
  // o'zgarganda qayta hisoblanadi (bir xil davr — bir xil obyekt): aks
  // holda har daqiqada barcha so'rovlar yangidan ochilardi. `now` ning
  // o'zi bog'liqlik emas — kun chegarasi `today` orqali kuzatiladi.
  const today = dayStartOf(now);
  const search = params.toString();
  const period = useMemo(() => periodFromParams(new URLSearchParams(search), today), [search, today]);

  const d = useDashboard(period, now);

  const listParam = params.get(LIST_PARAM);
  const openList: ListId | null = isListId(listParam) ? listParam : null;

  const setPeriod = useCallback(
    (p: Period) => {
      const next = new URLSearchParams(periodToParams(p, now));
      setParams(next, { replace: false });
      openedHere.current = false;
    },
    [now, setParams],
  );

  const open = useCallback(
    (id: ListId) => {
      const next = new URLSearchParams(params);
      next.set(LIST_PARAM, id);
      setParams(next);
      openedHere.current = true;
    },
    [params, setParams],
  );

  const close = useCallback(() => {
    // Panelni shu sahifada ochgan bo'lsak — tarixdan qaytamiz (telefonda
    // "orqaga" ham shunday ishlaydi); havola bilan kelgan bo'lsa — tozalaymiz.
    if (openedHere.current) {
      openedHere.current = false;
      navigate(-1);
      return;
    }
    const next = new URLSearchParams(params);
    next.delete(LIST_PARAM);
    setParams(next, { replace: true });
  }, [navigate, params, setParams]);

  const trend = d.trend.data;
  // Grafikdagi hamma kunlar bo'sh bo'lsa — tekis chiziq emas, izoh.
  const trendEmpty = !!trend && trend.every((p) => p.income === 0 && p.expenses === 0 && p.piece === 0);
  const selectDay = useCallback((day: number) => setPeriod(dayPeriod(day)), [setPeriod]);

  return (
    <div className="cab-home">
      <header className="cab-home__head">
        <div>
          <p className="cab-home__eyebrow">{profile?.name ?? 'Biznes'}</p>
          <h1 className="cab-home__title">Biznes boshqaruvi</h1>
          <p className="cab-home__sub">
            {dayLabel(now, now)}, {WEEKDAY_NAMES[weekdayOf(now)]} · barcha raqamlar ilovadagi hisob bilan bir xil
          </p>
        </div>
        <ButtonLink to={reportsHref(periodToParams(period, now))} variant="outline" icon="download">
          Hisobot (Excel, PDF)
        </ButtonLink>
      </header>

      <div className="cab-sticky">
        <PeriodBar period={period} now={now} onChange={setPeriod} />
      </div>

      {d.denied && (
        <Alert tone="danger" title="Ma'lumotni o'qishga ruxsat berilmadi">
          Hisobingizdan chiqib, ilovadagi login va parol bilan qayta kiring. Takrorlansa — qo'llab-quvvatlash xizmatiga yozing.
        </Alert>
      )}

      <section className="cab-top" aria-label="Asosiy ko'rsatkichlar">
        <NetHero d={d} onOpen={open} />
        <KpiGrid d={d} onOpen={open} />
      </section>

      <ChartCard
        title="Kunlik dinamika"
        description={
          !trendEmpty && (
          <span className="cab-legend">
            <span><i className="is-bar" style={{ background: SERIES.income.color }} />{SERIES.income.label}</span>
            <span><i className="is-line" style={{ background: SERIES.net.color }} />{SERIES.net.label}</span>
            <span className="cab-legend__hint">Kunni bosing — o'sha kun hisoboti ochiladi</span>
          </span>
          )
        }
        status={d.trend.error ? 'error' : !trend ? 'loading' : trendEmpty ? 'empty' : 'ready'}
        {...(d.trend.error ? { error: d.trend.error } : {})}
        emptyTitle="Bu kunlarda pul harakati yo'q"
        emptyDescription="Ilovada buyurtma topshirilganda yoki chiqim yozilganda kunlik grafik shu yerda paydo bo'ladi."
        onRetry={() => store.retryFailed()}
        height={260}
        table={
          trend
            ? {
                columns: ['Kun', 'Tushum', 'Chiqim', 'Ishbayi', 'Sof tushum'],
                rows: trend
                  .filter((p) => !p.future)
                  .map((p) => [dayLabel(p.day, now), som(p.income), som(p.expenses), som(p.piece), som(p.net)]),
              }
            : undefined
        }
      >
        {trend && <DailyChart points={trend} now={now} highlightPeriod={period.kind === 'day'} onSelect={selectDay} />}
      </ChartCard>

      {/* Kompyuterda: "Ish jarayoni" to'liq kenglikda, qolganlari ikki
          mustaqil ustunda (qisqa karta yonida bo'shliq qolmaydi).
          Telefonda: bitta ustun, muhimlik tartibida (cab-o1…o8). */}
      <div className="cab-flow">
        <div className="cab-slot is-wide cab-o3"><WorkBlock d={d} onOpen={open} /></div>
        <div className="cab-col">
          <div className="cab-slot cab-o1"><SalesBlock d={d} onOpen={open} /></div>
          <div className="cab-slot cab-o5"><ExpensesBlock d={d} onOpen={open} /></div>
          <div className="cab-slot cab-o7"><TeamBlock d={d} onOpen={open} /></div>
        </div>
        <div className="cab-col">
          <div className="cab-slot cab-o2"><IncomeMixBlock d={d} onOpen={open} /></div>
          <div className="cab-slot cab-o4"><KassaBlock d={d} onOpen={open} /></div>
          <div className="cab-slot cab-o6"><DebtBlock d={d} onOpen={open} /></div>
          <div className="cab-slot cab-o8"><QualityBlock d={d} /></div>
        </div>
      </div>

      <Sheet open={openList !== null} onClose={close} title={openList ? listTitle(openList) : ''} subtitle={openList ? listSubtitle(openList, d) : undefined}>
        {openList && <ListContent id={openList} d={d} />}
      </Sheet>
    </div>
  );
}
