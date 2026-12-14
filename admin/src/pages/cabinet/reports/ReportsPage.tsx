import { useCallback, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { Icon, type IconName } from '@/components/Icon';
import { Alert, Button, Card, Skeleton, useToast } from '@/components/ui';
import { cx } from '@/components/ui/logic';
import { useNow } from '@/lib/cabinet/data/provider';
import { useCabinetData, useOnline } from '@/lib/cabinet/data/store';
import { downloadBytes } from '@/lib/cabinet/download';
import { num } from '@/lib/cabinet/format';
import { parseMonthKey } from '@/lib/cabinet/payroll';
import { periodText, REPORT_IDS, REPORT_META, reportFileName, type ReportDoc, type ReportId } from '@/lib/cabinet/report';
import { reportWorkbook } from '@/lib/cabinet/report-xlsx';
import { dayStartOf, monthLabel, type Period, periodFromParams, periodToParams } from '@/lib/cabinet/time';
import { buildXlsx, XLSX_MIME } from '@/lib/cabinet/xlsx';
import { useOwnerAuth } from '@/lib/owner-auth';

import { Money } from '../home/parts';
import { PeriodBar } from '../home/PeriodBar';
import { type SectionState, useReportData } from './data';
import { DocViewer } from './DocViewer';
import { ReportDocument } from './ReportDocument';

const DOC_PARAM = 'hujjat';
type DocId = ReportId | 'toliq';

export const isDocId = (v: string | null): v is DocId => v === 'toliq' || (REPORT_IDS as readonly string[]).includes(v ?? '');

const ICON: Record<ReportId, IconName> = {
  umumiy: 'chart',
  tushum: 'arrow-down',
  chiqim: 'arrow-up',
  buyurtma: 'orders',
  xizmat: 'sparkle',
  xodim: 'people',
  kassa: 'money',
  maosh: 'wallet',
  qarz: 'clock',
};

const idsOf = (id: DocId): ReportId[] => (id === 'toliq' ? [...REPORT_IDS] : [id]);

const OFFLINE_NOTE = 'Hisobot tuzilganda internet uzilgan edi — raqamlar oxirgi ma\'lum holat (aloqa tiklangach qayta yuklab oling).';

/** Kartochka ostidagi davr: maosh — oy, qarz — hozirgi holat, qolgani — tanlangan davr. */
function scopeOf(id: ReportId, state: SectionState, period: Period, payrollMonth: string): string {
  if (state.kind === 'ready') return state.section.scope;
  if (id === 'maosh') {
    const ym = parseMonthKey(payrollMonth);
    return ym ? `${monthLabel(ym.y, ym.m)} — oy hisobi` : payrollMonth;
  }
  if (id === 'qarz') return 'Hozirgi holat';
  return periodText(period);
}

function CardBody({ state, onRetry }: { state: SectionState; onRetry: () => void }) {
  if (state.kind === 'loading') {
    return (
      <div className="cab-rep-card__figure" aria-busy="true">
        <Skeleton width="45%" height={12} />
        <Skeleton width="70%" height={26} />
        <Skeleton width="35%" height={12} />
      </div>
    );
  }
  if (state.kind === 'off') {
    return (
      <div className="cab-state is-off">
        <Icon name="lock" size={18} />
        <p>{state.message}</p>
      </div>
    );
  }
  if (state.kind === 'error') {
    return (
      <div className="cab-state is-error" role="alert">
        <Icon name="error" size={18} />
        <p>{state.message}</p>
        <Button size="sm" variant="outline" icon="refresh" onClick={onRetry}>
          Qayta urinish
        </Button>
      </div>
    );
  }
  const h = state.section.headline;
  return (
    <div className="cab-rep-card__figure">
      <span className="cab-rep-card__label">{h.label}</span>
      {h.kind === 'money' ? <Money value={h.value} size="lg" /> : <span className="cab-rep-card__int">{num(h.value)} ta</span>}
      <span className="cab-rep-card__count">{state.section.count}</span>
    </div>
  );
}

function ReportCard({
  id,
  state,
  scope,
  busy,
  onExcel,
  onOpen,
  onRetry,
}: {
  id: ReportId;
  state: SectionState;
  scope: string;
  busy: boolean;
  onExcel: () => void;
  onOpen: () => void;
  onRetry: () => void;
}) {
  const meta = REPORT_META[id];
  const ready = state.kind === 'ready';
  const titleId = `cab-rep-${id}`;
  return (
    <article className={cx('cab-rep-card', !ready && state.kind !== 'loading' && 'is-muted')} aria-labelledby={titleId}>
      <div className="cab-rep-card__head">
        <span className={cx('cab-rep-card__icon', `is-${id}`)} aria-hidden="true">
          <Icon name={ICON[id]} size={20} />
        </span>
        <div className="cab-rep-card__titles">
          <h2 id={titleId} className="cab-rep-card__title">
            {meta.title}
          </h2>
          <p className="cab-rep-card__desc">{meta.description}</p>
        </div>
      </div>
      <CardBody state={state} onRetry={onRetry} />
      <p className="cab-rep-card__scope">
        <Icon name="calendar" size={14} />
        {scope}
      </p>
      <div className="cab-rep-card__actions">
        <Button variant="secondary" size="sm" icon="download" disabled={!ready} loading={busy} onClick={onExcel} aria-label={`${meta.title} — Excel yuklab olish`}>
          Excel
        </Button>
        <Button variant="outline" size="sm" icon="doc" disabled={!ready} onClick={onOpen} aria-label={`${meta.title} — PDF ko'rish`}>
          PDF
        </Button>
      </div>
    </article>
  );
}

/**
 * Hisobotlar — istalgan kun, oraliq yoki oy uchun Excel va PDF.
 *
 * Fayl shu qurilmaning o'zida tayyorlanadi (ma'lumot hech qayerga
 * yuborilmaydi). Davr URL'da (bosh sahifa bilan bir xil), ochiq hujjat
 * ham (`?hujjat=`): havolani saqlasa yoki yuborsa — o'sha hisobot ochiladi.
 */
export function ReportsPage() {
  const { profile } = useOwnerAuth();
  const { store, now: nowSource } = useCabinetData();
  const now = useNow(nowSource);
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const openedHere = useRef(false);
  const inFlight = useRef(false);
  const [busy, setBusy] = useState<DocId | null>(null);

  // Davr faqat URL yoki KUN o'zgarganda qayta hisoblanadi (bosh sahifadagidek).
  const today = dayStartOf(now);
  const search = params.toString();
  const period = useMemo(() => periodFromParams(new URLSearchParams(search), today), [search, today]);
  const business = profile?.name?.trim() || 'Biznes';

  const data = useReportData(period, now, business);
  const { d, states, payrollMonth, settled } = data;
  const online = useOnline();
  const offline = online === false;
  // Aloqa yo'q bo'lsa — hujjatning o'zida ham aytiladi (qog'ozga chiqqanda ham ko'rinsin).
  const report = useCallback(
    (ids: readonly ReportId[]): ReportDoc => {
      const doc = data.report(ids);
      return offline ? { ...doc, notes: [OFFLINE_NOTE, ...doc.notes] } : doc;
    },
    [data.report, offline],
  );

  const docParam = params.get(DOC_PARAM);
  const openDoc: DocId | null = isDocId(docParam) ? docParam : null;

  const setPeriod = useCallback(
    (p: Period) => {
      setParams(new URLSearchParams(periodToParams(p, now)));
      openedHere.current = false;
    },
    [now, setParams],
  );

  const open = useCallback(
    (id: DocId) => {
      const next = new URLSearchParams(params);
      next.set(DOC_PARAM, id);
      setParams(next);
      openedHere.current = true;
    },
    [params, setParams],
  );

  const cameWithDoc = (location.state as { docBack?: boolean } | null)?.docBack === true;
  const close = useCallback(() => {
    // Shu sahifada yoki boshqa sahifadagi "Hisobot" tugmasidan ochilgan
    // bo'lsa — tarixdan qaytamiz (telefondagi "orqaga" ham shunday).
    if (openedHere.current || cameWithDoc) {
      openedHere.current = false;
      navigate(-1);
      return;
    }
    const next = new URLSearchParams(params);
    next.delete(DOC_PARAM);
    setParams(next, { replace: true });
  }, [cameWithDoc, navigate, params, setParams]);

  const fileName = useCallback(
    (id: DocId, ext: string) => reportFileName(business, idsOf(id), period, payrollMonth, ext),
    [business, period, payrollMonth],
  );

  const excel = useCallback(
    async (id: DocId) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setBusy(id);
      try {
        const doc = report(idsOf(id));
        const bytes = await buildXlsx(reportWorkbook(doc));
        const name = fileName(id, 'xlsx');
        downloadBytes(bytes, name, XLSX_MIME);
        toast.success('Excel fayl tayyor', name);
      } catch (e) {
        toast.error('Excel faylni tayyorlab bo\'lmadi', e instanceof Error ? e.message : 'Qaytadan urinib ko\'ring.');
      } finally {
        inFlight.current = false;
        setBusy(null);
      }
    },
    [report, fileName, toast],
  );

  const retry = useCallback(() => store.retryFailed(), [store]);

  const readyIds = REPORT_IDS.filter((id) => states[id].kind === 'ready');
  const fullReady = settled && readyIds.length > 0;
  const sheetCount = 1 + readyIds.reduce((s, id) => {
    const st = states[id];
    return s + (st.kind === 'ready' ? st.section.tables.filter((t) => t.sheet).length : 0);
  }, 0);
  const offIds = REPORT_IDS.filter((id) => states[id].kind === 'off');
  const errorIds = REPORT_IDS.filter((id) => states[id].kind === 'error');

  const docReady = openDoc === null ? false : openDoc === 'toliq' ? settled : states[openDoc].kind !== 'loading';
  const doc: ReportDoc | null = useMemo(() => (openDoc && docReady ? report(idsOf(openDoc)) : null), [openDoc, docReady, report]);

  const f = d.finance.data;
  const k = d.kpis.data;

  return (
    <div className="cab-home cab-reports">
      <header className="cab-home__head">
        <div>
          <p className="cab-home__eyebrow">{business}</p>
          <h1 className="cab-home__title">Hisobotlar</h1>
          <p className="cab-home__sub">Excel va PDF — istalgan kun, oraliq yoki oy uchun · raqamlar bosh sahifa bilan bir xil</p>
        </div>
      </header>

      <div className="cab-sticky">
        <PeriodBar period={period} now={now} onChange={setPeriod} />
      </div>

      {d.denied && (
        <Alert tone="danger" title="Ma'lumotni o'qishga ruxsat berilmadi">
          Hisobingizdan chiqib, ilovadagi login va parol bilan qayta kiring. Takrorlansa — qo'llab-quvvatlash xizmatiga yozing.
        </Alert>
      )}

      <Card className="cab-rep-hero">
        <div className="cab-rep-hero__grid">
          <div className="cab-rep-hero__main">
            <span className="cab-rep-hero__icon" aria-hidden="true">
              <Icon name="doc" size={26} />
            </span>
            <div className="cab-rep-hero__titles">
              <p className="cab-rep-hero__eyebrow">To'liq hisobot</p>
              <h2 className="cab-rep-hero__title">{periodText(period)}</h2>
              <p className="cab-rep-hero__sub">
                {fullReady
                  ? `${readyIds.length} bo'lim · Excelda ${sheetCount} varaq · PDF — A4`
                  : 'Barcha bo\'limlar bitta faylda: moliya, buyurtmalar, xodimlar, kassa, maosh va qarzlar'}
              </p>
            </div>
          </div>

          <dl className="cab-rep-hero__figures">
            <div>
              <dt>Tushum</dt>
              <dd>{f ? <Money value={f.income.total} size="md" /> : <Skeleton width="80%" height={20} />}</dd>
            </div>
            <div>
              <dt>Chiqim</dt>
              <dd>{f ? <Money value={f.expenses} size="md" /> : <Skeleton width="70%" height={20} />}</dd>
            </div>
            <div>
              <dt>Sof tushum</dt>
              <dd>{f ? <Money value={f.net} size="md" /> : <Skeleton width="80%" height={20} />}</dd>
            </div>
            <div>
              <dt>Topshirildi</dt>
              <dd>{k ? <span className="cab-rep-hero__int">{num(k.delivered)} ta</span> : <Skeleton width="50%" height={20} />}</dd>
            </div>
          </dl>

          <div className="cab-rep-hero__actions">
            <Button size="lg" icon="download" disabled={!fullReady} loading={busy === 'toliq'} onClick={() => void excel('toliq')}>
              Excel yuklab olish
            </Button>
            <Button size="lg" variant="outline" icon="doc" disabled={!fullReady} onClick={() => open('toliq')}>
              PDF ko'rish
            </Button>
          </div>
        </div>

        {(!settled || offline || offIds.length > 0 || errorIds.length > 0) && (
          <div className="cab-rep-hero__status" role="status">
            {offline && (
              <p className="is-warning">
                <Icon name="offline" size={14} />
                Internet uzilgan — hisobot oxirgi ma'lum ma'lumotdan tuziladi.
              </p>
            )}
            {!settled && (
              <p>
                <Icon name="clock" size={14} />
                Ma'lumot yuklanmoqda — tayyor bo'lgach tugmalar yoqiladi.
              </p>
            )}
            {offIds.length > 0 && (
              <p>
                <Icon name="lock" size={14} />
                Kiritilmaydi (bazada hali ochilmagan): {offIds.map((id) => REPORT_META[id].title).join(', ')}.
              </p>
            )}
            {errorIds.length > 0 && (
              <p className="is-error">
                <Icon name="error" size={14} />
                Yuklanmadi: {errorIds.map((id) => REPORT_META[id].title).join(', ')}.
                <button type="button" className="cab-link-btn" onClick={retry}>
                  Qayta urinish
                </button>
              </p>
            )}
          </div>
        )}
      </Card>

      <section className="cab-rep-grid" aria-label="Bo'limlar bo'yicha hisobotlar">
        {REPORT_IDS.map((id) => (
          <ReportCard
            key={id}
            id={id}
            state={states[id]}
            scope={scopeOf(id, states[id], period, payrollMonth)}
            busy={busy === id}
            onExcel={() => void excel(id)}
            onOpen={() => open(id)}
            onRetry={retry}
          />
        ))}
      </section>

      <p className="cab-reports__foot">
        <Icon name="shield" size={14} />
        Fayllar shu qurilmaning o'zida tayyorlanadi — ma'lumot hech qayerga yuborilmaydi. Excelda har jadval alohida varaqda: filtr,
        qotirilgan sarlavha va filtrga mos "Jami".
      </p>

      {openDoc && (
        <DocViewer
          title={openDoc === 'toliq' ? 'To\'liq hisobot' : REPORT_META[openDoc].title}
          subtitle={`${business} · ${doc ? doc.period : periodText(period)}`}
          fileBase={fileName(openDoc, 'pdf').replace(/\.pdf$/, '')}
          ready={!!doc}
          onClose={close}
          onExcel={() => void excel(openDoc)}
          excelBusy={busy === openDoc}
        >
          {doc && <ReportDocument doc={doc} />}
        </DocViewer>
      )}
    </div>
  );
}
