import { type ReactNode, useState } from 'react';

import { cx } from '@/components/ui/logic';
import { num } from '@/lib/cabinet/format';
import {
  type ColKind,
  dateTimeText,
  figureText,
  formatCell,
  type ReportCell,
  type ReportDoc,
  type ReportSection,
  type ReportTable,
} from '@/lib/cabinet/report';

/** Ekranda jadval shuncha qatordan keyin yig'iladi; chop etishda — hammasi. */
export const SCREEN_ROWS = 25;

const NUMERIC: ReadonlySet<ColKind> = new Set(['money', 'int', 'percent']);

function cellClass(kind: ColKind, v: ReportCell): string | undefined {
  return cx(NUMERIC.has(kind) && 'is-num', typeof v === 'number' && kind === 'money' && v < -0.5 && 'is-neg') || undefined;
}

function DocTable({ t }: { t: ReportTable }) {
  const [open, setOpen] = useState(false);
  const folded = t.rows.length > SCREEN_ROWS && !open;
  return (
    <div className="cab-doc__table">
      <h3 className="cab-doc__h3">
        {t.title}
        {t.rows.length > 0 && <span className="cab-doc__count">{num(t.rows.length)} qator</span>}
      </h3>
      {t.rows.length === 0 ? (
        <p className="cab-doc__empty">{t.empty}</p>
      ) : (
        <div className="cab-doc__scroll" tabIndex={0} role="region" aria-label={t.title}>
          <table>
            <thead>
              <tr>
                {t.columns.map((c) => (
                  <th key={c.header} scope="col" className={NUMERIC.has(c.kind) ? 'is-num' : undefined}>
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r, i) => (
                <tr key={i} className={folded && i >= SCREEN_ROWS ? 'is-folded' : undefined}>
                  {t.columns.map((c, ci) => (
                    <td key={ci} className={cellClass(c.kind, r[ci] ?? null)}>
                      {formatCell(c.kind, r[ci] ?? null)}
                    </td>
                  ))}
                </tr>
              ))}
              {t.totals && (
                <tr className="is-total">
                  {t.columns.map((c, ci) => (
                    <td key={ci} className={cellClass(c.kind, t.totals![ci] ?? null)}>
                      {formatCell(c.kind, t.totals![ci] ?? null)}
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {t.rows.length > SCREEN_ROWS && (
        <button type="button" className="cab-doc__more" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
          {open ? 'Qisqartirish' : `Yana ${num(t.rows.length - SCREEN_ROWS)} qatorni ko'rsatish`}
        </button>
      )}
    </div>
  );
}

function DocSection({ s, multi, footer }: { s: ReportSection; multi: boolean; footer?: ReactNode }) {
  const groups = s.groups.filter((g) => g.items.length > 0);
  return (
    <section className={cx('cab-doc__section', s.wide && 'is-wide')} aria-label={s.title}>
      {multi && (
        <header className="cab-doc__section-head">
          <h2 className="cab-doc__h2">{s.title}</h2>
          <p>{s.scope}</p>
        </header>
      )}
      {groups.length > 0 && (
        <div className="cab-doc__groups">
          {groups.map((g) => (
            <div key={g.title} className="cab-doc__group">
              <h3 className="cab-doc__h3">{g.title}</h3>
              <dl>
                {g.items.map((x, i) => (
                  <div key={i} className={cx(x.strong && 'is-strong', x.indent && 'is-indent')}>
                    <dt>{x.label}</dt>
                    <dd className={cx(typeof x.value === 'number' && x.kind === 'money' && x.value < -0.5 && 'is-neg')}>{figureText(x)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      )}
      {s.tables.map((t) => (
        <DocTable key={t.id} t={t} />
      ))}
      {s.notes.length > 0 && (
        <ul className="cab-doc__notes">
          {s.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {footer}
    </section>
  );
}

/**
 * Hisobot hujjati — qog'oz ko'rinishida (tungi rejimda ham oq varaq).
 * Chop etish va "PDF sifatida saqlash" aynan shu elementdan: sarlavha
 * har sahifada takrorlanadi, keng jadvalli bo'lim yotiq sahifada.
 */
export function ReportDocument({ doc }: { doc: ReportDoc }) {
  // Bitta bo'lim — sarlavha hujjatning o'zida (bo'lim sarlavhasi takrorlanmaydi).
  const multi = doc.sections.length > 1;
  const footer = (
    <footer className="cab-doc__foot">
      CSCRM · cscrm.uz — raqamlar ilovadagi hisob bilan bir xil. {doc.business}, {dateTimeText(doc.generatedAt)}.
    </footer>
  );
  return (
    // Bitta keng bo'lim — butun hujjat yotiq sahifada (sarlavha alohida varaqda qolmasin).
    <article className={cx('cab-doc', doc.sections.length === 1 && doc.sections[0]!.wide && 'is-wide')} aria-label={`${doc.title} — ${doc.period}`}>
      <header className="cab-doc__head">
        <div className="cab-doc__brand" aria-hidden="true">
          CS<span>CRM</span>
        </div>
        <div className="cab-doc__titles">
          <p className="cab-doc__business">{doc.business}</p>
          <h1 className="cab-doc__h1">{doc.title}</h1>
          <p className="cab-doc__period">{doc.period}</p>
        </div>
        <p className="cab-doc__meta">
          Yaratildi
          <br />
          <strong>{dateTimeText(doc.generatedAt)}</strong>
        </p>
      </header>

      {multi && (
        <nav className="cab-doc__toc" aria-label="Mundarija">
          <h2 className="cab-doc__h3">Mundarija</h2>
          <ol>
            {doc.sections.map((s) => (
              <li key={s.id}>
                <span>{s.title}</span>
                <span className="cab-doc__toc-value">
                  {s.headline.label}: {s.headline.kind === 'money' ? `${num(Math.round(s.headline.value))} so'm` : num(s.headline.value)}
                </span>
              </li>
            ))}
          </ol>
        </nav>
      )}

      {doc.notes.length > 0 && (
        <ul className="cab-doc__notes is-warning">
          {doc.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      {doc.sections.length === 0 && <p className="cab-doc__empty">Hisobotga kiradigan ma'lumot yo'q.</p>}

      {/* Yakuniy yozuv oxirgi bo'lim ICHIDA: bo'lim yotiq sahifada bo'lsa,
          yozuv alohida tik varaqqa tushib qolmaydi. */}
      {doc.sections.map((s, i) => (
        <DocSection key={s.id} s={s} multi={multi} footer={i === doc.sections.length - 1 ? footer : undefined} />
      ))}
      {doc.sections.length === 0 && footer}
    </article>
  );
}
