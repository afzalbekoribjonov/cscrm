import { crc32 as nodeCrc32, deflateRawSync, inflateRawSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { buildXlsx, colName, crc32, type Deflate, excelSerial, sheetNames, sheetRef, workbookParts, xmlText, type XWorkbook } from './xlsx';

const T = (y: number, m: number, d: number, h = 0, min = 0) => Date.UTC(y, m - 1, d, h, min) - 5 * 3_600_000;
const enc = new TextEncoder();
const dec = new TextDecoder();

/** ZIP o'quvchi (sinov uchun): markaziy katalog → fayllar. */
function unzip(bytes: Uint8Array): Map<string, { data: Uint8Array; method: number; crc: number }> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  expect(v.getUint32(end, true)).toBe(0x06054b50);
  const count = v.getUint16(end + 10, true);
  let p = v.getUint32(end + 16, true);
  const out = new Map<string, { data: Uint8Array; method: number; crc: number }>();
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const method = v.getUint16(p + 10, true);
    const crc = v.getUint32(p + 16, true);
    const packed = v.getUint32(p + 20, true);
    const size = v.getUint32(p + 24, true);
    const nameLen = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    expect(v.getUint32(local, true)).toBe(0x04034b50);
    const localName = v.getUint16(local + 26, true);
    const localExtra = v.getUint16(local + 28, true);
    const start = local + 30 + localName + localExtra;
    const body = bytes.subarray(start, start + packed);
    const data = method === 8 ? new Uint8Array(inflateRawSync(body)) : body;
    expect(data.length).toBe(size);
    out.set(name, { data, method, crc });
    p += 46 + nameLen;
  }
  return out;
}

/** XML to'g'ri yopilganmi (teglar juft): matn va atributlardagi < > & qochirilgan bo'lsa ishonchli. */
function wellFormed(xml: string): boolean {
  const stack: string[] = [];
  for (const m of xml.matchAll(/<[^>]+>/g)) {
    const tag = m[0];
    if (tag.startsWith('<?')) continue;
    if (tag.endsWith('/>')) continue;
    const name = /^<\/?([\w:]+)/.exec(tag)?.[1];
    if (!name) return false;
    if (tag.startsWith('</')) {
      if (stack.pop() !== name) return false;
    } else stack.push(name);
  }
  return stack.length === 0 && !/&(?!amp;|lt;|gt;|quot;|apos;)/.test(xml);
}

const nodeDeflate: Deflate = async (d) => new Uint8Array(deflateRawSync(d));

const BOOK: XWorkbook = {
  title: 'Hisobot <sinov> & "test"',
  created: T(2026, 12, 14, 16, 5),
  sheets: [
    {
      name: 'Xulosa',
      widths: [40, 16],
      rows: [
        { cells: [{ v: 'To\'liq hisobot', s: 'title' }], height: 26 },
        { cells: [{ v: 'Tushum', s: 'label' }, { v: 1_250_000, s: 'money' }] },
        { cells: [] },
        { cells: [{ v: 'Ulush', s: 'label' }, { v: 0.25, s: 'percent' }] },
      ],
    },
    {
      name: 'Tushumlar',
      widths: [17, 20, 14],
      rows: [
        { cells: [{ v: 'Tushumlar', s: 'title' }] },
        { cells: [] },
        { cells: [] },
        { cells: [{ v: 'Sana', s: 'header' }, { v: 'Mijoz', s: 'header' }, { v: 'Summa', s: 'headerNum' }] },
        { cells: [{ v: excelSerial(T(2026, 12, 14, 9, 30)), s: 'datetime' }, { v: 'Ali <VIP> & Co', s: 'text' }, { v: 70_000, s: 'money' }] },
        { cells: [{ v: excelSerial(T(2026, 12, 14, 10)), s: 'datetime' }, null, { v: Number.NaN, s: 'money' }] },
        { cells: [{ v: 'Jami', s: 'totalText' }, { v: null, s: 'totalText' }, { v: 70_000, s: 'totalMoney', f: 'SUBTOTAL(9,C5:C6)' }] },
      ],
      freezeRows: 4,
      filter: { headerRow: 4, lastRow: 6, cols: 3 },
      printTitleRow: 4,
      landscape: true,
    },
  ],
};

describe('xlsx — yordamchilar', () => {
  it('CRC-32 standart qiymati', () => {
    expect(crc32(enc.encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
    const big = enc.encode('CSCRM '.repeat(5000));
    expect(crc32(big)).toBe(nodeCrc32(big));
  });

  it('ustun harflari', () => {
    expect([1, 2, 26, 27, 52, 53, 702, 703].map(colName)).toEqual(['A', 'B', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
  });

  it('Excel seriya raqami — Toshkent vaqtida', () => {
    expect(excelSerial(T(2026, 12, 14))).toBe(46370);
    expect(excelSerial(T(2026, 12, 14, 12))).toBe(46370.5);
    expect(excelSerial(T(1970, 1, 1))).toBe(25569);
    // Toshkentda yarim tun — UTC da hali oldingi kun 19:00.
    expect(Math.floor(excelSerial(Date.UTC(2026, 11, 13, 19, 0)))).toBe(46370);
  });

  it('XML matni: qochirish va taqiqlangan belgilar', () => {
    expect(xmlText('a < b & c > "d"')).toBe('a &lt; b &amp; c &gt; &quot;d&quot;');
    expect(xmlText('ok\u0000\u0007\u000b-\t\n')).toBe('ok-\t\n');
    expect(xmlText('emoji 😀 va o‘zbek')).toBe('emoji 😀 va o‘zbek');
    expect(xmlText('yolg\'iz \ud800 surrogat')).toBe('yolg\'iz  surrogat');
  });

  it('varaq nomlari: 31 belgi, taqiqlangan belgisiz, takrorsiz', () => {
    const names = sheetNames(['Kassa jurnali', 'Kassa JURNALI', 'a/b:c*d?[e]', "'Bo'lim'", '', '   ', 'X'.repeat(40), 'X'.repeat(40)]);
    expect(names[0]).toBe('Kassa jurnali');
    expect(names[1]).toBe('Kassa JURNALI (2)');
    expect(names[2]).toBe('a b c d e');
    expect(names[3]).toBe("Bo'lim");
    expect(names[4]).toBe('Varaq 5');
    expect(names[5]).toBe('Varaq 6');
    expect(names[6]).toBe('X'.repeat(31));
    expect(names[7]).toBe(`${'X'.repeat(27)} (2)`);
    for (const n of names) {
      expect(n.length).toBeLessThanOrEqual(31);
      expect(n).not.toMatch(/[[\]:*?/\\]/);
    }
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(names.length);
  });
});

describe('xlsx — kitob', () => {
  const parts = new Map(workbookParts(BOOK));

  it('hamma qismlar bor va XML to\'g\'ri tuzilgan', () => {
    expect([...parts.keys()]).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'docProps/core.xml',
      'docProps/app.xml',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
    ]);
    for (const [path, xml] of parts) expect(wellFormed(xml), path).toBe(true);
  });

  it('raqam — raqam, matn — inline, NaN va bo\'sh katak yozilmaydi', () => {
    const s2 = parts.get('xl/worksheets/sheet2.xml')!;
    expect(s2).toContain('<c r="C5" s="9"><v>70000</v></c>');
    expect(s2).toContain('<c r="B5" s="7" t="inlineStr"><is><t xml:space="preserve">Ali &lt;VIP&gt; &amp; Co</t></is></c>');
    expect(s2).not.toContain('NaN');
    expect(s2).not.toContain('r="B6"');
    expect(s2).not.toContain('r="C6"');
    // Jami qatoridagi bo'sh katak — fon uzilmasin deb uslubi bilan qoladi.
    expect(s2).toContain('<c r="B7" s="14"/>');
    // Formula va uning hisoblangan qiymati birga.
    expect(s2).toContain('<c r="C7" s="15"><f>SUBTOTAL(9,C5:C6)</f><v>70000</v></c>');
    expect(s2).toContain('<dimension ref="A1:C7"/>');
    expect(s2).toContain('<pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/>');
    expect(s2).toContain('<autoFilter ref="A4:C6"/>');
    expect(s2).toContain('orientation="landscape"');
    // Elementlar tartibi (sxema bo'yicha).
    const order = ['<sheetPr', '<dimension', '<sheetViews', '<sheetFormatPr', '<cols', '<sheetData', '<autoFilter', '<pageMargins', '<pageSetup', '<headerFooter'];
    const at = order.map((t) => s2.indexOf(t));
    expect(at.every((x) => x >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('birinchi varaq tanlangan, filtr va chop sarlavhasi nomlangan', () => {
    expect(parts.get('xl/worksheets/sheet1.xml')).toContain('tabSelected="1"');
    expect(parts.get('xl/worksheets/sheet2.xml')).not.toContain('tabSelected');
    const wb = parts.get('xl/workbook.xml')!;
    expect(wb).toContain('<sheet name="Xulosa" sheetId="1" r:id="rId1"/>');
    // Excel'ning o'zi yozadigan ko'rinish (tekshirilgan: Excel 2016 "Print Titles" saqlaganda).
    expect(wb).toContain('<definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">Tushumlar!$A$4:$C$6</definedName>');
    expect(wb).toContain('<definedName name="_xlnm.Print_Titles" localSheetId="1">Tushumlar!$4:$4</definedName>');
    expect(parts.get('xl/_rels/workbook.xml.rels')).toContain('Target="styles.xml"');
    expect(parts.get('docProps/core.xml')).toContain('<dc:title>Hisobot &lt;sinov&gt; &amp; &quot;test&quot;</dc:title>');
  });

  it('formuladagi varaq nomi: oddiy — qo\'shtirnoqsiz, qolgani — qo\'shtirnoqda', () => {
    expect(sheetRef('Maosh')).toBe('Maosh');
    expect(sheetRef('Kassa jurnali')).toBe("'Kassa jurnali'");
    expect(sheetRef("Maosh to'lovlari")).toBe("'Maosh to''lovlari'");
    expect(sheetRef('A1')).toBe("'A1'");
    expect(sheetRef('R1C1')).toBe("'R1C1'");
    expect(sheetRef('2026')).toBe("'2026'");
    expect(sheetRef('Чистый')).toBe("'Чистый'");
  });

  it('apostrofli varaq nomi formulada ikkilanadi', () => {
    const wb = new Map(
      workbookParts({ ...BOOK, sheets: [{ ...BOOK.sheets[1]!, name: "Maosh to'lovlari" }] }),
    ).get('xl/workbook.xml')!;
    expect(wb).toContain('<sheet name="Maosh to\'lovlari"');
    expect(wb).toContain("'Maosh to''lovlari'!$A$4:$C$6");
  });

  it('uslublar soni va formatlar', () => {
    const st = parts.get('xl/styles.xml')!;
    expect(st).toContain('<numFmt numFmtId="164" formatCode="dd.mm.yyyy"/>');
    expect(st).toContain('<numFmt numFmtId="165" formatCode="dd.mm.yyyy hh:mm"/>');
    const count = Number(/<cellXfs count="(\d+)">/.exec(st)?.[1]);
    expect((st.match(/<xf /g) ?? []).length).toBe(count + 1); // + cellStyleXfs dagi bittasi
  });

  it('bo\'sh kitob ham ochiladigan fayl bo\'ladi', () => {
    const p = new Map(workbookParts({ title: 'x', created: 0, sheets: [] }));
    expect(p.has('xl/worksheets/sheet1.xml')).toBe(true);
    expect(p.get('xl/worksheets/sheet1.xml')).toContain("Ma'lumot yo'q");
  });

  it('juda uzun matn Excel chegarasida kesiladi', () => {
    const p = new Map(workbookParts({ title: 'x', created: 0, sheets: [{ name: 'A', widths: [], rows: [{ cells: [{ v: 'y'.repeat(40_000) }] }] }] }));
    const xml = p.get('xl/worksheets/sheet1.xml')!;
    expect(xml).toContain('y'.repeat(32_767));
    expect(xml).not.toContain('y'.repeat(32_768));
  });
});

describe('xlsx — ZIP', () => {
  it('siqilgan arxiv: har bir fayl aynan qaytadi, CRC to\'g\'ri', async () => {
    const bytes = await buildXlsx(BOOK, nodeDeflate);
    const files = unzip(bytes);
    const parts = workbookParts(BOOK);
    expect([...files.keys()]).toEqual(parts.map(([p]) => p));
    for (const [path, xml] of parts) {
      const f = files.get(path)!;
      expect(dec.decode(f.data)).toBe(xml);
      expect(f.crc).toBe(nodeCrc32(f.data));
    }
    expect([...files.values()].some((f) => f.method === 8)).toBe(true);
  });

  it('siqishsiz (eski brauzer) — ham to\'g\'ri arxiv', async () => {
    const bytes = await buildXlsx(BOOK, null);
    const files = unzip(bytes);
    for (const [path, xml] of workbookParts(BOOK)) {
      expect(files.get(path)!.method).toBe(0);
      expect(dec.decode(files.get(path)!.data)).toBe(xml);
    }
  });

  it('siqish xato bersa — siqilmasdan yoziladi', async () => {
    const files = unzip(await buildXlsx(BOOK, async () => null));
    expect([...files.values()].every((f) => f.method === 0)).toBe(true);
  });
});
