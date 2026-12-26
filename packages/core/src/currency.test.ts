import { describe, expect, it } from 'vitest';
import {
  categoryBreakdown,
  formatMoney,
  isBaseCurrency,
  monthSummary,
  editableAmount,
  parseBalance,
  parseMoneyInput,
  parseTransactionCsv,
  plainAmount,
  transactionsToCsv,
} from './index';
import { expenseOnDay, groupByDay } from './feed';

describe('format & parse mata uang', () => {
  it('Rupiah tetap gaya lama; lainnya kode + desimal sesuai ISO 4217', () => {
    expect(formatMoney(1_250_000)).toBe(formatMoney(1_250_000, 'IDR'));
    expect(formatMoney(123_450, 'USD')).toBe('USD 1.234,50');
    expect(formatMoney(-5, 'USD')).toBe('-USD 0,05');
    expect(formatMoney(1500, 'JPY')).toBe('JPY 1.500');
  });

  it('parseMoneyInput menerima titik/koma desimal dan pemisah ribuan', () => {
    expect(parseMoneyInput('12.50', 'USD')).toBe(1250);
    expect(parseMoneyInput('12,5', 'USD')).toBe(1250);
    expect(parseMoneyInput('1.234,50', 'USD')).toBe(123_450);
    expect(parseMoneyInput('1,234.50', 'USD')).toBe(123_450);
    expect(parseMoneyInput('1.234', 'USD')).toBe(123_400); // 3 angka = ribuan
    expect(parseMoneyInput('$ 3', 'USD')).toBe(300);
    expect(parseMoneyInput('1.500', 'JPY')).toBe(1500);
    expect(parseMoneyInput('15rb')).toBe(15_000);
    for (const bad of ['', 'abc', '0', '-1', '1.2.3x']) {
      expect(parseMoneyInput(bad, 'USD')).toBeNull();
    }
  });

  it('plainAmount bolak-balik dengan parseMoneyInput', () => {
    expect(plainAmount(1250, 'USD')).toBe('12.50');
    expect(plainAmount(1_250_000)).toBe('1250000');
    expect(plainAmount(1500, 'JPY')).toBe('1500');
    for (const n of [1, 99, 100, 123_456]) {
      expect(parseMoneyInput(plainAmount(n, 'USD'), 'USD')).toBe(n);
    }
  });

  it('data lama tanpa mata uang dianggap Rupiah', () => {
    expect(isBaseCurrency({})).toBe(true);
    expect(isBaseCurrency({ currency: 'IDR' })).toBe(true);
    expect(isBaseCurrency({ currency: 'USD' })).toBe(false);
  });
});

describe('ringkasan hanya menghitung Rupiah (tanpa kurs)', () => {
  const at = Date.parse('2026-02-10T10:00:00+07:00');
  const base = {
    occurredAt: at,
    deletedAt: null,
    categoryId: 'c',
    walletId: 'w',
    toWalletId: null,
  };
  const txs = [
    { ...base, kind: 'expense' as const, amount: 50_000 },
    { ...base, kind: 'expense' as const, amount: 2000, currency: 'USD' },
    { ...base, kind: 'income' as const, amount: 900, currency: 'USD' },
  ];

  it('monthSummary', () => {
    expect(monthSummary(txs, '2026-02')).toEqual({ income: 0, expense: 50_000, net: -50_000 });
  });
  it('categoryBreakdown', () => {
    const rows = categoryBreakdown(txs, '2026-02', 'expense');
    expect(rows.reduce((s, r) => s + r.total, 0)).toBe(50_000);
  });
  it('feed: subtotal hari dan pengeluaran hari ini', () => {
    expect(groupByDay(txs)[0]!.net).toBe(-50_000);
    expect(expenseOnDay(txs, at)).toBe(50_000);
  });
});

describe('CSV dengan mata uang', () => {
  const at = Date.parse('2026-02-10T10:00:00+07:00');
  const wallets = [
    { id: 'w1', name: 'Wise' },
    { id: 'w2', name: 'BCA' },
  ];
  const categories = [{ id: 'c1', name: 'Makan' }];
  const row = { toWalletId: null, categoryId: 'c1', note: '', occurredAt: at, deletedAt: null };

  it('ekspor lalu impor mempertahankan mata uang dan nominal', () => {
    const csv = transactionsToCsv(
      [
        { ...row, kind: 'expense', amount: 1250, currency: 'USD', walletId: 'w1' },
        { ...row, kind: 'expense', amount: 5_000_000, walletId: 'w2', occurredAt: at + 1 },
      ],
      wallets,
      categories,
    );
    const { rows, errors } = parseTransactionCsv(csv);
    expect(errors).toEqual([]);
    expect(rows[0]).toMatchObject({ amount: 1250, currency: 'USD', wallet: 'Wise' });
    expect(rows[1]).toMatchObject({ amount: 5_000_000, wallet: 'BCA' });
    expect(rows[1]!.currency).toBeUndefined();
  });

  it('mata uang tak dikenal ditolak per baris', () => {
    const csv = transactionsToCsv(
      [{ ...row, kind: 'expense', amount: 100, currency: 'USD', walletId: 'w1' }],
      wallets,
      categories,
    ).replace(/USD\s*$/, 'XXX');
    const { rows, errors } = parseTransactionCsv(csv);
    expect(rows).toEqual([]);
    expect(errors[0]).toContain('mata uang tidak dikenal');
  });
});

describe('parseBalance', () => {
  it('menerima nol dan minus, dan selalu bisa membaca isi kolom ubah', () => {
    expect(parseBalance('0')).toBe(0);
    expect(parseBalance('0.00', 'USD')).toBe(0);
    expect(parseBalance('-15rb')).toBe(-15_000);
    for (const [n, cur] of [
      [6_000, 'IDR'],
      [0, 'IDR'],
      [-1_250_000, 'IDR'],
      [-1_250, 'USD'],
      [5, 'USD'],
    ] as const) {
      expect(parseBalance(editableAmount(n, cur), cur)).toBe(n);
    }
  });
  it('menolak yang kosong dan bukan angka', () => {
    for (const s of ['', '-', 'abc']) expect(parseBalance(s)).toBeNull();
  });
});
