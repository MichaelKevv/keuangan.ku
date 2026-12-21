import { describe, expect, it } from 'vitest';
import { dayKey, dayLabel, dayStart, expenseOnDay, groupByDay, monthFeed, moveToDay } from './feed';

const at = (iso: string) => Date.parse(iso); // iso dengan offset +07:00
const tx = (kind: 'income' | 'expense' | 'transfer', amount: number, iso: string, del = false) => ({
  kind,
  amount,
  occurredAt: at(iso),
  deletedAt: del ? 1 : null,
});

describe('hari WIB', () => {
  it('dayKey memakai WIB, bukan UTC (23:30 WIB masih hari yang sama)', () => {
    expect(dayKey(at('2026-12-21T23:30:00+07:00'))).toBe('2026-12-21');
    expect(dayKey(at('2026-12-22T00:10:00+07:00'))).toBe('2026-12-22');
  });
  it('dayStart kebalikan dayKey; tanggal tak ada ditolak', () => {
    expect(dayStart('2026-12-21')).toBe(at('2026-12-21T00:00:00+07:00'));
    expect(() => dayStart('2026-02-31')).toThrow(RangeError);
    expect(() => dayStart('21-12-2026')).toThrow(RangeError);
  });
  it('moveToDay mempertahankan jam', () => {
    const moved = moveToDay(at('2026-12-21T15:45:10+07:00'), '2026-12-05');
    expect(moved).toBe(at('2026-12-05T15:45:10+07:00'));
  });
});

describe('monthFeed & groupByDay', () => {
  const txs = [
    tx('expense', 20_000, '2026-12-21T08:00:00+07:00'),
    tx('income', 500_000, '2026-12-21T09:00:00+07:00'),
    tx('transfer', 100_000, '2026-12-21T10:00:00+07:00'),
    tx('expense', 5_000, '2026-12-20T12:00:00+07:00'),
    tx('expense', 9_999, '2026-12-20T13:00:00+07:00', true),
    tx('expense', 7_000, '2026-11-30T23:59:00+07:00'),
    tx('expense', 8_000, '2027-01-01T00:00:00+07:00'),
  ];
  it('hanya bulan itu, tanpa yang terhapus, terbaru dulu', () => {
    const feed = monthFeed(txs, '2026-12', 'all');
    expect(feed.map((t) => t.amount)).toEqual([100_000, 500_000, 20_000, 5_000]);
  });
  it('filter jenis', () => {
    expect(monthFeed(txs, '2026-12', 'expense').map((t) => t.amount)).toEqual([20_000, 5_000]);
    expect(monthFeed(txs, '2026-12', 'transfer')).toHaveLength(1);
  });
  it('subtotal harian = masuk - keluar, transfer diabaikan', () => {
    const g = groupByDay(monthFeed(txs, '2026-12', 'all'));
    expect(g.map((x) => [x.day, x.net, x.items.length])).toEqual([
      ['2026-12-21', 480_000, 3],
      ['2026-12-20', -5_000, 1],
    ]);
  });
  it('kosong = tanpa grup', () => {
    expect(groupByDay([])).toEqual([]);
  });
});

describe('expenseOnDay & dayLabel', () => {
  const now = at('2026-12-21T13:00:00+07:00');
  it('pengeluaran hari ini saja', () => {
    const txs = [
      tx('expense', 100, '2026-12-21T00:00:00+07:00'),
      tx('expense', 50, '2026-12-21T23:59:59+07:00'),
      tx('expense', 999, '2026-12-20T23:59:59+07:00'),
      tx('income', 777, '2026-12-21T10:00:00+07:00'),
      tx('expense', 5, '2026-12-21T10:00:00+07:00', true),
    ];
    expect(expenseOnDay(txs, now)).toBe(150);
  });
  it('label', () => {
    expect(dayLabel('2026-12-21', now)).toBe('Hari ini');
    expect(dayLabel('2026-12-20', now)).toBe('Kemarin');
    expect(dayLabel('2026-12-05', now)).toBe('5 Des');
  });
});
