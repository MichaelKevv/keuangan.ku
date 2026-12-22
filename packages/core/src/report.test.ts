import { describe, expect, it } from 'vitest';
import {
  budgetProgress,
  categoryBreakdown,
  csvText,
  dailyTotals,
  daysInMonth,
  monthCompare,
  shiftMonth,
  transactionsToCsv,
} from './index';

const FOOD = '0190a000-0000-7000-8000-00000000000a';
const FUEL = '0190a000-0000-7000-8000-00000000000b';
const W1 = '0190a000-0000-7000-8000-000000000001';
const W2 = '0190a000-0000-7000-8000-000000000002';
// 10 Feb 2026 12:00 WIB = 05:00 UTC
const FEB10 = Date.UTC(2026, 1, 10, 5, 0);
const tx = (over: Record<string, unknown> = {}) => ({
  kind: 'expense' as const,
  amount: 10_000,
  categoryId: FOOD as string | null,
  deletedAt: null as number | null,
  occurredAt: FEB10,
  ...over,
});

describe('shiftMonth / daysInMonth', () => {
  it('menggeser lintas tahun', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-03', 0)).toBe('2026-03');
    expect(shiftMonth('2026-03', 25)).toBe('2028-04');
  });
  it('menolak format salah', () => {
    expect(() => shiftMonth('2026-13', 1)).toThrow();
    expect(() => daysInMonth('abc')).toThrow();
  });
  it('jumlah hari termasuk kabisat', () => {
    expect(daysInMonth('2026-02')).toBe(28);
    expect(daysInMonth('2028-02')).toBe(29);
    expect(daysInMonth('2026-12')).toBe(31);
  });
});

describe('categoryBreakdown', () => {
  const txs = [
    tx({ amount: 30_000 }),
    tx({ amount: 10_000, categoryId: FUEL }),
    tx({ amount: 60_000, categoryId: null }),
    tx({ amount: 999, deletedAt: 1 }), // dihapus
    tx({ kind: 'income', amount: 5_000_000 }), // jenis lain
    tx({ kind: 'transfer', amount: 777 }), // transfer tidak dihitung
    tx({ amount: 5_000, occurredAt: Date.UTC(2026, 2, 5) }), // bulan lain
  ];
  it('mengelompokkan, mengurutkan terbesar dulu, dan menghitung porsi', () => {
    const r = categoryBreakdown(txs, '2026-02', 'expense');
    expect(r.map((x) => x.total)).toEqual([60_000, 30_000, 10_000]);
    expect(r[0]).toMatchObject({ categoryId: null, share: 0.6 });
    expect(r.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1);
  });
  it('bulan kosong -> daftar kosong, tanpa NaN', () => {
    expect(categoryBreakdown(txs, '2030-01', 'expense')).toEqual([]);
  });
});

describe('dailyTotals (WIB)', () => {
  it('menaruh transaksi di tanggal WIB yang benar, termasuk lewat tengah malam UTC', () => {
    const lateNightWib = Date.UTC(2026, 1, 9, 17, 30); // 10 Feb 00:30 WIB
    const days = dailyTotals(
      [tx({ amount: 1000, occurredAt: lateNightWib }), tx({ amount: 500 })],
      '2026-02',
      'expense',
    );
    expect(days).toHaveLength(28);
    expect(days[9]).toBe(1500); // tanggal 10
    expect(days.reduce((a, b) => a + b, 0)).toBe(1500);
  });
});

describe('budgetProgress', () => {
  let n = 0;
  const b = (over: Record<string, unknown> = {}) => ({
    id: `b${n++}`,
    categoryId: null as string | null,
    month: '2026-02',
    limit: 1_000_000,
    updatedAt: 1,
    deletedAt: null as number | null,
    ...over,
  });
  const txs = [tx({ amount: 400_000 }), tx({ amount: 700_000, categoryId: FUEL })];

  it('anggaran total memakai seluruh pengeluaran bulan itu', () => {
    const { total } = budgetProgress([b()], txs, '2026-02');
    expect(total).toMatchObject({ spent: 1_100_000, remaining: -100_000, over: true });
    expect(total!.ratio).toBeCloseTo(1.1);
  });
  it('anggaran kategori hanya menghitung kategorinya, urut dari yang paling terpakai', () => {
    const { byCategory } = budgetProgress(
      [b({ categoryId: FOOD, limit: 500_000 }), b({ categoryId: FUEL, limit: 1_000_000 })],
      txs,
      '2026-02',
    );
    // FOOD 400k/500k = 0.8 ; FUEL 700k/1jt = 0.7 -> FOOD paling terpakai
    expect(byCategory.map((x) => [x.categoryId, x.spent, x.over])).toEqual([
      [FOOD, 400_000, false],
      [FUEL, 700_000, false],
    ]);
  });
  it('mengabaikan anggaran bulan lain dan yang dihapus', () => {
    const r = budgetProgress([b({ month: '2026-03' }), b({ deletedAt: 5 })], txs, '2026-02');
    expect(r.total).toBeNull();
  });
  it('duplikat (bulan+kategori sama dari dua perangkat): yang terbaru menang', () => {
    const { total } = budgetProgress(
      [b({ limit: 1, updatedAt: 1 }), b({ limit: 2_000_000, updatedAt: 9 })],
      txs,
      '2026-02',
    );
    expect(total!.limit).toBe(2_000_000);
  });
  it('limit 0: tanpa pengeluaran rasio 0, dengan pengeluaran Infinity dan over', () => {
    expect(budgetProgress([b({ limit: 0 })], [], '2026-02').total).toMatchObject({
      ratio: 0,
      over: false,
    });
    expect(budgetProgress([b({ limit: 0 })], txs, '2026-02').total).toMatchObject({
      ratio: Infinity,
      over: true,
    });
  });
});

describe('CSV', () => {
  it('csvText: escape koma/kutip/baris baru dan blokir injeksi rumus', () => {
    expect(csvText('biasa')).toBe('biasa');
    expect(csvText('a,b')).toBe('"a,b"');
    expect(csvText('dia bilang "hai"')).toBe('"dia bilang ""hai"""');
    expect(csvText('baris1\nbaris2')).toBe('"baris1\nbaris2"');
    expect(csvText('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvText('+1')).toBe("'+1");
    expect(csvText('-1')).toBe("'-1");
    expect(csvText('@SUM(A1)')).toBe("'@SUM(A1)");
  });

  it('transactionsToCsv: header, urutan waktu, BOM, CRLF, tanpa transaksi terhapus', () => {
    const base = { toWalletId: null, categoryId: null, note: '', deletedAt: null };
    const csv = transactionsToCsv(
      [
        {
          ...base,
          kind: 'expense',
          amount: 35_000,
          walletId: W1,
          categoryId: FOOD,
          note: 'nasi, es teh',
          occurredAt: FEB10,
        },
        {
          ...base,
          kind: 'transfer',
          amount: 100_000,
          walletId: W1,
          toWalletId: W2,
          occurredAt: FEB10 - 60_000,
        },
        {
          ...base,
          kind: 'income',
          amount: 1,
          walletId: W1,
          note: 'x',
          occurredAt: FEB10,
          deletedAt: 5,
        },
      ],
      [
        { id: W1, name: 'Tunai' },
        { id: W2, name: 'BCA' },
      ],
      [{ id: FOOD, name: 'Makan & Minum' }],
    );
    expect(csv.startsWith('﻿')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe(
      'Tanggal (WIB),Jenis,Nominal (Rp),Dompet,Dompet tujuan,Kategori,Catatan,Mata uang',
    );
    expect(lines[1]).toBe('2026-02-10 11:59,Transfer,100000,Tunai,BCA,,,IDR'); // lebih awal dulu
    expect(lines[2]).toBe(
      '2026-02-10 12:00,Pengeluaran,35000,Tunai,,Makan & Minum,"nasi, es teh",IDR',
    );
    expect(lines).toHaveLength(4); // header + 2 baris + string kosong setelah CRLF terakhir
  });

  it('nama dompet/kategori jahat tidak bisa menyuntik rumus', () => {
    const csv = transactionsToCsv(
      [
        {
          kind: 'expense',
          amount: 1,
          walletId: W1,
          toWalletId: null,
          categoryId: FOOD,
          note: '=1+1',
          occurredAt: FEB10,
          deletedAt: null,
        },
      ],
      [{ id: W1, name: '=cmd|calc' }],
      [{ id: FOOD, name: '@x' }],
    );
    const row = csv.slice(1).split('\r\n')[1]!;
    expect(row).toBe("2026-02-10 12:00,Pengeluaran,1,'=cmd|calc,,'@x,'=1+1,IDR");
  });
});

describe('monthCompare', () => {
  const at = (iso: string) => Date.parse(iso);
  const e = (amount: number, iso: string, deletedAt: number | null = null) => ({
    kind: 'expense' as const,
    amount,
    categoryId: null,
    occurredAt: at(iso),
    deletedAt,
  });
  const txs = [
    e(100, '2026-11-01T10:00:00+07:00'),
    e(200, '2026-11-03T10:00:00+07:00'),
    e(300, '2026-11-25T10:00:00+07:00'),
    e(50, '2026-12-02T10:00:00+07:00'),
    e(70, '2026-12-03T10:00:00+07:00'),
    e(999, '2026-12-03T11:00:00+07:00', 1), // terhapus: diabaikan
    { ...e(5000, '2026-12-03T12:00:00+07:00'), kind: 'income' as const },
  ];
  const now = at('2026-12-03T20:00:00+07:00');

  it('bulan berjalan: kumulatif sampai hari ini, dibanding bulan lalu di hari yang sama', () => {
    const r = monthCompare(txs, '2026-12', 'expense', now);
    expect(r.throughDay).toBe(3);
    expect(r.current).toEqual([0, 50, 120]);
    expect(r.currentTotal).toBe(120);
    expect(r.previous).toHaveLength(30);
    expect(r.previousSameDay).toBe(300); // 1 Nov (100) + 3 Nov (200); 25 Nov belum dihitung
    expect(r.diff).toBe(-180);
  });

  it('bulan lalu (sudah lewat): penuh sebulan, dibanding sebulan penuh sebelumnya', () => {
    const r = monthCompare(txs, '2026-11', 'expense', now);
    expect(r.throughDay).toBe(30);
    expect(r.currentTotal).toBe(600);
    expect(r.previousSameDay).toBe(0);
    expect(r.diff).toBe(600);
  });

  it('bulan depan: kosong', () => {
    const r = monthCompare(txs, '2027-01', 'expense', now);
    expect(r).toMatchObject({ throughDay: 0, current: [], currentTotal: 0, diff: 0 });
  });

  it('batas bulan: 31 hari vs bulan lalu 30 hari tidak keluar indeks', () => {
    const r = monthCompare(txs, '2026-12', 'expense', at('2026-12-31T12:00:00+07:00'));
    expect(r.throughDay).toBe(31);
    expect(r.previousSameDay).toBe(600); // total penuh November
  });

  it('jenis lain dihitung terpisah', () => {
    expect(monthCompare(txs, '2026-12', 'income', now).currentTotal).toBe(5000);
  });
});
