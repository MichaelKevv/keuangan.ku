import { describe, expect, it } from 'vitest';
import { detectDelimiter, parseCsv } from './csvimport';
import {
  EMPTY_MAP,
  guessMapping,
  mapTableRows,
  parseDateWib,
  parseKind,
  parseMoney,
} from './tableimport';
import { buildXlsx, crc32 } from './xlsx';
import { columnIndex, readXlsx, xmlDecode } from './xlsxread';

const at = (iso: string) => Date.parse(iso);
/** Jalur yang sama dengan aplikasi: Compression/DecompressionStream bawaan (browser & Node 18+). */
const pipe = async (b: Uint8Array, t: CompressionStream | DecompressionStream) =>
  new Uint8Array(
    await new Response(new Blob([b as BlobPart]).stream().pipeThrough(t)).arrayBuffer(),
  );
const inflate = (b: Uint8Array) => pipe(b, new DecompressionStream('deflate-raw'));
const deflate = (b: Uint8Array) => pipe(b, new CompressionStream('deflate-raw'));
const opts = { dateOrder: 'dmy' as const, positiveAs: 'expense' as const, defaultWallet: 'Tunai' };

describe('parseMoney', () => {
  it.each([
    ['Rp 1.250.000', 1_250_000],
    ['1,250,000.00', 1_250_000],
    ['1.250.000,50', 1_250_001],
    ['-50,000', -50_000],
    ['(75.000)', -75_000],
    ['12000-', -12_000],
    ['Rp-20.000', -20_000],
    ['50000', 50_000],
    ['12,5', 13],
    ['1.250', 1_250],
    ['abc', null],
    ['', null],
  ])('%s -> %s', (raw, want) => {
    expect(parseMoney(raw)).toBe(want);
  });
});

describe('parseDateWib', () => {
  it('format umum, tanpa jam = 12:00 WIB', () => {
    expect(parseDateWib('2026-12-22')).toBe(at('2026-12-22T12:00:00+07:00'));
    expect(parseDateWib('2026-12-22 08:30')).toBe(at('2026-12-22T08:30:00+07:00'));
    expect(parseDateWib('22/12/2026')).toBe(at('2026-12-22T12:00:00+07:00'));
    expect(parseDateWib('22-12-26 19.05')).toBe(at('2026-12-22T19:05:00+07:00'));
    expect(parseDateWib('22 Des 2026')).toBe(at('2026-12-22T12:00:00+07:00'));
    expect(parseDateWib('Dec 22, 2026')).toBe(at('2026-12-22T12:00:00+07:00'));
    expect(parseDateWib('2026-12-22T01:00:00Z')).toBe(at('2026-12-22T01:00:00Z'));
  });
  it('urutan bulan/hari bisa dipilih', () => {
    expect(parseDateWib('02/01/2026', 'dmy')).toBe(at('2026-01-02T12:00:00+07:00'));
    expect(parseDateWib('02/01/2026', 'mdy')).toBe(at('2026-02-01T12:00:00+07:00'));
  });
  it('angka seri Excel', () => {
    expect(parseDateWib('46013')).toBe(at('2025-12-22T12:00:00+07:00'));
    expect(parseDateWib('46013.75')).toBe(at('2025-12-22T18:00:00+07:00'));
  });
  it('menolak tanggal mustahil atau sampah', () => {
    expect(parseDateWib('31/02/2026')).toBeNull();
    expect(parseDateWib('2026-13-01')).toBeNull();
    expect(parseDateWib('kemarin')).toBeNull();
    expect(parseDateWib('12345')).toBeNull();
  });
});

describe('parseKind', () => {
  it('mengenali kata umum Indonesia/Inggris/bank', () => {
    expect(parseKind('Pemasukan')).toBe('income');
    expect(parseKind('Expense')).toBe('expense');
    expect(parseKind('DB')).toBe('expense');
    expect(parseKind('Kredit')).toBe('income');
    expect(parseKind('Transfer')).toBe('transfer');
    expect(parseKind('lainnya')).toBeNull();
  });
});

describe('guessMapping', () => {
  it('format Money Manager', () => {
    const m = guessMapping([
      'Date',
      'Account',
      'Category',
      'Subcategory',
      'Note',
      'Amount',
      'Income/Expense',
      'Description',
      'Currency',
    ]);
    expect(m).toMatchObject({ date: 0, wallet: 1, category: 2, note: 4, amount: 5, kind: 6 });
  });
  it('format ekspor aplikasi ini', () => {
    const m = guessMapping([
      'Tanggal (WIB)',
      'Jenis',
      'Nominal (Rp)',
      'Dompet',
      'Dompet tujuan',
      'Kategori',
      'Catatan',
    ]);
    expect(m).toEqual({
      ...EMPTY_MAP,
      date: 0,
      kind: 1,
      amount: 2,
      wallet: 3,
      toWallet: 4,
      category: 5,
      note: 6,
    });
  });
  it('spreadsheet dua kolom pemasukan/pengeluaran', () => {
    const m = guessMapping(['Tgl', 'Keterangan', 'Pemasukan', 'Pengeluaran']);
    expect(m).toMatchObject({ date: 0, note: 1, income: 2, expense: 3, amount: null });
  });
});

describe('mapTableRows', () => {
  it('kolom nominal bertanda tanpa kolom jenis', () => {
    const table = [
      ['Tanggal', 'Nominal', 'Catatan'],
      ['22/12/2026', '-25.000', 'makan'],
      ['23/12/2026', '5.000.000', 'gaji'],
      ['', '', ''],
    ];
    const map = guessMapping(table[0]!);
    const r = mapTableRows(table, map, { ...opts, positiveAs: 'income' });
    expect(r.errors).toEqual([]);
    expect(r.rows.map((x) => [x.kind, x.amount, x.wallet, x.note])).toEqual([
      ['expense', 25_000, 'Tunai', 'makan'],
      ['income', 5_000_000, 'Tunai', 'gaji'],
    ]);
  });

  it('dua kolom pemasukan/pengeluaran', () => {
    const table = [
      ['Tgl', 'Pemasukan', 'Pengeluaran'],
      ['2026-12-01', '', '15000'],
      ['2026-12-02', '100000', ''],
      ['2026-12-03', '', ''],
    ];
    const r = mapTableRows(table, guessMapping(table[0]!), opts);
    expect(r.rows.map((x) => [x.kind, x.amount])).toEqual([
      ['expense', 15_000],
      ['income', 100_000],
    ]);
    expect(r.errors).toEqual(['Baris 4: nominal kosong atau tidak valid']);
  });

  it('melaporkan baris bermasalah dengan nomor baris berkas', () => {
    const table = [
      ['Date', 'Amount', 'Type', 'Account', 'To account'],
      ['kemarin', '1', 'expense', 'A', ''],
      ['2026-12-01', '1000', 'aneh', 'A', ''],
      ['2026-12-01', '1000', 'transfer', 'A', 'A'],
      ['2026-12-01', '1000', 'transfer', 'A', 'B'],
    ];
    const r = mapTableRows(table, guessMapping(table[0]!), opts);
    expect(r.errors).toHaveLength(3);
    expect(r.errors[0]).toMatch(/^Baris 2: tanggal/);
    expect(r.errors[1]).toMatch(/^Baris 3: jenis/);
    expect(r.errors[2]).toMatch(/^Baris 4: transfer/);
    expect(r.rows).toEqual([
      expect.objectContaining({ kind: 'transfer', wallet: 'A', toWallet: 'B', category: '' }),
    ]);
  });

  it('wajib kolom tanggal dan nominal', () => {
    expect(mapTableRows([['a']], EMPTY_MAP, opts).errors[0]).toMatch(/tanggal/);
    expect(mapTableRows([['a']], { ...EMPTY_MAP, date: 0 }, opts).errors[0]).toMatch(/nominal/);
  });
});

describe('CSV titik koma', () => {
  it('mendeteksi pemisah dan mengurai', () => {
    const text = 'Tanggal;Nominal;Catatan\n22/12/2026;"1.500";"a;b"\n';
    expect(detectDelimiter(text)).toBe(';');
    expect(parseCsv(text, ';')).toEqual([
      ['Tanggal', 'Nominal', 'Catatan'],
      ['22/12/2026', '1.500', 'a;b'],
    ]);
    expect(detectDelimiter('a\tb\n')).toBe('\t');
    expect(detectDelimiter('satu kolom')).toBe(',');
  });
});

/** ZIP kecil dengan entri DEFLATE (seperti berkas Excel sungguhan) untuk menguji jalur inflate. */
async function zipDeflated(files: Record<string, string>): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameB = enc.encode(name);
    const data = enc.encode(text);
    const comp = await deflate(data);
    const crc = crc32(data);
    const local = new Uint8Array(30 + nameB.length + comp.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, 8, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, comp.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameB.length, true);
    local.set(nameB, 30);
    local.set(comp, 30 + nameB.length);
    const central = new Uint8Array(46 + nameB.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, 8, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, comp.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameB.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameB, 46);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, centrals.length, true);
  ev.setUint16(10, centrals.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + 22);
  let p = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

describe('readXlsx', () => {
  it('membaca balik berkas buatan buildXlsx (stored, inline string)', async () => {
    const bytes = buildXlsx([
      {
        name: 'Data',
        rows: [
          ['Tanggal', 'Nominal', 'Catatan'],
          ['2026-12-22', 25000, 'Kopi & roti <pagi>'],
        ],
      },
    ]);
    expect(await readXlsx(bytes, inflate)).toEqual([
      ['Tanggal', 'Nominal', 'Catatan'],
      ['2026-12-22', '25000', 'Kopi & roti <pagi>'],
    ]);
  });

  it('shared strings, sel kosong dilompati, lembar pertama lewat relasi, DEFLATE', async () => {
    const zip = await zipDeflated({
      'xl/workbook.xml':
        '<workbook><sheets><sheet name="Utama" sheetId="1" r:id="rId7"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels':
        '<Relationships><Relationship Id="rId7" Target="worksheets/utama.xml"/></Relationships>',
      'xl/sharedStrings.xml':
        '<sst><si><t>Tanggal</t></si><si><r><t>Nomi</t></r><r><t>nal</t></r></si><si><t>Gaji &amp; bonus</t></si></sst>',
      'xl/worksheets/utama.xml':
        '<worksheet><sheetData>' +
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
        '<row r="2"><c r="A2"><v>46013</v></c><c r="B2" t="s"><v>2</v></c><c r="C2"><v>-12500</v></c></row>' +
        '<row r="3"><c r="A3"/></row>' +
        '</sheetData></worksheet>',
    });
    expect(await readXlsx(zip, inflate)).toEqual([
      ['Tanggal', '', 'Nominal'],
      ['46013', 'Gaji & bonus', '-12500'],
    ]);
  });

  it('menolak berkas yang bukan ZIP', async () => {
    await expect(readXlsx(new TextEncoder().encode('bukan excel'), inflate)).rejects.toThrow(
      /xlsx/i,
    );
  });

  it('helper', () => {
    expect(columnIndex('A')).toBe(0);
    expect(columnIndex('Z')).toBe(25);
    expect(columnIndex('AB')).toBe(27);
    expect(xmlDecode('&lt;a&gt; &#65;&#x42; &amp;amp;')).toBe('<a> AB &amp;');
  });
});
