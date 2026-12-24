import { describe, expect, it } from 'vitest';
import { extractDate, parseReceipt, receiptText } from './receipt';

describe('extractDate', () => {
  it('berbagai format', () => {
    expect(extractDate('Tgl 05/03/2026 14:22')).toBe('2026-03-05');
    expect(extractDate('5-3-26')).toBe('2026-03-05');
    expect(extractDate('12 Agustus 2026')).toBe('2026-08-12');
    expect(extractDate('3 Des 2026')).toBe('2026-12-03');
  });
  it('tanggal mustahil ditolak', () => {
    expect(extractDate('31/02/2026')).toBeNull();
    expect(extractDate('10/13/2026')).toBeNull();
    expect(extractDate('tidak ada')).toBeNull();
  });
});

describe('parseReceipt', () => {
  const struk = `INDOMARET CIPETE
Jl. Fatmawati No. 12
05/03/2026 14:22
Aqua 600ml        4.000
Roti Tawar       16.500
Subtotal         20.500
PPN               2.255
TOTAL            22.755
Tunai            50.000
Kembali          27.245`;

  it('mengambil total (bukan subtotal/tunai/kembali), tanggal, dan toko', () => {
    expect(parseReceipt(struk)).toEqual({
      merchant: 'INDOMARET CIPETE',
      total: 22_755,
      date: '2026-03-05',
    });
  });
  it('tanpa kata total memakai angka terbesar', () => {
    expect(parseReceipt('Warung Bu Tini\nNasi Rp15.000\nTeh Rp5.000\nRp20.000').total).toBe(20_000);
  });
  it('kosong aman', () => {
    expect(parseReceipt('')).toEqual({ merchant: '', total: null, date: null });
  });
});

describe('struk dari OCR', () => {
  it('menyatukan kolom kanan dengan barisnya', () => {
    const line = (text: string, left: number, top: number) => ({
      text,
      left,
      right: left + text.length * 10,
      top,
      bottom: top + 20,
    });
    // ML Kit mengembalikan blok kiri dulu, baru blok nominal.
    const text = receiptText([
      line('ALFAMART', 10, 0),
      line('SUBTOTAL', 10, 100),
      line('TOTAL', 10, 131),
      line('TUNAI', 10, 160),
      line('45.500', 300, 103),
      line('45.500', 300, 128),
      line('100.000', 300, 158),
    ]);
    expect(text.split('\n')).toEqual([
      'ALFAMART',
      'SUBTOTAL 45.500',
      'TOTAL 45.500',
      'TUNAI 100.000',
    ]);
    expect(parseReceipt(text).total).toBe(45_500);
  });
  it('foto miring dan angka 0 yang terbaca huruf O (keluaran ML Kit apa adanya)', () => {
    const rows: [string, number, number, number][] = [
      ['INDOMARET', 67, 84, 127],
      ['JL. CONTOH NO. 1 JAKARTA', 65, 145, 179],
      ['24/12/2026 18:32', 66, 196, 228],
      ['ROTI TAWAR', 72, 415, 444],
      ['SUBTOTAL', 76, 541, 568],
      ['DISKON', 77, 603, 629],
      ['TOTAL', 78, 668, 692],
      ['TUNAI', 79, 727, 754],
      ['KEMBALI', 82, 788, 816],
      ['18.500', 745, 400, 427],
      ['29.500', 747, 523, 551],
      ['-2.000', 753, 586, 612],
      ['27.50O', 750, 648, 674],
      ['50.000', 753, 710, 735],
      ['22.500', 754, 771, 798],
    ];
    const text = receiptText(
      rows.map(([t, left, top, bottom]) => ({
        text: t,
        left,
        right: left + t.length * 18,
        top,
        bottom,
        angle: -1.5,
      })),
    );
    expect(text).toContain('SUBTOTAL 29.500\nDISKON -2.000\nTOTAL 27.50O\nTUNAI 50.000');
    expect(parseReceipt(text)).toEqual({
      merchant: 'INDOMARET',
      total: 27_500,
      date: '2026-12-24',
    });
  });
  it('koma sebagai pemisah ribuan, dan tunai tidak pernah dianggap total', () => {
    expect(parseReceipt('TOTAL BELANJA : 25,500').total).toBe(25_500);
    expect(parseReceipt('TOTAL Rp 45.000,00').total).toBe(45_000);
    expect(parseReceipt('Rp 20.000\nTUNAI Rp 50.000').total).toBe(20_000);
    expect(parseReceipt('TOTAL ITEM 3\nTOTAL 12.000').total).toBe(12_000);
  });
});
