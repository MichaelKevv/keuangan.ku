import { describe, expect, it } from 'vitest';
import { compactRupiah, evalMoneyExpr, hasOperator } from './calc';
import { calendarMonth } from './calendar';
import { dayKey } from './feed';

describe('evalMoneyExpr', () => {
  it('angka tunggal dan singkatan Rupiah', () => {
    expect(evalMoneyExpr('15000')).toBe(15000);
    expect(evalMoneyExpr('15rb')).toBe(15000);
  });
  it('tambah dan kurang', () => {
    expect(evalMoneyExpr('15000+2500')).toBe(17500);
    expect(evalMoneyExpr('20000-2500+500')).toBe(18000);
    expect(evalMoneyExpr('20rb − 5rb')).toBe(15000);
  });
  it('operator di akhir diabaikan saat mengetik', () => {
    expect(evalMoneyExpr('15000+')).toBe(15000);
  });
  it('menolak hasil ≤ 0 dan suku tidak sah', () => {
    expect(evalMoneyExpr('')).toBeNull();
    expect(evalMoneyExpr('5000-5000')).toBeNull();
    expect(evalMoneyExpr('1000-5000')).toBeNull();
    expect(evalMoneyExpr('+')).toBeNull();
    expect(evalMoneyExpr('-5000')).toBeNull();
    expect(evalMoneyExpr('abc')).toBeNull();
    expect(evalMoneyExpr('10++5')).toBeNull();
  });
  it('mata uang berdesimal memakai satuan terkecil', () => {
    expect(evalMoneyExpr('12.50+0.25', 'USD')).toBe(1275);
  });
  it('hasOperator', () => {
    expect(hasOperator('15000+2')).toBe(true);
    expect(hasOperator('15000+')).toBe(false);
    expect(hasOperator('15000')).toBe(false);
  });
});

describe('compactRupiah', () => {
  it('meringkas dan membulatkan ke bawah', () => {
    expect(compactRupiah(950)).toBe('950');
    expect(compactRupiah(12_900)).toBe('12rb');
    expect(compactRupiah(1_000_000)).toBe('1jt');
    expect(compactRupiah(1_290_000)).toBe('1,2jt');
    expect(compactRupiah(4_350_000)).toBe('4,3jt');
    expect(compactRupiah(3_400_000_000)).toBe('3,4M');
    expect(compactRupiah(-25_000)).toBe('−25rb');
  });
});

describe('calendarMonth', () => {
  const at = (key: string, hour = 12) =>
    Date.parse(`${key}T${String(hour).padStart(2, '0')}:00:00+07:00`);
  const tx = (
    kind: 'expense' | 'income' | 'transfer',
    amount: number,
    ms: number,
    currency = 'IDR',
  ) => ({
    kind,
    amount,
    currency,
    occurredAt: ms,
    deletedAt: null,
  });

  it('Desember 2026 mulai Selasa: satu sel kosong (minggu mulai Senin)', () => {
    const cal = calendarMonth([], '2026-12');
    expect(cal.lead).toBe(1);
    expect(cal.days).toHaveLength(31);
    expect(cal.days[0]).toMatchObject({ key: '2026-12-01', date: 1 });
  });

  it('menjumlah per hari WIB, abaikan transfer, mata uang lain, dan yang dihapus', () => {
    const cal = calendarMonth(
      [
        tx('expense', 10_000, at('2026-12-05', 0)),
        tx('expense', 5_000, at('2026-12-05', 23)),
        tx('income', 100_000, at('2026-12-05')),
        tx('transfer', 50_000, at('2026-12-05')),
        tx('expense', 999, at('2026-12-05'), 'USD'),
        { ...tx('expense', 7_000, at('2026-12-05')), deletedAt: 1 },
        tx('expense', 1_000, at('2026-11-30')),
      ],
      '2026-12',
    );
    const d5 = cal.days.find((d) => d.key === '2026-12-05');
    expect(d5).toMatchObject({ expense: 15_000, income: 100_000 });
    expect(cal.days.reduce((s, d) => s + d.expense, 0)).toBe(15_000);
  });

  it('periode tanggal gajian melintasi bulan, kunci cocok dengan dayKey', () => {
    const cal = calendarMonth([tx('expense', 2_000, at('2026-11-25'))], '2026-12', 25);
    expect(cal.days[0]).toMatchObject({ key: '2026-11-25', date: 25, expense: 2_000 });
    expect(cal.days.at(-1)?.key).toBe('2026-12-24');
    expect(cal.days[3]?.key).toBe(dayKey(at('2026-11-28')));
    // 25 Nov 2026 = Rabu -> dua sel kosong.
    expect(cal.lead).toBe(2);
  });
});
