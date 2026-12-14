/**
 * Hisobot → Excel kitobi.
 *
 *  * "Xulosa" varag'i — har bo'limning asosiy raqamlari va kichik
 *    jadvallari (turkumlar, tarkib, qo'llardagi pul…);
 *  * har bir katta jadval — ALOHIDA varaq: sarlavha qatori qotirilgan,
 *    filtr tugmalari bor, oxirida "Jami". Raqamlar raqam bo'lib yoziladi
 *    (pul — `#,##0`, sana — `dd.mm.yyyy`), Excelda yig'ish va saralash
 *    to'g'ridan-to'g'ri ishlaydi.
 */
import { type ColKind, dateTimeText, formatCell, type ReportCell, type ReportDoc, type ReportFigure, type ReportSection, type ReportTable } from './report';
import { colName, excelSerial, type XCell, type XRow, type XSheet, type XStyle, type XWorkbook } from './xlsx';

const NUMERIC: ReadonlySet<ColKind> = new Set(['money', 'int', 'percent']);

/** Jadval katagi → Excel katagi (sana — seriya raqami, pul — raqam). */
export function xCell(kind: ColKind, v: ReportCell): XCell | null {
  if (v === null) return null;
  if (typeof v === 'string') return v ? { v, s: 'text' } : null;
  if (!Number.isFinite(v)) return null;
  switch (kind) {
    case 'money':
      return { v, s: 'money' };
    case 'int':
      return { v, s: 'int' };
    case 'id':
      return { v, s: 'id' };
    case 'percent':
      return { v, s: 'percent' };
    case 'date':
      return v > 0 ? { v: excelSerial(v), s: 'date' } : null;
    case 'datetime':
      return v > 0 ? { v: excelSerial(v), s: 'datetime' } : null;
    default:
      return { v: String(v), s: 'text' };
  }
}

function headerRow(t: ReportTable): XRow {
  return { cells: t.columns.map((c) => ({ v: c.header, s: NUMERIC.has(c.kind) ? 'headerNum' : 'header' })), height: 30 };
}

/**
 * "Jami" qatori. [range] berilsa (alohida varaq) — pul va son ustunlari
 * `SUBTOTAL(9, …)` formulasi: Excelda filtr qo'yilsa, jami faqat
 * ko'rinib turgan qatorlarni qo'shadi. Hisoblangan qiymat ham yoziladi.
 */
function totalsRow(t: ReportTable, range?: { first: number; last: number }): XRow | null {
  if (!t.totals) return null;
  return {
    cells: t.columns.map((c, i): XCell => {
      const v = t.totals![i] ?? null;
      if (typeof v === 'number' && (c.kind === 'money' || c.kind === 'int')) {
        const col = colName(i + 1);
        return range ? { v, s: 'totalMoney', f: `SUBTOTAL(9,${col}${range.first}:${col}${range.last})` } : { v, s: 'totalMoney' };
      }
      // Ulush va boshqa raqamlar jami qatorida — matn ("100%").
      if (typeof v === 'number') return { v: formatCell(c.kind, v), s: 'totalText' };
      return { v, s: 'totalText' };
    }),
  };
}

function dataRows(t: ReportTable): XRow[] {
  return t.rows.map((r) => ({ cells: t.columns.map((c, i) => xCell(c.kind, r[i] ?? null)) }));
}

function figureCells(f: ReportFigure): (XCell | null)[] {
  const label: XStyle = f.strong ? 'textStrong' : f.indent ? 'labelIndent' : 'label';
  let value: XCell | null;
  if (f.value === null) value = { v: '—', s: 'text' };
  else if (typeof f.value === 'string') value = { v: f.value, s: f.strong ? 'textStrong' : 'text' };
  else if (f.kind === 'percent') value = { v: f.value, s: 'percent' };
  else value = { v: f.value, s: f.strong ? 'valueStrong' : 'value' };
  return [{ v: f.label, s: label }, value];
}

const blank: XRow = { cells: [] };

function head(title: string, subtitle: string, generatedAt: number): XRow[] {
  return [
    { cells: [{ v: title, s: 'title' }], height: 26 },
    { cells: [{ v: subtitle, s: 'subtitle' }] },
    { cells: [{ v: `Yaratildi: ${dateTimeText(generatedAt)} · CSCRM (cscrm.uz)`, s: 'subtitle' }] },
    blank,
  ];
}

/** "Xulosa": bo'limlar raqamlari va kichik jadvallari ketma-ket. */
function summarySheet(doc: ReportDoc): XSheet {
  const rows: XRow[] = head(doc.title, `${doc.business} · ${doc.period}`, doc.generatedAt);
  const widths = [46, 18];
  const multi = doc.sections.length > 1;
  for (const s of doc.sections) {
    if (multi) {
      rows.push({ cells: [{ v: s.title, s: 'section' }], height: 20 });
      if (s.scope !== doc.period) rows.push({ cells: [{ v: s.scope, s: 'subtitle' }] });
    }
    for (const g of s.groups) {
      if (g.items.length === 0) continue;
      rows.push({ cells: [{ v: g.title, s: 'section' }] });
      for (const f of g.items) rows.push({ cells: figureCells(f) });
      rows.push(blank);
    }
    for (const t of s.tables) {
      if (t.sheet) continue;
      rows.push({ cells: [{ v: t.title, s: 'section' }] });
      rows.push(headerRow(t));
      if (t.rows.length === 0) rows.push({ cells: [{ v: t.empty, s: 'note' }] });
      else rows.push(...dataRows(t));
      const total = totalsRow(t);
      if (total && t.rows.length > 0) rows.push(total);
      rows.push(blank);
      t.columns.forEach((c, i) => {
        widths[i] = Math.max(widths[i] ?? 0, i === 0 ? 0 : c.width);
      });
    }
    for (const n of s.notes) rows.push({ cells: [{ v: n, s: 'note' }] });
    if (s.notes.length > 0) rows.push(blank);
    if (multi) rows.push(blank);
  }
  for (const n of doc.notes) rows.push({ cells: [{ v: n, s: 'note' }] });
  return { name: 'Xulosa', widths, rows };
}

/** Katta jadval — alohida varaq: 4-qator sarlavha (qotirilgan, filtr bilan). */
function detailSheet(doc: ReportDoc, s: ReportSection, t: ReportTable): XSheet {
  const rows: XRow[] = [
    { cells: [{ v: t.title, s: 'title' }], height: 26 },
    { cells: [{ v: `${doc.business} · ${s.scope} · yaratildi ${dateTimeText(doc.generatedAt)}`, s: 'subtitle' }] },
    blank,
    headerRow(t),
  ];
  const headerAt = rows.length;
  if (t.rows.length === 0) {
    rows.push({ cells: [{ v: t.empty, s: 'note' }] });
  } else {
    rows.push(...dataRows(t));
    const total = totalsRow(t, { first: headerAt + 1, last: headerAt + t.rows.length });
    if (total) rows.push(total);
  }
  const hasData = t.rows.length > 0;
  return {
    name: t.sheet ?? t.title,
    widths: t.columns.map((c) => c.width),
    rows,
    freezeRows: headerAt,
    ...(hasData ? { filter: { headerRow: headerAt, lastRow: headerAt + t.rows.length, cols: t.columns.length } } : {}),
    printTitleRow: headerAt,
    landscape: !!s.wide || t.columns.length > 7,
  };
}

export function reportWorkbook(doc: ReportDoc): XWorkbook {
  const sheets: XSheet[] = [summarySheet(doc)];
  for (const s of doc.sections) for (const t of s.tables) if (t.sheet) sheets.push(detailSheet(doc, s, t));
  return { sheets, title: `${doc.title} — ${doc.business}`, created: doc.generatedAt };
}
