import { beforeEach, describe, expect, it } from 'vitest';
import { transactionsToCsv, walletBalance } from '@tl/core';
import { ENTITY_NAMES } from '@tl/shared';
import { db, TABLE_OF } from './db';
import { deleteAllTransactions, exportBackup, importBackup, importTransactionsCsv } from './backup';
import { addTransaction, ensureSeed } from './repo';
import { addWallet } from './manage';
import { addDebt, addDebtPayment } from './debts';
import { addGoal, addGoalDeposit } from './goals';

async function resetAll() {
  await Promise.all(Object.values(TABLE_OF).map((n) => db[n].clear()));
  await db.meta.clear();
}
beforeEach(resetAll);

async function seedData() {
  await ensureSeed();
  const tunai = (await db.wallets.toArray())[0]!;
  const bca = await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 1_000_000 });
  const food = (await db.categories.toArray()).find((c) => c.name === 'Makan & Minum')!;
  await addTransaction({
    kind: 'expense',
    amount: 25_000,
    walletId: bca.id,
    categoryId: food.id,
    note: 'siang',
  });
  await addTransaction({
    kind: 'transfer',
    amount: 100_000,
    walletId: bca.id,
    toWalletId: tunai.id,
  });
  const d = await addDebt({ person: 'Faruq', direction: 'lend', amount: 100_000 });
  await addDebtPayment(d.id, 40_000);
  const g = await addGoal({ name: 'Laptop', targetAmount: 5_000_000 });
  await addGoalDeposit(g.id, 250_000);
}

const snapshot = async () => {
  const out: Record<string, unknown[]> = {};
  for (const e of ENTITY_NAMES) {
    out[e] = (await db[TABLE_OF[e]].toArray()).sort((a, b) => a.id.localeCompare(b.id));
  }
  return out;
};

describe('cadangan JSON', () => {
  it('ekspor lalu impor ke database kosong mengembalikan semua entitas persis', async () => {
    await seedData();
    const before = await snapshot();
    const json = await exportBackup();
    await resetAll();
    const r = await importBackup(json);
    expect(r.invalid).toBe(0);
    expect(r.updated).toBe(0);
    expect(r.added).toBe(Object.values(before).reduce((n, l) => n + l.length, 0));
    expect(await snapshot()).toEqual(before);
  });

  it('idempoten: impor ulang tidak mengubah apa pun', async () => {
    await seedData();
    const json = await exportBackup();
    const before = await snapshot();
    const r = await importBackup(json);
    expect(r).toMatchObject({ added: 0, updated: 0, invalid: 0 });
    expect(await snapshot()).toEqual(before);
  });

  it('last-write-wins: versi lokal yang lebih baru tidak ditimpa; yang lebih lama diperbarui', async () => {
    await seedData();
    const json = await exportBackup();
    const w = (await db.wallets.toArray()).find((x) => x.name === 'BCA')!;
    // lokal lebih baru dari cadangan -> dipertahankan
    await db.wallets.update(w.id, { name: 'BCA baru', updatedAt: w.updatedAt + 10_000 });
    await importBackup(json);
    expect((await db.wallets.get(w.id))!.name).toBe('BCA baru');
    // lokal lebih lama dari cadangan -> diperbarui
    await db.wallets.update(w.id, { name: 'usang', updatedAt: 1 });
    const r = await importBackup(json);
    expect(r.updated).toBe(1);
    expect((await db.wallets.get(w.id))!.name).toBe('BCA');
  });

  it('catatan terhapus di cadangan ikut menghapus (tombstone menang bila lebih baru)', async () => {
    await seedData();
    const tx = (await db.transactions.toArray())[0]!;
    await db.transactions.update(tx.id, {
      deletedAt: 5_000_000_000_000,
      updatedAt: 5_000_000_000_000,
    });
    const json = await exportBackup();
    await db.transactions.update(tx.id, { deletedAt: null, updatedAt: tx.updatedAt });
    await importBackup(json);
    expect((await db.transactions.get(tx.id))!.deletedAt).not.toBeNull();
  });

  it('record rusak dihitung invalid dan dilewati; sisanya tetap masuk', async () => {
    await seedData();
    const doc = JSON.parse(await exportBackup()) as { data: Record<string, any[]> };
    doc.data.wallet![0] = { ...doc.data.wallet![0], openingBalance: 1.5 };
    doc.data.transaction![0] = { id: 'bukan-uuid' };
    await resetAll();
    const r = await importBackup(JSON.stringify(doc));
    expect(r.invalid).toBe(2);
    expect(await db.wallets.count()).toBe(doc.data.wallet!.length - 1);
  });

  it('menolak berkas yang bukan cadangan, versi lebih baru, dan JSON rusak', async () => {
    await expect(importBackup('bukan json')).rejects.toThrow('bukan cadangan');
    await expect(importBackup('{"app":"lain","data":{}}')).rejects.toThrow('bukan cadangan');
    await expect(importBackup('{"app":"keuangan","version":99,"data":{}}')).rejects.toThrow(
      'lebih baru',
    );
    await expect(importBackup('[]')).rejects.toThrow('bukan cadangan');
  });
});

describe('impor CSV', () => {
  it('putaran ekspor CSV -> database kosong -> impor memulihkan saldo dan jumlah transaksi', async () => {
    await seedData();
    const wallets = await db.wallets.toArray();
    const txs = await db.transactions.toArray();
    const csv = transactionsToCsv(txs, wallets, await db.categories.toArray());
    const balances = new Map(wallets.map((w) => [w.name, walletBalance(w, txs, [])]));

    await resetAll();
    const r = await importTransactionsCsv(csv);
    expect(r.errors).toEqual([]);
    expect(r.added).toBe(txs.length);
    expect(r.createdWallets.sort()).toEqual(['BCA', 'Tunai']);

    const w2 = await db.wallets.toArray();
    const t2 = await db.transactions.toArray();
    // saldo awal tidak ada di CSV: selisih saldo = efek transaksi saja
    for (const w of w2) {
      const original = wallets.find((x) => x.name === w.name)!;
      expect(walletBalance(w, t2, [])).toBe(balances.get(w.name)! - original.openingBalance);
    }
  });

  it('idempoten: impor kedua semuanya terdeteksi duplikat', async () => {
    await seedData();
    const csv = transactionsToCsv(
      await db.transactions.toArray(),
      await db.wallets.toArray(),
      await db.categories.toArray(),
    );
    const before = await db.transactions.count();
    const r = await importTransactionsCsv(csv);
    expect(r.added).toBe(0);
    expect(r.duplicates).toBe(before);
    expect(await db.transactions.count()).toBe(before);
  });

  it('transaksi kembar yang sah dalam satu berkas tetap masuk semua; impor ulang tidak menambah', async () => {
    const csv =
      'Tanggal (WIB),Jenis,Nominal (Rp),Dompet,Dompet tujuan,Kategori,Catatan\r\n' +
      '2026-12-21 08:00,Pengeluaran,5000,Tunai,,Makan,kopi\r\n' +
      '2026-12-21 08:00,Pengeluaran,5000,Tunai,,Makan,kopi\r\n';
    const first = await importTransactionsCsv(csv);
    expect(first.added).toBe(2);
    expect(first.createdCategories).toEqual(['Makan']);
    const again = await importTransactionsCsv(csv);
    expect(again).toMatchObject({ added: 0, duplicates: 2 });
    expect(await db.transactions.count()).toBe(2);
  });

  it('memakai dompet/kategori yang sudah ada (tanpa peduli huruf besar-kecil)', async () => {
    await ensureSeed();
    const csv =
      'Tanggal (WIB),Jenis,Nominal (Rp),Dompet,Dompet tujuan,Kategori,Catatan\r\n' +
      '2026-12-21 08:00,Pengeluaran,5000,TUNAI,,makan & minum,x\r\n';
    const r = await importTransactionsCsv(csv);
    expect(r.createdWallets).toEqual([]);
    expect(r.createdCategories).toEqual([]);
    expect(await db.wallets.count()).toBe(1);
  });

  it('berkas salah: tidak mengubah data, pesan galat dikembalikan', async () => {
    const r = await importTransactionsCsv('a,b\n1,2');
    expect(r.added).toBe(0);
    expect(r.errors[0]).toContain('Format tidak dikenali');
    expect(await db.wallets.count()).toBe(0);
  });
});

describe('hapus semua transaksi', () => {
  it('soft delete semua transaksi aktif; dompet dan kategori tetap', async () => {
    await seedData();
    const wallets = await db.wallets.count();
    const n = await deleteAllTransactions();
    expect(n).toBe(2);
    expect((await db.transactions.toArray()).every((t) => t.deletedAt !== null)).toBe(true);
    expect(await db.wallets.count()).toBe(wallets);
    expect(await deleteAllTransactions()).toBe(0);
  });
});
