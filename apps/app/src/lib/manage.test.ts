import { beforeEach, describe, expect, it } from 'vitest';
import { walletBalance } from '@tl/core';
import { db } from './db';
import {
  InUseError,
  addCategory,
  addWallet,
  deleteCategory,
  deleteWallet,
  editWallet,
  updateCategory,
  updateWallet,
} from './manage';
import { addTransaction, ensureSeed, setBudget } from './repo';

async function reset() {
  await Promise.all([
    db.wallets.clear(),
    db.categories.clear(),
    db.transactions.clear(),
    db.budgets.clear(),
    db.meta.clear(),
  ]);
}
beforeEach(async () => {
  await reset();
  await ensureSeed();
});

const firstWallet = async () => (await db.wallets.toArray())[0]!;
const catNamed = async (name: string, kind: 'income' | 'expense') =>
  (await db.categories.where('kind').equals(kind).toArray()).find((c) => c.name === name)!;

describe('dompet', () => {
  it('menambah dompet dengan saldo awal, urutan bertambah', async () => {
    const w = await addWallet({ name: ' BCA ', kind: 'bank', openingBalance: 2_500_000 });
    expect(w.name).toBe('BCA'); // di-trim oleh skema
    expect(w.sortOrder).toBe(1);
    expect(walletBalance(w, [], [])).toBe(2_500_000);
  });

  it('menolak nama kosong dan saldo awal pecahan', async () => {
    await expect(addWallet({ name: '  ', kind: 'cash', openingBalance: 0 })).rejects.toThrow();
    await expect(addWallet({ name: 'X', kind: 'cash', openingBalance: 1.5 })).rejects.toThrow();
  });

  it('mengubah nama/jenis/saldo awal', async () => {
    const w = await firstWallet();
    await updateWallet(w.id, { name: 'Dompet Harian', openingBalance: 100_000 });
    expect(await db.wallets.get(w.id)).toMatchObject({
      name: 'Dompet Harian',
      openingBalance: 100_000,
    });
    expect((await db.wallets.get(w.id))!.updatedAt).toBeGreaterThanOrEqual(w.updatedAt);
  });

  it('tidak boleh mengarsipkan dompet aktif terakhir; boleh bila ada lainnya, dan bisa dipulihkan', async () => {
    const tunai = await firstWallet();
    await expect(updateWallet(tunai.id, { archived: true })).rejects.toBeInstanceOf(InUseError);
    const bca = await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    await updateWallet(tunai.id, { archived: true });
    expect((await db.wallets.get(tunai.id))!.archived).toBe(true);
    await expect(updateWallet(bca.id, { archived: true })).rejects.toBeInstanceOf(InUseError);
    await updateWallet(tunai.id, { archived: false });
    expect((await db.wallets.get(tunai.id))!.archived).toBe(false);
  });

  it('dompet bertransaksi tidak bisa dihapus (hanya diarsipkan); yang kosong bisa (soft delete)', async () => {
    const tunai = await firstWallet();
    const bca = await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    await addTransaction({ kind: 'income', amount: 1000, walletId: tunai.id });
    await expect(deleteWallet(tunai.id)).rejects.toBeInstanceOf(InUseError);
    await deleteWallet(bca.id);
    expect((await db.wallets.get(bca.id))!.deletedAt).not.toBeNull(); // tombstone agar sync menghapusnya
  });

  it('dompet aktif terakhir tidak bisa dihapus', async () => {
    const tunai = await firstWallet();
    await expect(deleteWallet(tunai.id)).rejects.toBeInstanceOf(InUseError);
  });
});

describe('ubah saldo dompet', () => {
  const saldo = async (id: string) =>
    walletBalance((await db.wallets.get(id))!, await db.transactions.toArray(), []);
  const setup = async () => {
    const w = await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 100_000 });
    await addTransaction({ kind: 'expense', amount: 10_000, walletId: w.id });
    return w;
  };
  const patch = { name: 'BCA', kind: 'bank' as const };

  it('dicatat: turun jadi pengeluaran, naik jadi pemasukan, saldo awal tetap', async () => {
    const w = await setup();
    const food = await catNamed('Makan & Minum', 'expense');
    await editWallet(w.id, patch, { diff: -40_000, record: true, categoryId: food.id });
    expect(await saldo(w.id)).toBe(50_000);
    await editWallet(w.id, patch, { diff: 5_000, record: true, categoryId: null });
    expect(await saldo(w.id)).toBe(55_000);
    expect((await db.wallets.get(w.id))!.openingBalance).toBe(100_000);
    const added = await db.transactions.filter((t) => t.note === 'Penyesuaian saldo').toArray();
    expect(added.map((t) => [t.kind, t.amount, t.categoryId])).toEqual(
      expect.arrayContaining([
        ['expense', 40_000, food.id],
        ['income', 5_000, null],
      ]),
    );
  });
  it('dibetulkan saja: saldo berubah tanpa transaksi baru', async () => {
    const w = await setup();
    await editWallet(w.id, patch, { diff: -90_000, record: false, categoryId: null });
    expect(await saldo(w.id)).toBe(0);
    expect(await db.transactions.count()).toBe(1);
  });
  it('hanya ganti nama tidak membuat transaksi', async () => {
    const w = await setup();
    await editWallet(w.id, { ...patch, name: 'Jago' }, { diff: 0, record: true, categoryId: null });
    expect(await saldo(w.id)).toBe(90_000);
    expect(await db.transactions.count()).toBe(1);
  });
  it('gagal mencatat membatalkan semuanya', async () => {
    const w = await setup();
    const salary = await catNamed('Gaji', 'income');
    await expect(
      editWallet(w.id, { ...patch, name: 'X' }, { diff: -1, record: true, categoryId: salary.id }),
    ).rejects.toThrow('kategori');
    expect((await db.wallets.get(w.id))!.name).toBe('BCA');
  });
});

describe('transfer antar dompet', () => {
  it('memindahkan saldo tanpa mengubah total, dan tercatat sebagai satu transaksi', async () => {
    const tunai = await firstWallet();
    const bca = await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    await addTransaction({ kind: 'income', amount: 1_000_000, walletId: tunai.id });
    await addTransaction({
      kind: 'transfer',
      amount: 400_000,
      walletId: tunai.id,
      toWalletId: bca.id,
    });
    const txs = await db.transactions.toArray();
    expect(txs.filter((t) => t.kind === 'transfer')).toHaveLength(1);
    expect(walletBalance(tunai, txs, [])).toBe(600_000);
    expect(walletBalance(bca, txs, [])).toBe(400_000);
    expect(walletBalance(tunai, txs, []) + walletBalance(bca, txs, [])).toBe(1_000_000);
  });

  it('menolak transfer ke dompet sendiri, dompet tak dikenal, atau dompet terhapus', async () => {
    const tunai = await firstWallet();
    const bca = await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    await expect(
      addTransaction({ kind: 'transfer', amount: 1, walletId: tunai.id, toWalletId: tunai.id }),
    ).rejects.toThrow();
    await expect(
      addTransaction({ kind: 'transfer', amount: 1, walletId: tunai.id, toWalletId: 'tidak-ada' }),
    ).rejects.toThrow('tujuan');
    await deleteWallet(bca.id);
    await expect(
      addTransaction({ kind: 'transfer', amount: 1, walletId: tunai.id, toWalletId: bca.id }),
    ).rejects.toThrow('tujuan');
  });

  it('dompet bisa dibuat dalam mata uang lain, tapi mata uangnya tidak bisa diubah', async () => {
    const usd = await addWallet({
      name: 'Wise',
      kind: 'bank',
      openingBalance: 1050,
      currency: 'USD',
    });
    expect(usd.currency).toBe('USD');
    await expect(updateWallet(usd.id, { currency: 'IDR' })).rejects.toThrow('tidak bisa diubah');
    await updateWallet(usd.id, { currency: 'USD', name: 'Wise USD' });
    expect((await db.wallets.get(usd.id))!.name).toBe('Wise USD');
  });

  it('menolak transfer lintas mata uang', async () => {
    const tunai = await firstWallet();
    const usd = await addWallet({ name: 'USD', kind: 'bank', openingBalance: 0 });
    await db.wallets.update(usd.id, { currency: 'USD' });
    await expect(
      addTransaction({ kind: 'transfer', amount: 100, walletId: tunai.id, toWalletId: usd.id }),
    ).rejects.toThrow('lintas mata uang');
  });
});

describe('kategori', () => {
  it('menambah dan mengubah kategori; warna harus hex valid', async () => {
    const c = await addCategory({ name: 'Arisan', kind: 'expense', icon: '🤝', color: '#0ea5e9' });
    await updateCategory(c.id, { name: 'Arisan RT', color: '#112233' });
    expect(await db.categories.get(c.id)).toMatchObject({ name: 'Arisan RT', color: '#112233' });
    await expect(updateCategory(c.id, { color: 'merah' })).rejects.toThrow();
    await expect(
      addCategory({ name: '', kind: 'income', icon: '💰', color: '#112233' }),
    ).rejects.toThrow();
  });

  it('kategori yang dipakai tidak bisa dihapus; yang belum dipakai bisa, beserta anggarannya', async () => {
    const wallet = await firstWallet();
    const used = await catNamed('Transport', 'expense');
    const free = await addCategory({ name: 'Baru', kind: 'expense', icon: '🆕', color: '#112233' });
    await addTransaction({
      kind: 'expense',
      amount: 5000,
      walletId: wallet.id,
      categoryId: used.id,
    });
    await setBudget('2026-02', free.id, 100_000);

    await expect(deleteCategory(used.id)).rejects.toBeInstanceOf(InUseError);
    await deleteCategory(free.id);
    expect((await db.categories.get(free.id))!.deletedAt).not.toBeNull();
    const budgets = await db.budgets.toArray();
    expect(budgets.every((b) => b.deletedAt !== null)).toBe(true);
  });

  it('transaksi menolak kategori dengan jenis berbeda atau yang sudah dihapus', async () => {
    const wallet = await firstWallet();
    const gaji = await catNamed('Gaji', 'income');
    await expect(
      addTransaction({ kind: 'expense', amount: 1, walletId: wallet.id, categoryId: gaji.id }),
    ).rejects.toThrow('tidak sesuai');
    const free = await addCategory({
      name: 'Sementara',
      kind: 'expense',
      icon: '⏳',
      color: '#112233',
    });
    await deleteCategory(free.id);
    await expect(
      addTransaction({ kind: 'expense', amount: 1, walletId: wallet.id, categoryId: free.id }),
    ).rejects.toThrow('Kategori tidak ditemukan');
  });
});

describe('anggaran per kategori', () => {
  it('terpisah dari anggaran total; set ulang memperbarui bukan menggandakan', async () => {
    const food = await catNamed('Makan & Minum', 'expense');
    await setBudget('2026-02', null, 3_000_000);
    await setBudget('2026-02', food.id, 800_000);
    await setBudget('2026-02', food.id, 900_000);
    const rows = await db.budgets.toArray();
    expect(rows).toHaveLength(2);
    expect(rows.find((b) => b.categoryId === food.id)!.limit).toBe(900_000);
    expect(rows.find((b) => b.categoryId === null)!.limit).toBe(3_000_000);
  });

  it('menolak limit negatif atau pecahan', async () => {
    await expect(setBudget('2026-02', null, -1)).rejects.toThrow();
    await expect(setBudget('2026-02', null, 1.5)).rejects.toThrow();
  });
});

describe('ubah transaksi', () => {
  it('memperbarui field, menaikkan updatedAt, dan saldo mengikuti', async () => {
    const { updateTransaction } = await import('./repo');
    const wallet = await firstWallet();
    const bensin = await catNamed('Transport', 'expense');
    const t = await addTransaction({
      kind: 'expense',
      amount: 10_000,
      walletId: wallet.id,
      categoryId: bensin.id,
    });
    const before = (await db.transactions.get(t.id))!;
    const u = await updateTransaction(t.id, {
      kind: 'expense',
      amount: 25_000,
      walletId: wallet.id,
      categoryId: bensin.id,
      note: ' parkir ',
    });
    expect(u.id).toBe(t.id);
    expect(u.amount).toBe(25_000);
    expect(u.note).toBe('parkir');
    expect(u.updatedAt).toBeGreaterThan(before.updatedAt);
    expect(u.occurredAt).toBe(before.occurredAt); // tanggal tidak berubah bila tidak diminta
    expect(await db.transactions.count()).toBe(1);
    expect(walletBalance(wallet, await db.transactions.toArray(), [])).toBe(-25_000);
  });

  it('menolak kategori beda jenis, transaksi terhapus, dan transaksi tak dikenal', async () => {
    const { updateTransaction, softDelete } = await import('./repo');
    const wallet = await firstWallet();
    const gaji = await catNamed('Gaji', 'income');
    const t = await addTransaction({ kind: 'expense', amount: 1, walletId: wallet.id });
    await expect(
      updateTransaction(t.id, {
        kind: 'expense',
        amount: 1,
        walletId: wallet.id,
        categoryId: gaji.id,
      }),
    ).rejects.toThrow('tidak sesuai');
    await softDelete('transaction', t.id);
    await expect(
      updateTransaction(t.id, { kind: 'expense', amount: 2, walletId: wallet.id }),
    ).rejects.toThrow('tidak ditemukan');
    await expect(
      updateTransaction('nope', { kind: 'expense', amount: 2, walletId: wallet.id }),
    ).rejects.toThrow('tidak ditemukan');
  });

  it('mengubah jenis ke transfer membersihkan kategori', async () => {
    const { updateTransaction } = await import('./repo');
    const tunai = await firstWallet();
    const bca = await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    const food = await catNamed('Makan & Minum', 'expense');
    const t = await addTransaction({
      kind: 'expense',
      amount: 5_000,
      walletId: tunai.id,
      categoryId: food.id,
    });
    const u = await updateTransaction(t.id, {
      kind: 'transfer',
      amount: 5_000,
      walletId: tunai.id,
      toWalletId: bca.id,
    });
    expect(u).toMatchObject({ kind: 'transfer', categoryId: null, toWalletId: bca.id });
  });
});

describe('catat cepat -> repo', () => {
  it('hasil parseQuickEntry langsung diterima addTransaction (kategori bawaan hasil seed)', async () => {
    const { parseQuickEntry } = await import('@tl/core');
    const tunai = await firstWallet();
    const bca = await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    const wallets = await db.wallets.toArray();
    const cats = await db.categories.toArray();

    const e = parseQuickEntry('bensin 20rb bca', wallets, cats)!;
    expect(e.walletId).toBe(bca.id);
    const t = await addTransaction({ ...e, walletId: e.walletId! });
    expect(t).toMatchObject({ kind: 'expense', amount: 20_000, note: 'bensin', walletId: bca.id });
    expect((await db.categories.get(t.categoryId!))!.name).toBe('Transport');

    const g = parseQuickEntry('gaji 5jt', wallets, cats)!;
    const income = await addTransaction({ ...g, walletId: tunai.id });
    expect(income.kind).toBe('income');
    expect((await db.categories.get(income.categoryId!))!.name).toBe('Gaji');

    const x = parseQuickEntry('tf 100rb tunai ke bca', wallets, cats)!;
    const tr = await addTransaction({ ...x, walletId: x.walletId! });
    expect(tr).toMatchObject({ kind: 'transfer', walletId: tunai.id, toWalletId: bca.id });
  });
});

describe('subkategori', () => {
  const kopi = { name: 'Kopi', kind: 'expense', icon: '☕', color: '#64748b' } as const;

  it('satu tingkat, jenis sama, dan induknya tidak bisa dihapus', async () => {
    const makan = await catNamed('Makan & Minum', 'expense');
    const gaji = (await db.categories.filter((c) => c.kind === 'income').first())!;
    const sub = await addCategory({ ...kopi, parentId: makan.id });
    expect(sub.parentId).toBe(makan.id);
    await expect(addCategory({ ...kopi, parentId: sub.id })).rejects.toThrow(/Subkategori/);
    await expect(addCategory({ ...kopi, parentId: gaji.id })).rejects.toThrow(/induk/);
    await expect(updateCategory(makan.id, { parentId: makan.id })).rejects.toThrow(/induk/);
    const lain = await addCategory({ ...kopi, name: 'Lain' });
    await expect(updateCategory(makan.id, { parentId: lain.id })).rejects.toThrow(InUseError);
    await expect(deleteCategory(makan.id)).rejects.toThrow(InUseError);
    await updateCategory(sub.id, { parentId: null });
    await deleteCategory(makan.id);
  });

  it('mengubah nama tidak melepas induknya', async () => {
    const makan = await catNamed('Makan & Minum', 'expense');
    const sub = await addCategory({ ...kopi, parentId: makan.id });
    await updateCategory(sub.id, { name: 'Ngopi' });
    expect(await db.categories.get(sub.id)).toMatchObject({ name: 'Ngopi', parentId: makan.id });
  });
});
