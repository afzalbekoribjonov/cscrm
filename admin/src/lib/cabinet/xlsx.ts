/**
 * Excel (.xlsx) fayl yozuvchisi — tashqi kutubxonasiz.
 *
 * XLSX — ichida XML fayllar bo'lgan ZIP arxiv (Office Open XML). Bu
 * yerda faqat hisobotga kerakli qismi: varaqlar, qatorlar, raqam/sana
 * formatlari, ustun kengligi, qotirilgan sarlavha, filtr va chop etish
 * sozlamasi. Raqamlar RAQAM bo'lib yoziladi (matn emas) — Excelda
 * yig'ish, saralash va filtrlash ishlaydi.
 *
 * Elementlar tartibi OOXML sxemasidagidek (Excel tartibga qattiq qaraydi:
 * noto'g'ri tartib — "faylni tiklash" oynasi).
 *
 * Hammasi brauzerning o'zida: ma'lumot hech qayerga yuborilmaydi.
 */
import { DAY, TZ } from './time';

/* ------------------------------------------------------------------ */
/* Kirish ma'lumoti                                                    */
/* ------------------------------------------------------------------ */

/** Katak ko'rinishi — [STYLE_INDEX] dagi tayyor uslublardan biri. */
export type XStyle =
  | 'title'
  | 'subtitle'
  | 'section'
  | 'note'
  | 'header'
  | 'headerNum'
  | 'text'
  | 'textStrong'
  | 'money'
  | 'moneyStrong'
  | 'int'
  | 'id'
  | 'date'
  | 'datetime'
  | 'percent'
  | 'totalText'
  | 'totalMoney'
  | 'label'
  | 'labelIndent'
  | 'value'
  | 'valueStrong';

export interface XCell {
  /** Matn, raqam (sana — Excel seriya raqami) yoki bo'sh. */
  v: string | number | null;
  s?: XStyle;
  /**
   * Formula (boshida "=" siz), masalan `SUBTOTAL(9,C5:C40)`. [v] — uning
   * hisoblangan qiymati: Excel ochilganda shuni ko'rsatadi, formulani
   * hisoblamaydigan dasturlar (telefondagi ko'ruvchilar) ham.
   */
  f?: string;
}

export interface XRow {
  cells: (XCell | null)[];
  /** Qator balandligi (pt); berilmasa — odatiy. */
  height?: number;
}

export interface XSheet {
  /** Varaq nomi (tozalanadi: 31 belgi, taqiqlangan belgilarsiz, takrorsiz). */
  name: string;
  /** Ustun kengliklari (belgi hisobida). */
  widths: number[];
  rows: XRow[];
  /** Shu qatorgacha (1 dan) qotiriladi — skrollda sarlavha ko'rinib turadi. */
  freezeRows?: number;
  /** Filtr tugmalari: sarlavha qatori (1 dan), oxirgi ma'lumot qatori, ustunlar soni. */
  filter?: { headerRow: number; lastRow: number; cols: number };
  /** Chop etishda har sahifa tepasida takrorlanadigan qator (1 dan). */
  printTitleRow?: number;
  landscape?: boolean;
}

export interface XWorkbook {
  sheets: XSheet[];
  /** Fayl xususiyatlaridagi sarlavha. */
  title: string;
  /** Yaratilgan payt (ms). */
  created: number;
}

/* ------------------------------------------------------------------ */
/* Yordamchilar                                                        */
/* ------------------------------------------------------------------ */

/** 1 → A, 26 → Z, 27 → AA. */
export function colName(n: number): string {
  let s = '';
  let x = n;
  while (x > 0) {
    const r = (x - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}

/**
 * Vaqt (ms) → Excel seriya raqami (1900 tizimi), Toshkent vaqtida.
 * 1970-01-01 — 25569. Soniyagacha yaxlitlanadi (kasr shovqini yo'q).
 */
export function excelSerial(ms: number): number {
  const seconds = Math.round((ms + TZ) / 1000);
  return seconds / (DAY / 1000) + 25569;
}

// XML 1.0 da ruxsat etilmagan belgilar (boshqaruv belgilari, yolg'iz surrogat).
const INVALID_XML = /[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu;

/** Matnni XML ga xavfsiz qo'yish (katakdagi matn va atributlar uchun). */
export function xmlText(s: string): string {
  return s
    .replace(INVALID_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Excel katagidagi matn chegarasi. */
const CELL_TEXT_MAX = 32_767;

/**
 * Varaq nomlari: 31 belgi, `[]:*?/\` yo'q, boshida/oxirida apostrof yo'q,
 * takrorlanmaydi (katta-kichik harf farqsiz) — aks holda Excel faylni
 * "buzilgan" deydi.
 */
export function sheetNames(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map((raw, i) => {
    let base = raw.replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim();
    base = base.replace(/^'+|'+$/g, '').trim();
    if (!base) base = `Varaq ${i + 1}`;
    base = base.slice(0, 31).trim();
    let name = base;
    let n = 2;
    while (used.has(name.toLowerCase())) {
      const tail = ` (${n++})`;
      name = `${base.slice(0, 31 - tail.length).trim()}${tail}`;
    }
    used.add(name.toLowerCase());
    return name;
  });
}

/**
 * Formulalardagi varaq nomi — Excel'ning o'zi yozgandek: oddiy nom
 * qo'shtirnoqsiz (`Maosh!$4:$4`), bo'shliq, apostrof va h.k. bo'lsa —
 * qo'shtirnoqda, apostrof ikkilanadi (`'Maosh to''lovlari'!$4:$4`).
 * Katak manziliga o'xshash nom (`A1`, `R1C1`) ham qo'shtirnoqda.
 */
export function sheetRef(name: string): string {
  const plain = /^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) && !/^[Rr]\d*[Cc]\d*$/.test(name);
  return plain ? name : `'${name.replace(/'/g, "''")}'`;
}

/* ------------------------------------------------------------------ */
/* Uslublar (styles.xml)                                               */
/* ------------------------------------------------------------------ */

/** Har bir uslub — `cellXfs` dagi o'rni. Tartib [CELL_XFS] bilan bir xil. */
const STYLE_INDEX: Record<XStyle, number> = {
  title: 1,
  subtitle: 2,
  section: 3,
  note: 4,
  header: 5,
  headerNum: 6,
  text: 7,
  textStrong: 8,
  money: 9,
  moneyStrong: 10,
  int: 9,
  date: 11,
  datetime: 12,
  percent: 13,
  totalText: 14,
  totalMoney: 15,
  label: 7,
  labelIndent: 16,
  id: 17,
  value: 9,
  valueStrong: 10,
};

// Shriftlar: 0 oddiy, 1 qalin, 2 sarlavha, 3 kulrang izoh, 4 bo'lim sarlavhasi, 5 kursiv izoh, 6 jadval sarlavhasi.
const FONTS = [
  '<font><sz val="11"/><color rgb="FF101828"/><name val="Calibri"/><family val="2"/></font>',
  '<font><b/><sz val="11"/><color rgb="FF101828"/><name val="Calibri"/><family val="2"/></font>',
  '<font><b/><sz val="16"/><color rgb="FF101828"/><name val="Calibri"/><family val="2"/></font>',
  '<font><sz val="10"/><color rgb="FF667085"/><name val="Calibri"/><family val="2"/></font>',
  '<font><b/><sz val="12"/><color rgb="FF1D4ED8"/><name val="Calibri"/><family val="2"/></font>',
  '<font><i/><sz val="10"/><color rgb="FF667085"/><name val="Calibri"/><family val="2"/></font>',
  '<font><b/><sz val="10"/><color rgb="FF344054"/><name val="Calibri"/><family val="2"/></font>',
];

// Bo'yoqlar: 0 va 1 — Excel talab qiladigan majburiy ikkitasi; 2 sarlavha foni; 3 jami qatori foni.
const FILLS = [
  '<fill><patternFill patternType="none"/></fill>',
  '<fill><patternFill patternType="gray125"/></fill>',
  '<fill><patternFill patternType="solid"><fgColor rgb="FFF2F4F7"/><bgColor indexed="64"/></patternFill></fill>',
  '<fill><patternFill patternType="solid"><fgColor rgb="FFEEF4FF"/><bgColor indexed="64"/></patternFill></fill>',
];

// Chegaralar: 0 yo'q; 1 pastki (sarlavha); 2 yuqori (jami).
const BORDERS = [
  '<border><left/><right/><top/><bottom/><diagonal/></border>',
  '<border><left/><right/><top/><bottom style="thin"><color rgb="FFD0D5DD"/></bottom><diagonal/></border>',
  '<border><left/><right/><top style="thin"><color rgb="FF98A2B3"/></top><bottom/><diagonal/></border>',
];

const NUM_FMTS = '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/><numFmt numFmtId="165" formatCode="dd.mm.yyyy hh:mm"/></numFmts>';

/** Raqam formatlari: 1 — `0`, 3 — `#,##0` (o'rnatilgan), 9 — `0%`, 164 — sana, 165 — sana va vaqt. */
function xf(o: { numFmt?: number; font?: number; fill?: number; border?: number; align?: string }): string {
  const { numFmt = 0, font = 0, fill = 0, border = 0, align } = o;
  const attrs = [
    `numFmtId="${numFmt}"`,
    `fontId="${font}"`,
    `fillId="${fill}"`,
    `borderId="${border}"`,
    'xfId="0"',
    numFmt ? 'applyNumberFormat="1"' : '',
    font ? 'applyFont="1"' : '',
    fill ? 'applyFill="1"' : '',
    border ? 'applyBorder="1"' : '',
    align ? 'applyAlignment="1"' : '',
  ].filter(Boolean);
  return align ? `<xf ${attrs.join(' ')}><alignment ${align}/></xf>` : `<xf ${attrs.join(' ')}/>`;
}

const CELL_XFS = [
  xf({}), // 0 odatiy
  xf({ font: 2, align: 'vertical="center"' }), // 1 title
  xf({ font: 3 }), // 2 subtitle
  xf({ font: 4 }), // 3 section
  xf({ font: 5 }), // 4 note
  xf({ font: 6, fill: 2, border: 1, align: 'vertical="center" wrapText="1"' }), // 5 header
  xf({ font: 6, fill: 2, border: 1, align: 'horizontal="right" vertical="center" wrapText="1"' }), // 6 headerNum
  xf({ align: 'vertical="top"' }), // 7 text
  xf({ font: 1, align: 'vertical="top"' }), // 8 textStrong
  xf({ numFmt: 3, align: 'vertical="top"' }), // 9 money / int
  xf({ numFmt: 3, font: 1, align: 'vertical="top"' }), // 10 moneyStrong
  xf({ numFmt: 164, align: 'horizontal="left" vertical="top"' }), // 11 date
  xf({ numFmt: 165, align: 'horizontal="left" vertical="top"' }), // 12 datetime
  xf({ numFmt: 9, align: 'vertical="top"' }), // 13 percent
  xf({ font: 1, fill: 3, border: 2 }), // 14 totalText
  xf({ numFmt: 3, font: 1, fill: 3, border: 2 }), // 15 totalMoney
  xf({ font: 3, align: 'indent="1"' }), // 16 labelIndent
  xf({ numFmt: 1, align: 'horizontal="left" vertical="top"' }), // 17 id — "0", ajratgichsiz
];

function stylesXml(): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    NUM_FMTS +
    `<fonts count="${FONTS.length}">${FONTS.join('')}</fonts>` +
    `<fills count="${FILLS.length}">${FILLS.join('')}</fills>` +
    `<borders count="${BORDERS.length}">${BORDERS.join('')}</borders>` +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${CELL_XFS.length}">${CELL_XFS.join('')}</cellXfs>` +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '<dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>' +
    '</styleSheet>'
  );
}

/* ------------------------------------------------------------------ */
/* Varaq (worksheet.xml)                                               */
/* ------------------------------------------------------------------ */

function cellXml(ref: string, c: XCell): string {
  const s = c.s ? ` s="${STYLE_INDEX[c.s]}"` : '';
  if (typeof c.v === 'number') {
    if (!Number.isFinite(c.v)) return '';
    const f = c.f ? `<f>${xmlText(c.f)}</f>` : '';
    return `<c r="${ref}"${s}>${f}<v>${c.v}</v></c>`;
  }
  if (typeof c.v === 'string') {
    const text = c.v.length > CELL_TEXT_MAX ? c.v.slice(0, CELL_TEXT_MAX) : c.v;
    if (text === '') return s ? `<c r="${ref}"${s}/>` : '';
    return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlText(text)}</t></is></c>`;
  }
  // Bo'sh katak — faqat uslubi bo'lsa (jami qatori foni uzilmasin).
  return s ? `<c r="${ref}"${s}/>` : '';
}

function sheetXml(sheet: XSheet, first: boolean): string {
  const lastRow = sheet.rows.length;
  const lastCol = Math.max(sheet.widths.length, ...sheet.rows.map((r) => r.cells.length), 1);
  const dim = lastRow > 0 ? `A1:${colName(lastCol)}${lastRow}` : 'A1';

  const freeze = sheet.freezeRows && sheet.freezeRows > 0 && sheet.freezeRows < lastRow ? sheet.freezeRows : 0;
  const view = freeze
    ? `<sheetView workbookViewId="0"${first ? ' tabSelected="1"' : ''}><pane ySplit="${freeze}" topLeftCell="A${freeze + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${freeze + 1}" sqref="A${freeze + 1}"/></sheetView>`
    : `<sheetView workbookViewId="0"${first ? ' tabSelected="1"' : ''}/>`;

  const cols = sheet.widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(2, Math.min(120, w)).toFixed(2)}" customWidth="1"/>`)
    .join('');

  const rows: string[] = [];
  sheet.rows.forEach((row, ri) => {
    const r = ri + 1;
    const cells = row.cells.map((c, ci) => (c ? cellXml(`${colName(ci + 1)}${r}`, c) : '')).join('');
    const ht = row.height ? ` ht="${row.height}" customHeight="1"` : '';
    if (cells || ht) rows.push(`<row r="${r}"${ht}>${cells}</row>`);
  });

  const filter =
    sheet.filter && sheet.filter.lastRow >= sheet.filter.headerRow
      ? `<autoFilter ref="A${sheet.filter.headerRow}:${colName(sheet.filter.cols)}${sheet.filter.lastRow}"/>`
      : '';

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
    `<dimension ref="${dim}"/>` +
    `<sheetViews>${view}</sheetViews>` +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    (cols ? `<cols>${cols}</cols>` : '') +
    `<sheetData>${rows.join('')}</sheetData>` +
    filter +
    '<pageMargins left="0.4" right="0.4" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
    `<pageSetup paperSize="9" orientation="${sheet.landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>` +
    '<headerFooter><oddFooter>&amp;L&amp;8CSCRM · cscrm.uz&amp;R&amp;8&amp;P / &amp;N</oddFooter></headerFooter>' +
    '</worksheet>'
  );
}

/* ------------------------------------------------------------------ */
/* Kitob                                                               */
/* ------------------------------------------------------------------ */

function workbookXml(sheets: XSheet[], names: string[]): string {
  const defined: string[] = [];
  sheets.forEach((s, i) => {
    const ref = sheetRef(names[i]!);
    if (s.filter && s.filter.lastRow >= s.filter.headerRow) {
      defined.push(
        `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${xmlText(`${ref}!$A$${s.filter.headerRow}:$${colName(s.filter.cols)}$${s.filter.lastRow}`)}</definedName>`,
      );
    }
    if (s.printTitleRow) {
      defined.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${xmlText(`${ref}!$${s.printTitleRow}:$${s.printTitleRow}`)}</definedName>`);
    }
  });
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<workbookPr/>' +
    '<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="15000" activeTab="0"/></bookViews>' +
    `<sheets>${names.map((n, i) => `<sheet name="${xmlText(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>` +
    (defined.length > 0 ? `<definedNames>${defined.join('')}</definedNames>` : '') +
    '</workbook>'
  );
}

function contentTypesXml(count: number): string {
  const sheets = Array.from(
    { length: count },
    (_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
  ).join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    sheets +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
    '</Types>'
  );
}

const ROOT_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
  '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
  '</Relationships>';

function workbookRels(count: number): string {
  const sheets = Array.from(
    { length: count },
    (_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
  ).join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    sheets +
    `<Relationship Id="rId${count + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>'
  );
}

function coreXml(title: string, created: number): string {
  const iso = new Date(Math.round(created / 1000) * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${xmlText(title)}</dc:title>` +
    '<dc:creator>CSCRM</dc:creator>' +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created>` +
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified>` +
    '</cp:coreProperties>'
  );
}

const APP_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">' +
  '<Application>CSCRM</Application>' +
  '</Properties>';

/** Kitobning barcha qismlari (yo'l → XML matni) — ZIP dagi tartibda. */
export function workbookParts(book: XWorkbook): [string, string][] {
  const sheets = book.sheets.length > 0 ? book.sheets : [{ name: 'Hisobot', widths: [40], rows: [{ cells: [{ v: 'Ma\'lumot yo\'q', s: 'note' as const }] }] }];
  const names = sheetNames(sheets.map((s) => s.name));
  return [
    ['[Content_Types].xml', contentTypesXml(sheets.length)],
    ['_rels/.rels', ROOT_RELS],
    ['docProps/core.xml', coreXml(book.title, book.created)],
    ['docProps/app.xml', APP_XML],
    ['xl/workbook.xml', workbookXml(sheets, names)],
    ['xl/_rels/workbook.xml.rels', workbookRels(sheets.length)],
    ['xl/styles.xml', stylesXml()],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s, i === 0)]),
  ];
}

/* ------------------------------------------------------------------ */
/* ZIP                                                                 */
/* ------------------------------------------------------------------ */

let CRC_TABLE: Uint32Array | null = null;

/** CRC-32 (ZIP, IEEE 802.3). */
export function crc32(data: Uint8Array): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Siqish: raw DEFLATE yoki `null` (imkoni yo'q — siqilmasdan yoziladi). */
export type Deflate = (data: Uint8Array) => Promise<Uint8Array | null>;

/** Brauzerning o'zidagi siqish (`CompressionStream`); bo'lmasa — `null`. */
export const browserDeflate: Deflate = async (data) => {
  try {
    if (typeof CompressionStream === 'undefined') return null;
    const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
};

/** MS-DOS sana/vaqt (ZIP sarlavhasi uchun) — Toshkent vaqtida. */
function dosTime(ms: number): { time: number; date: number } {
  const d = new Date(ms + TZ);
  const year = Math.max(1980, d.getUTCFullYear());
  return {
    time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
  };
}

/** Fayllar → ZIP arxiv. Siqish imkoni bo'lmasa yoki foyda bermasa — "stored". */
export async function zip(files: [string, Uint8Array][], modified: number, deflate: Deflate | null): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const { time, date } = dosTime(modified);
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const [path, data] of files) {
    const name = enc.encode(path);
    const crc = crc32(data);
    const packed = deflate ? await deflate(data) : null;
    const useDeflate = !!packed && packed.length < data.length;
    const body = useDeflate ? packed! : data;
    const method = useDeflate ? 8 : 0;

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, method, true);
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);

    locals.push(local, body);
    centrals.push(central);
    offset += local.length + body.length;
  }

  const centralSize = centrals.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const out = new Uint8Array(offset + centralSize + end.length);
  let p = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Kitob → .xlsx fayl baytlari. */
export async function buildXlsx(book: XWorkbook, deflate: Deflate | null = browserDeflate): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const files = workbookParts(book).map(([path, xml]): [string, Uint8Array] => [path, enc.encode(xml)]);
  return zip(files, book.created, deflate);
}
