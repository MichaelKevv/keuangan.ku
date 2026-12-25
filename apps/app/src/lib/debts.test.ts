import { beforeEach, describe, expect, it } from 'vitest';
import { debtBalance, debtTotals, goalProgress, walletBalance } from '@tl/core';
import { debtSchema } from '@tl/shared';
import { db } from './db';
import {
  addDebt,
  addDebtPayment,
  addPersonPayment,
  deleteDebt,
  deleteDebtPayment,
  setDebtWallet,
} from './debts';
import { loadDebtMoves } from './debtmoves';
import { addWallet, deleteWallet } from './manage';
import { ensureSeed } from './repo';
import { addGoal, addGoalDeposit, deleteGoal, updateGoal } from './goals';

beforeEach(async () => {
  await Promise.all([
    db.debts.clear(),
    db.debtPayments.clear(),
    db.goals.clear(),
    db.goalDeposits.clear(),
  ]);
});

describe('utang piutang', () => {
  it('cicilan mengurangi sisa; lunas saat penuh; tidak boleh melebihi sisa', async () => {
    const d = await addDebt({ person: ' Faruq ', direction: 'lend', amount: 100_000 });
    expect(d.person).toBe('Faruq');
    await addDebtPayment(d.id, 30_000);
    await addDebtPayment(d.id, 20_000, 'transfer');
    let pays = await db.debtPayments.toArray();
    expect(debtBalance(d, pays)).toMatchObject({ paid: 50_000, remaining: 50_000, settled: false });

    await expect(addDebtPayment(d.id, 50_001)).rejects.toThrow('melebihi sisa');
    await addDebtPayment(d.id, 50_000);
    pays = await db.debtPayments.toArray();
    expect(debtBalance(d, pays).settled).toBe(true);
    await expect(addDebtPayment(d.id, 1)).rejects.toThrow('melebihi sisa');
  });

  it('menolak nominal tidak valid dan utang tak dikenal', async () => {
    const d = await addDebt({ person: 'A', direction: 'borrow', amount: 1000 });
    await expect(addDebtPayment(d.id, 0)).rejects.toThrow();
    await expect(addDebtPayment(d.id, -5)).rejects.toThrow();
    await expect(addDebtPayment(d.id, 1.5)).rejects.toThrow();
    await expect(addDebtPayment('nope', 10)).rejects.toThrow('tidak ditemukan');
    await expect(addDebt({ person: '  ', direction: 'lend', amount: 10 })).rejects.toThrow();
    await expect(addDebt({ person: 'A', direction: 'lend', amount: 0 })).rejects.toThrow();
  });

  it('hapus pembayaran mengembalikan sisa; hapus utang ikut menghapus pembayarannya', async () => {
    const d = await addDebt({ person: 'B', direction: 'borrow', amount: 50_000 });
    const p = await addDebtPayment(d.id, 20_000);
    await deleteDebtPayment(p.id);
    expect(debtBalance(d, await db.debtPayments.toArray()).remaining).toBe(50_000);

    await addDebtPayment(d.id, 10_000);
    await deleteDebt(d.id);
    expect((await db.debts.get(d.id))!.deletedAt).not.toBeNull();
    expect((await db.debtPayments.toArray()).every((x) => x.deletedAt !== null)).toBe(true);
    expect(debtTotals(await db.debts.toArray(), await db.debtPayments.toArray())).toEqual({
      receivable: 0,
      payable: 0,
    });
  });
});

describe('tujuan tabungan', () => {
  it('setor, tarik, dan progres; penarikan tidak boleh melebihi terkumpul', async () => {
    const g = await addGoal({ name: 'Laptop', targetAmount: 1_000_000 });
    await addGoalDeposit(g.id, 400_000);
    await addGoalDeposit(g.id, -100_000, 'darurat');
    const deposits = await db.goalDeposits.toArray();
    expect(goalProgress(g, deposits)).toMatchObject({ saved: 300_000, remaining: 700_000 });
    await expect(addGoalDeposit(g.id, -300_001)).rejects.toThrow('melebihi');
    await addGoalDeposit(g.id, -300_000);
    expect(goalProgress(g, await db.goalDeposits.toArray()).saved).toBe(0);
  });

  it('menolak setoran nol/pecahan, tujuan tak dikenal, target tidak valid', async () => {
    const g = await addGoal({ name: 'Liburan', targetAmount: 500_000 });
    await expect(addGoalDeposit(g.id, 0)).rejects.toThrow();
    await expect(addGoalDeposit(g.id, 2.5)).rejects.toThrow();
    await expect(addGoalDeposit('nope', 10)).rejects.toThrow('tidak ditemukan');
    await expect(addGoal({ name: 'X', targetAmount: 0 })).rejects.toThrow();
    await expect(updateGoal(g.id, { targetAmount: -1 })).rejects.toThrow();
  });

  it('ubah target menaikkan updatedAt; hapus tujuan menghapus setorannya', async () => {
    const g = await addGoal({ name: 'Motor', targetAmount: 1000 });
    const u = await updateGoal(g.id, { targetAmount: 2000, name: 'Motor baru' });
    expect(u.updatedAt).toBeGreaterThan(g.updatedAt);
    await addGoalDeposit(g.id, 500);
    await deleteGoal(g.id);
    expect((await db.goals.get(g.id))!.deletedAt).not.toBeNull();
    expect((await db.goalDeposits.toArray()).every((d) => d.deletedAt !== null)).toBe(true);
  });
});

describe('pembayaran per orang', () => {
  it('dibagi ke pinjaman tertua dulu, total tidak melebihi sisa', async () => {
    const a = await addDebt({ person: 'Faruq', direction: 'lend', amount: 500_000, occurredAt: 1 });
    const b = await addDebt({
      person: 'faruq',
      direction: 'lend',
      amount: 1_000_000,
      occurredAt: 2,
    });
    const rows = await addPersonPayment('FARUQ', 'lend', 700_000);
    expect(rows.map((r) => [r.debtId, r.amount])).toEqual([
      [a.id, 500_000],
      [b.id, 200_000],
    ]);
    await expect(addPersonPayment('Faruq', 'lend', 800_001)).rejects.toThrow(/melebihi/);
    await expect(addPersonPayment('Faruq', 'borrow', 1)).rejects.toThrow(/tidak ditemukan/);
    const payments = await db.debtPayments.toArray();
    expect(debtBalance(b, payments).remaining).toBe(800_000);
  });
});

describe('utang piutang dan saldo dompet', () => {
  beforeEach(async () => {
    await Promise.all([db.wallets.clear(), db.categories.clear()]);
    await ensureSeed();
  });
  const cash = async () => (await db.wallets.toArray())[0]!;
  const saldo = async () => walletBalance(await cash(), [], await loadDebtMoves());

  it('pinjam, bayar, lalu hapus: saldo kembali seperti semula', async () => {
    const { id } = await cash();
    const d = await addDebt({ person: 'A', direction: 'borrow', amount: 150_000, walletId: id });
    expect(await saldo()).toBe(150_000);
    await addPersonPayment('A', 'borrow', 50_000, '', 5, id);
    expect(await saldo()).toBe(100_000);
    await deleteDebt(d.id);
    expect(await saldo()).toBe(0);
  });
  it('catatan lama baru mengubah saldo setelah dompetnya dipilih', async () => {
    const d = await addDebt({ person: 'A', direction: 'borrow', amount: 50_000 });
    await db.debts
      .where('id')
      .equals(d.id)
      .modify((x) => void delete x.walletId);
    expect(await saldo()).toBe(0);
    await setDebtWallet([d.id], (await cash()).id);
    expect(await saldo()).toBe(50_000);
    expect((await db.debts.get(d.id))!.updatedAt).toBeGreaterThan(d.updatedAt);
  });
  it('sync tidak menyamakan "belum ditanya" dengan "tidak lewat dompet"', async () => {
    // Server dan klien lain memvalidasi dengan skema yang sama.
    const d = await addDebt({ person: 'A', direction: 'lend', amount: 1000 });
    expect(debtSchema.parse(JSON.parse(JSON.stringify(d))).walletId).toBeNull();
    const { walletId: _drop, ...old } = d;
    expect(debtSchema.parse(old).walletId).toBeUndefined();
  });
  it('menolak dompet valas dan dompet yang tidak ada', async () => {
    const usd = await addWallet({ name: 'USD', kind: 'bank', currency: 'USD', openingBalance: 0 });
    const base = { person: 'A', direction: 'lend' as const, amount: 1000 };
    await expect(addDebt({ ...base, walletId: usd.id })).rejects.toThrow('Rupiah');
    await expect(addDebt({ ...base, walletId: 'nope' })).rejects.toThrow('tidak ditemukan');
    expect(await db.debts.count()).toBe(0);
  });
  it('dompet yang dipakai utang tidak bisa dihapus', async () => {
    const w = await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    await addDebt({ person: 'A', direction: 'lend', amount: 1000, walletId: w.id });
    await expect(deleteWallet(w.id)).rejects.toThrow('Arsipkan');
  });
});
