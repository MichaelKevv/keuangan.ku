import { describe, expect, it } from 'vitest';
import { extractDate, parseReceipt } from './receipt';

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
