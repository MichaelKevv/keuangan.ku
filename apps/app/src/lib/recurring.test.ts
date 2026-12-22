import { beforeEach, describe, expect, it } from 'vitest';
import { billsForMonth, occurrenceId } from '@tl/core';
import { db } from './db';
import { ensureSeed } from './repo';
import { addWallet } from './manage';
import {
  addRecurring,
  deleteRecurring,
  runDueRecurring,
  setBillPaid,
  updateRecurring,
} from './recurring';

const at = (iso: string) => Date.parse(iso);

beforeEach(async () => {
  await Promise.all([
    db.wallets.clear(),
    db.categories.clear(),
    db.transactions.clear(),
    db.budgets.clear(),
    db.recurrings.clear(),
    db.meta.clear(),
  ]);
  await ensureSeed();
});

const wallet = async () => (await db.wallets.toArray())[0]!;
const cat = async (name: string, kind: 'income' | 'expense') =>
  (await db.categories.where('kind').equals(kind).toArray()).find((c) => c.name === name)!;

const gaji = async (over: Record<string, unknown> = {}) =>
  addRecurring({
    name: 'Gaji',
    kind: 'income',
    amount: 5_000_000,
    walletId: (await wallet()).id,
    categoryId: (await cat('Gaji', 'income')).id,
    note: '',
    dayOfMonth: 25,
    startMonth: '2026-10',
    autoPost: true,
    everyMonths: 1,
    toWalletId: null,
    ...over,
  });

describe('jadwal berulang (autoPost)', () => {
  it('membuat transaksi tiap bulan yang sudah jatuh tempo, di tanggal yang benar', async () => {
    await gaji();
    const n = await runDueRecurring(at('2026-12-26T08:00:00+07:00'));
    expect(n).toBe(3);
    const txs = await db.transactions.orderBy('occurredAt').toArray();
    expect(txs.map((t) => t.occurredAt)).toEqual([
      at('2026-10-25T12:00:00+07:00'),
      at('2026-11-25T12:00:00+07:00'),
      at('2026-12-25T12:00:00+07:00'),
    ]);
    expect(txs[0]).toMatchObject({
      kind: 'income',
      amount: 5_000_000,
      note: 'Gaji',
      currency: 'IDR',
    });
  });

  it('idempoten: menjalankan ulang tidak menggandakan', async () => {
    await gaji();
    const now = at('2026-12-26T08:00:00+07:00');
    await runDueRecurring(now);
    expect(await runDueRecurring(now)).toBe(0);
    expect(await db.transactions.count()).toBe(3);
  });

  it('transaksi yang sengaja dihapus pengguna tidak dibuat ulang', async () => {
    await gaji();
    const now = at('2026-12-26T08:00:00+07:00');
    await runDueRecurring(now);
    const nov = (await db.transactions.toArray()).find(
      (t) => t.occurredAt === at('2026-11-25T12:00:00+07:00'),
    )!;
    await db.transactions.update(nov.id, { deletedAt: now, updatedAt: now });
    expect(await runDueRecurring(now + 1000)).toBe(0);
  });

  it('dua perangkat membuat id yang sama (tidak ada duplikat setelah sync)', async () => {
    const r = await gaji();
    await runDueRecurring(at('2026-10-26T08:00:00+07:00'));
    const [t] = await db.transactions.toArray();
    expect(t!.id).toBe(occurrenceId(r.id, '2026-10'));
  });

  it('jadwal dihentikan atau dihapus tidak membuat transaksi baru; riwayat tetap', async () => {
    const r = await gaji();
    await runDueRecurring(at('2026-10-26T08:00:00+07:00'));
    await updateRecurring(r.id, { archived: true });
    expect(await runDueRecurring(at('2026-12-26T08:00:00+07:00'))).toBe(0);
    await updateRecurring(r.id, { archived: false });
    await deleteRecurring(r.id);
    expect(await runDueRecurring(at('2026-12-26T08:00:00+07:00'))).toBe(0);
    expect(await db.transactions.count()).toBe(1);
  });

  it('dompet terhapus: dilewati tanpa error', async () => {
    const r = await gaji();
    await db.wallets.update(r.walletId, { deletedAt: 1, updatedAt: 1 });
    expect(await runDueRecurring(at('2026-12-26T08:00:00+07:00'))).toBe(0);
  });

  it('kategori terhapus: transaksi tetap dibuat tanpa kategori', async () => {
    const r = await gaji();
    await db.categories.update(r.categoryId!, { deletedAt: 1, updatedAt: 1 });
    await runDueRecurring(at('2026-10-26T08:00:00+07:00'));
    expect((await db.transactions.toArray())[0]!.categoryId).toBeNull();
  });
});

describe('validasi jadwal', () => {
  it('menolak dompet tak dikenal, kategori beda jenis, tanggal/nominal tidak valid', async () => {
    await expect(gaji({ walletId: '0190a000-0000-7000-8000-000000000001' })).rejects.toThrow(
      'Dompet tidak ditemukan',
    );
    await expect(gaji({ categoryId: (await cat('Transport', 'expense')).id })).rejects.toThrow(
      'tidak sesuai',
    );
    await expect(gaji({ dayOfMonth: 0 })).rejects.toThrow();
    await expect(gaji({ amount: 0 })).rejects.toThrow();
    await expect(gaji({ name: '  ' })).rejects.toThrow();
  });
  it('update menaikkan updatedAt dan memvalidasi ulang', async () => {
    const r = await gaji();
    const u = await updateRecurring(r.id, { amount: 6_000_000 });
    expect(u.amount).toBe(6_000_000);
    expect(u.updatedAt).toBeGreaterThan(r.updatedAt);
    await expect(updateRecurring(r.id, { dayOfMonth: 40 })).rejects.toThrow();
    await expect(updateRecurring('nope', { amount: 1 })).rejects.toThrow('tidak ditemukan');
  });
});

describe('tagihan (bukan autoPost)', () => {
  const kos = async () =>
    addRecurring({
      name: 'Kos',
      kind: 'expense',
      amount: 800_000,
      walletId: (await wallet()).id,
      categoryId: (await cat('Tagihan', 'expense')).id,
      note: 'Bulanan',
      dayOfMonth: 5,
      startMonth: '2026-11',
      autoPost: false,
    });
  const now = at('2026-12-10T10:00:00+07:00');

  it('tidak dibuat otomatis oleh runDueRecurring', async () => {
    await kos();
    expect(await runDueRecurring(now)).toBe(0);
  });

  it('tandai sudah bayar membuat transaksi; batalkan menghapusnya; bayar lagi memulihkan', async () => {
    const r = await kos();
    await setBillPaid(r, '2026-12', true, now);
    let txs = await db.transactions.toArray();
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({
      id: occurrenceId(r.id, '2026-12'),
      amount: 800_000,
      note: 'Kos · Bulanan',
      occurredAt: now,
    });
    expect(billsForMonth([r], txs, '2026-12', now)[0]!.paid).toBe(true);

    await setBillPaid(r, '2026-12', true, now + 1); // dobel klik: tetap satu
    expect(await db.transactions.count()).toBe(1);

    await setBillPaid(r, '2026-12', false, now + 2);
    txs = await db.transactions.toArray();
    expect(txs[0]!.deletedAt).not.toBeNull();
    expect(billsForMonth([r], txs, '2026-12', now)[0]!.paid).toBe(false);

    await setBillPaid(r, '2026-12', true, now + 3);
    txs = await db.transactions.toArray();
    expect(txs).toHaveLength(1);
    expect(txs[0]!.deletedAt).toBeNull();
    expect(txs[0]!.updatedAt).toBeGreaterThan(now + 2); // LWW: versi pulih lebih baru dari versi hapus
  });

  it('bayar dengan dompet terhapus ditolak', async () => {
    const r = await kos();
    await db.wallets.update(r.walletId, { deletedAt: 1, updatedAt: 1 });
    await expect(setBillPaid(r, '2026-12', true, now)).rejects.toThrow('Dompet tidak ditemukan');
    expect(await db.transactions.count()).toBe(0);
  });
});

describe('transfer berulang & selang bulan', () => {
  it('tahunan hanya membuat transaksi di bulan yang jatuh tempo', async () => {
    await gaji({
      name: 'Asuransi',
      kind: 'expense',
      categoryId: null,
      everyMonths: 12,
      startMonth: '2025-12',
      dayOfMonth: 5,
    });
    expect(await runDueRecurring(at('2026-12-26T08:00:00+07:00'))).toBe(2); // 2025-12 & 2026-12
    const months = (await db.transactions.toArray()).map((t) =>
      new Date(t.occurredAt + 7 * 3_600_000).toISOString().slice(0, 7),
    );
    expect(months.sort()).toEqual(['2025-12', '2026-12']);
  });

  it('transfer otomatis membuat satu baris transfer tanpa kategori', async () => {
    const w1 = await wallet();
    const w2 = await addWallet({ name: 'Tabungan', kind: 'bank', openingBalance: 0 });
    await gaji({
      name: 'Tabungan',
      kind: 'transfer',
      categoryId: null,
      toWalletId: w2.id,
      amount: 500_000,
    });
    expect(await runDueRecurring(at('2026-10-26T08:00:00+07:00'))).toBe(1);
    const [t] = await db.transactions.toArray();
    expect(t).toMatchObject({
      kind: 'transfer',
      walletId: w1.id,
      toWalletId: w2.id,
      categoryId: null,
    });
    expect(await runDueRecurring(at('2026-10-26T09:00:00+07:00'))).toBe(0); // idempoten
  });

  it('transfer ditolak tanpa tujuan, ke dompet yang sama, atau dengan kategori', async () => {
    const w1 = await wallet();
    const base = { name: 'T', kind: 'transfer' as const, categoryId: null };
    await expect(gaji({ ...base, toWalletId: null })).rejects.toThrow();
    await expect(gaji({ ...base, toWalletId: w1.id })).rejects.toThrow();
    const w2 = await addWallet({ name: 'Tabungan', kind: 'bank', openingBalance: 0 });
    await expect(
      gaji({ ...base, toWalletId: w2.id, categoryId: (await cat('Gaji', 'income')).id }),
    ).rejects.toThrow();
  });
});

describe('jadwal mingguan', () => {
  const mingguan = async (over: Record<string, unknown> = {}) =>
    gaji({
      name: 'Uang jajan',
      kind: 'expense',
      amount: 50_000,
      categoryId: null,
      freq: 'weekly',
      everyWeeks: 1,
      startDate: '2026-12-07',
      startMonth: '2026-12',
      dayOfMonth: 7,
      ...over,
    });

  it('mencatat tiap minggu, idempoten', async () => {
    await mingguan();
    const now = at('2026-12-22T08:00:00+07:00');
    expect(await runDueRecurring(now)).toBe(3);
    expect(await runDueRecurring(now)).toBe(0);
    const txs = await db.transactions.orderBy('occurredAt').toArray();
    expect(txs.map((t) => t.occurredAt)).toEqual([
      at('2026-12-07T12:00:00+07:00'),
      at('2026-12-14T12:00:00+07:00'),
      at('2026-12-21T12:00:00+07:00'),
    ]);
  });

  it('tagihan mingguan ditandai bayar per tanggal', async () => {
    const r = await mingguan({ autoPost: false });
    const now = at('2026-12-22T08:00:00+07:00');
    await setBillPaid(r, '2026-12-14', true, now);
    const txs = await db.transactions.toArray();
    const bills = billsForMonth([r], txs, '2026-12', now);
    expect(bills.filter((b) => b.paid).map((b) => b.key)).toEqual(['2026-12-14']);
  });
});
