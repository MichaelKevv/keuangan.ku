import { beforeEach, describe, expect, it } from 'vitest';
import { debtTotals, walletBalance } from '@tl/core';
import { db } from './db';
import { loadDebtMoves } from './debtmoves';
import { ensureSeed } from './repo';
import { saveSplit } from './split';

beforeEach(async () => {
  await Promise.all([
    db.wallets.clear(),
    db.categories.clear(),
    db.transactions.clear(),
    db.debts.clear(),
    db.debtPayments.clear(),
    db.meta.clear(),
  ]);
  await ensureSeed();
});

const wid = async () => (await db.wallets.toArray())[0]!.id;
const saldo = async () =>
  walletBalance(
    (await db.wallets.toArray())[0]!,
    await db.transactions.toArray(),
    await loadDebtMoves(),
  );
const people = [
  { name: 'Saya', share: 1 },
  { name: 'Budi', share: 1 },
  { name: 'Sari', share: 1 },
];

describe('saveSplit', () => {
  it('catat bagian saya + piutang tiap teman; jumlahnya pas dengan total', async () => {
    const r = await saveSplit({
      total: 100_000,
      walletId: await wid(),
      categoryId: null,
      note: 'Makan malam',
      people,
      record: 'mine',
    });
    expect(r.mine).toBe(33_334);
    const [tx] = await db.transactions.toArray();
    expect(tx).toMatchObject({ kind: 'expense', amount: 33_334 });
    expect(tx!.note).toBe('Makan malam (bagian saya)');
    const debts = await db.debts.toArray();
    expect(debts.map((d) => [d.person, d.direction, d.amount])).toEqual([
      ['Budi', 'lend', 33_333],
      ['Sari', 'lend', 33_333],
    ]);
    expect(debtTotals(debts, []).receivable + tx!.amount).toBe(100_000);
    expect(await saldo()).toBe(-100_000);
  });

  it("mode 'all' mencatat seluruh tagihan sebagai pengeluaran", async () => {
    await saveSplit({
      total: 90_000,
      walletId: await wid(),
      categoryId: null,
      note: '',
      people,
      record: 'all',
    });
    expect((await db.transactions.toArray())[0]).toMatchObject({
      amount: 90_000,
      note: 'Bagi tagihan',
    });
    expect(await saldo()).toBe(-90_000); // tidak terpotong dua kali
  });

  it('bobot sebanding; bobot saya 0 tidak membuat transaksi', async () => {
    await saveSplit({
      total: 100_000,
      walletId: await wid(),
      categoryId: null,
      note: 'Traktir',
      people: [
        { name: 'Saya', share: 0 },
        { name: 'A', share: 3 },
        { name: 'B', share: 1 },
      ],
      record: 'mine',
    });
    expect(await db.transactions.count()).toBe(0);
    expect((await db.debts.toArray()).map((d) => d.amount).sort()).toEqual([25_000, 75_000]);
  });

  it('atomik: dompet tidak valid membatalkan semuanya (tidak ada piutang yatim)', async () => {
    await expect(
      saveSplit({
        total: 100_000,
        walletId: '00000000-0000-7000-8000-ffffffffffff', // tidak ada (bukan id data awal)
        categoryId: null,
        note: '',
        people,
        record: 'mine',
      }),
    ).rejects.toThrow();
    expect(await db.debts.count()).toBe(0);
    expect(await db.transactions.count()).toBe(0);
  });

  it('menolak tanpa teman atau nama kosong', async () => {
    const base = {
      total: 10_000,
      walletId: await wid(),
      categoryId: null,
      note: '',
      record: 'mine' as const,
    };
    await expect(saveSplit({ ...base, people: [{ name: 'Saya', share: 1 }] })).rejects.toThrow();
    await expect(
      saveSplit({
        ...base,
        people: [
          { name: 'Saya', share: 1 },
          { name: ' ', share: 1 },
        ],
      }),
    ).rejects.toThrow();
  });
});
