import { describe, expect, it } from 'vitest';
import { buildXlsx, crc32, sheetName, xmlText } from './xlsx';

/** Pembaca ZIP minimal (hanya entri "stored") untuk memeriksa keluaran penulis. */
function readZip(buf: Uint8Array) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const eocd = buf.length - 22;
  expect(v.getUint32(eocd, true)).toBe(0x06054b50);
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const crc = v.getUint32(p + 16, true);
    const size = v.getUint32(p + 24, true);
    const nameLen = v.getUint16(p + 28, true);
    const lho = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
    expect(v.getUint32(lho, true)).toBe(0x04034b50);
    const dataStart = lho + 30 + v.getUint16(lho + 26, true) + v.getUint16(lho + 28, true);
    const data = buf.subarray(dataStart, dataStart + size);
    expect(crc32(data)).toBe(crc);
    out.set(name, new TextDecoder().decode(data));
    p += 46 + nameLen;
  }
  return out;
}

describe('crc32', () => {
  it('vektor uji standar', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe('buildXlsx', () => {
  it('menghasilkan paket OOXML yang utuh (CRC dan direktori ZIP benar)', () => {
    const files = readZip(
      buildXlsx([
        {
          name: 'Transaksi',
          rows: [
            ['Tanggal', 'Nominal'],
            ['2026-12-01', 25000],
          ],
        },
        { name: 'Ringkasan', rows: [['Total', 1]] },
      ]),
    );
    expect([...files.keys()]).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
    ]);
    expect(files.get('xl/workbook.xml')).toContain('name="Transaksi"');
    expect(files.get('xl/workbook.xml')).toContain('name="Ringkasan"');
    const s1 = files.get('xl/worksheets/sheet1.xml')!;
    expect(s1).toContain('<c r="B2"><v>25000</v></c>'); // angka = sel numerik
    expect(s1).toContain('<c r="A2" t="inlineStr">');
  });

  it('teks berbahaya tetap teks: rumus tidak dieksekusi, XML ter-escape, karakter ilegal dibuang', () => {
    const s = readZip(
      buildXlsx([{ name: 'A', rows: [['=HYPERLINK("http://x")', '<b>&</b>', 'a\u0000b\u0007c']] }]),
    ).get('xl/worksheets/sheet1.xml')!;
    expect(s).toContain('t="inlineStr"');
    expect(s).not.toContain('<f>');
    expect(s).toContain('&lt;b&gt;&amp;&lt;/b&gt;');
    expect(s).toContain('>abc<');
    expect(s).toContain('&quot;http://x&quot;');
  });

  it('nama sheet dibersihkan dan harus unik; kolom > Z memakai AA', () => {
    expect(sheetName('Laporan: Des/2026 [x]', 0)).toBe('Laporan  Des 2026  x');
    expect(sheetName('  ', 2)).toBe('Sheet3');
    expect(sheetName('x'.repeat(50), 0)).toHaveLength(31);
    expect(() =>
      buildXlsx([
        { name: 'A', rows: [] },
        { name: 'a', rows: [] },
      ]),
    ).toThrow();
    expect(() => buildXlsx([])).toThrow();
    const wide = Array.from({ length: 28 }, (_, i) => i);
    const s = readZip(buildXlsx([{ name: 'W', rows: [wide] }])).get('xl/worksheets/sheet1.xml')!;
    expect(s).toContain('r="AA1"');
    expect(s).toContain('r="AB1"');
  });

  it('xmlText', () => {
    expect(xmlText('a&b<c>"d"')).toBe('a&amp;b&lt;c&gt;&quot;d&quot;');
    expect(xmlText('emoji 😀 ok')).toBe('emoji 😀 ok');
  });
});
