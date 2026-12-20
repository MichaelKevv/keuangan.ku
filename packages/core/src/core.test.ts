import { describe, expect, it } from 'vitest';
import { walletSchema } from '@tl/shared';
import {
  daysLeftInMonth,
  formatRupiah,
  monthOf,
  monthRange,
  monthSummary,
  parseAmount,
  pickWinner,
  safeToSpend,
  uuidv7,
  walletBalance,
} from './index';

describe('formatRupiah', () => {
  it('memformat dengan pemisah ribuan titik', () => {
    expect(formatRupiah(0)).toBe('Rp 0');
    expect(formatRupiah(999)).toBe('Rp 999');
    expect(formatRupiah(1_250_000)).toBe('Rp 1.250.000');
    expect(formatRupiah(-15_000)).toBe('-Rp 15.000');
  });
  it('menolak non-integer', () => {
    expect(() => formatRupiah(1.5)).toThrow();
  });
});

describe('parseAmount', () => {
  it.each([
    ['15000', 15_000],
    ['15.000', 15_000],
    ['1.250.000', 1_250_000],
    ['Rp 25.000', 25_000],
    ['15rb', 15_000],
    ['15k', 15_000],
    ['1,5jt', 1_500_000],
    ['1.5jt', 1_500_000],
    ['2juta', 2_000_000],
    ['1,234rb', 1_234],
  ])('%s -> %i', (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });
  it.each(['', 'abc', '0', '-5000', '1.5', '12,5', '1..000', '1.00', 'rb'])(
    'menolak %j',
    (input) => {
      expect(parseAmount(input)).toBeNull();
    },
  );
});

describe('uuidv7', () => {
  it('valid menurut skema, versi 7, dan urut waktu', () => {
    const a = uuidv7(1_700_000_000_000);
    const b = uuidv7(1_700_000_000_001);
    expect(a[14]).toBe('7');
    expect(a < b).toBe(true);
    const wallet = {
      id: a,
      updatedAt: 1,
      deletedAt: null,
      name: 'Tunai',
      kind: 'cash',
      currency: 'IDR',
      openingBalance: 0,
      archived: false,
      sortOrder: 0,
    };
    expect(walletSchema.safeParse(wallet).success).toBe(true);
  });
});

describe('waktu (WIB)', () => {
  it('monthOf memakai zona WIB, bukan UTC', () => {
    // 2026-01-31 18:00 UTC = 2026-02-01 01:00 WIB
    expect(monthOf(Date.UTC(2026, 0, 31, 18, 0))).toBe('2026-02');
  });
  it('monthRange mengembalikan [start, end) dalam UTC', () => {
    const { start, end } = monthRange('2026-02');
    expect(start).toBe(Date.UTC(2026, 0, 31, 17, 0)); // 1 Feb 00:00 WIB
    expect(end).toBe(Date.UTC(2026, 1, 28, 17, 0)); // 1 Mar 00:00 WIB
  });
  it('daysLeftInMonth termasuk hari ini', () => {
    expect(daysLeftInMonth(Date.UTC(2026, 1, 1, 0, 0))).toBe(28); // 1 Feb 07:00 WIB
    expect(daysLeftInMonth(Date.UTC(2026, 1, 28, 12, 0))).toBe(1);
  });
});

const W1 = '0190a000-0000-7000-8000-000000000001';
const W2 = '0190a000-0000-7000-8000-000000000002';
const base = { deletedAt: null, occurredAt: Date.UTC(2026, 1, 10) };

describe('walletBalance & monthSummary', () => {
  const txs = [
    { ...base, kind: 'income' as const, amount: 1_000_000, walletId: W1, toWalletId: null },
    { ...base, kind: 'expense' as const, amount: 250_000, walletId: W1, toWalletId: null },
    { ...base, kind: 'transfer' as const, amount: 300_000, walletId: W1, toWalletId: W2 },
    {
      ...base,
      kind: 'expense' as const,
      amount: 999,
      walletId: W1,
      toWalletId: null,
      deletedAt: 5,
    },
  ];
  it('menghitung saldo dari transaksi, mengabaikan yang dihapus', () => {
    expect(walletBalance({ id: W1, openingBalance: 100_000 }, txs)).toBe(550_000);
    expect(walletBalance({ id: W2, openingBalance: 0 }, txs)).toBe(300_000);
  });
  it('ringkasan bulan tidak menghitung transfer', () => {
    expect(monthSummary(txs, '2026-02')).toEqual({
      income: 1_000_000,
      expense: 250_000,
      net: 750_000,
    });
    expect(monthSummary(txs, '2026-03')).toEqual({ income: 0, expense: 0, net: 0 });
  });
});

describe('safeToSpend', () => {
  const now = Date.UTC(2026, 1, 15, 0, 0); // 15 Feb WIB -> 14 hari tersisa
  it('membagi sisa anggaran dengan sisa hari (dibulatkan ke bawah)', () => {
    const r = safeToSpend(3_000_000, 1_000_000, now);
    expect(r.daysLeft).toBe(14);
    expect(r.perDay).toBe(Math.floor(2_000_000 / 14));
    expect(r.over).toBe(false);
  });
  it('0 per hari dan over=true bila anggaran terlampaui', () => {
    const r = safeToSpend(1_000_000, 1_500_000, now);
    expect(r).toMatchObject({ perDay: 0, over: true, remaining: -500_000 });
  });
});

describe('pickWinner (LWW)', () => {
  const v = (updatedAt: number, deletedAt: number | null, x = 'a') => ({ updatedAt, deletedAt, x });
  it('yang lebih baru menang, apa pun urutannya', () => {
    expect(pickWinner(v(1, null), v(2, null))).toEqual(v(2, null));
    expect(pickWinner(v(2, null), v(1, null))).toEqual(v(2, null));
  });
  it('tanpa data lama, yang masuk menang', () => {
    expect(pickWinner(undefined, v(1, null))).toEqual(v(1, null));
  });
  it('seri: penghapusan menang', () => {
    expect(pickWinner(v(5, null), v(5, 5))).toEqual(v(5, 5));
    expect(pickWinner(v(5, 5), v(5, null))).toEqual(v(5, 5));
  });
  it('seri tanpa penghapusan: deterministik dan komutatif', () => {
    const a = v(5, null, 'a');
    const b = v(5, null, 'b');
    expect(pickWinner(a, b)).toEqual(pickWinner(b, a));
  });
  it('idempoten', () => {
    const a = v(5, null, 'a');
    expect(pickWinner(a, a)).toEqual(a);
  });
});
