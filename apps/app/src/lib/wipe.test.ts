import { beforeEach, describe, expect, it } from 'vitest';
import { categorySchema, walletSchema } from '@tl/shared';
import { db } from './db';
import { addTransaction, ensureSeed, seedId } from './repo';
import { hasUnsyncedChanges, wipeLocalData } from './sync';

beforeEach(async () => {
  await wipeLocalData();
  await ensureSeed();
});

describe('data awal dengan id tetap', () => {
  it('dua "perangkat" menghasilkan id dompet/kategori yang sama dan valid', async () => {
    const first = (await db.categories.toArray()).map((c) => c.id).sort();
    const wallet = (await db.wallets.toArray())[0]!;
    expect(wallet.id).toBe(seedId(0, 0));
    await wipeLocalData();
    await ensureSeed();
    expect((await db.categories.toArray()).map((c) => c.id).sort()).toEqual(first);
    expect(new Set(first).size).toBe(first.length);
    expect(() => walletSchema.parse(wallet)).not.toThrow();
    for (const c of await db.categories.toArray())
      expect(() => categorySchema.parse(c)).not.toThrow();
  });

  it('updatedAt paling tua sehingga suntingan pengguna dari perangkat lain selalu menang', async () => {
    const w = (await db.wallets.toArray())[0]!;
    expect(w.updatedAt).toBe(1);
  });
});

describe('perubahan belum tersinkron', () => {
  it('true bila ada baris di atas watermark push', async () => {
    expect(await hasUnsyncedChanges()).toBe(true); // data awal belum pernah terkirim
    await db.meta.put({ key: 'lastPushedUpdatedAt', value: 1 });
    expect(await hasUnsyncedChanges()).toBe(false);
    await addTransaction({ kind: 'expense', amount: 10_000, walletId: seedId(0, 0) });
    expect(await hasUnsyncedChanges()).toBe(true);
  });
});

describe('hapus data lokal', () => {
  it('mengosongkan semua tabel entitas dan meta (termasuk posisi sync)', async () => {
    await addTransaction({ kind: 'expense', amount: 10_000, walletId: seedId(0, 0) });
    await db.meta.put({ key: 'syncUser', value: 'u1' });
    await wipeLocalData();
    expect(await db.transactions.count()).toBe(0);
    expect(await db.wallets.count()).toBe(0);
    expect(await db.categories.count()).toBe(0);
    expect(await db.meta.count()).toBe(0);
  });
});
