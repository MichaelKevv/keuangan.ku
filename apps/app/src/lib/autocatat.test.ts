import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { KNOWN_SOURCES } from '@tl/core';
import { processNotifications, type RawNotification } from './autocatat';
import { addWallet } from './manage';
import { db } from './db';
import { ensureSeed } from './repo';

beforeEach(async () => {
  await Promise.all([
    db.wallets.clear(),
    db.categories.clear(),
    db.transactions.clear(),
    db.meta.clear(),
  ]);
  await ensureSeed();
});

const T0 = Date.parse('2026-12-20T05:00:00Z');
const n = (over: Partial<RawNotification> = {}): RawNotification => ({
  packageName: 'com.bca',
  title: 'BCA mobile',
  text: 'Pembayaran berhasil Rp25.000 ke Kopi Kenangan',
  postedAt: T0,
  ...over,
});

describe('processNotifications', () => {
  it('mencatat ke dompet yang namanya memuat nama sumber, dengan kategori dari kata kunci', async () => {
    const w = await addWallet({ name: 'BCA Tabungan', kind: 'bank', openingBalance: 0 });
    const r = await processNotifications([n()]);
    expect(r).toMatchObject({ recorded: 1, ignored: 0, duplicates: 0, unmatchedSources: [] });
    const [t] = await db.transactions.toArray();
    expect(t).toMatchObject({ kind: 'expense', amount: 25_000, walletId: w.id, occurredAt: T0 });
    expect(t!.note).toBe('BCA: Kopi Kenangan (otomatis)');
    const cat = await db.categories.get(t!.categoryId!);
    expect(cat?.name).toBe('Makan & Minum');
  });

  it('tanpa dompet yang cocok: tidak mencatat, melaporkan sumbernya', async () => {
    const r = await processNotifications([
      n({ packageName: 'id.dana', text: 'Pembayaran berhasil Rp10.000 ke Toko A' }),
    ]);
    expect(r.recorded).toBe(0);
    expect(r.unmatchedSources).toEqual(['DANA']);
    expect(await db.transactions.count()).toBe(0);
  });

  it('OTP/promo/paket asing diabaikan', async () => {
    await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    const r = await processNotifications([
      n({ text: 'Kode OTP 123456 untuk transaksi Rp50.000' }),
      n({ packageName: 'com.whatsapp', text: 'Transfer masuk Rp1.000.000' }),
    ]);
    expect(r).toMatchObject({ recorded: 0, ignored: 2 });
  });

  it('dedupe: notifikasi kembar dalam 2 menit dicatat sekali, juga lintas pemanggilan', async () => {
    await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    const r1 = await processNotifications([n(), n({ postedAt: T0 + 5_000 })]);
    expect(r1).toMatchObject({ recorded: 1, duplicates: 1 });
    const r2 = await processNotifications([n({ postedAt: T0 + 60_000 })]);
    expect(r2).toMatchObject({ recorded: 0, duplicates: 1 });
    // pembelian yang sama 10 menit kemudian = transaksi baru yang sah
    const r3 = await processNotifications([n({ postedAt: T0 + 10 * 60_000 })]);
    expect(r3.recorded).toBe(1);
    expect(await db.transactions.count()).toBe(2);
  });

  it('transfer masuk dicatat sebagai pemasukan', async () => {
    await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    await processNotifications([n({ text: 'Transfer masuk Rp1.500.000 dari BUDI' })]);
    expect((await db.transactions.toArray())[0]).toMatchObject({
      kind: 'income',
      amount: 1_500_000,
    });
  });
});

describe('isi saldo dan kebiasaan pengguna', () => {
  it('isi saldo antar dompet sendiri = satu transfer, walau bank dan e-wallet sama-sama memberi tahu', async () => {
    const bri = await addWallet({ name: 'BRI', kind: 'bank', openingBalance: 0 });
    const gopay = await addWallet({ name: 'GoPay', kind: 'ewallet', openingBalance: 0 });
    const masuk = n({
      packageName: 'com.gojek.gopay',
      title: 'GoPay',
      text: 'Top up Rp50.000 dari BRI berhasil',
    });
    expect((await processNotifications([masuk])).recorded).toBe(1);
    const keluar = n({
      packageName: 'id.co.bri.brimo',
      title: 'BRImo',
      text: 'Top Up GoPay sebesar Rp50.000 berhasil',
      postedAt: T0 + 20_000,
    });
    expect(await processNotifications([keluar])).toMatchObject({ recorded: 0, duplicates: 1 });
    const all = await db.transactions.toArray();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ kind: 'transfer', walletId: bri.id, toWalletId: gopay.id });
  });

  it('kategori yang dikoreksi pengguna dipakai untuk notifikasi berikutnya', async () => {
    await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    await processNotifications([n()]);
    const hiburan = (await db.categories.toArray()).find((c) => c.name === 'Hiburan')!;
    const [t] = await db.transactions.toArray();
    await db.transactions.update(t!.id, { categoryId: hiburan.id });
    await processNotifications([n({ postedAt: T0 + 86_400_000 })]);
    const later = await db.transactions.where('occurredAt').above(T0).first();
    expect(later?.categoryId).toBe(hiburan.id);
  });
});

describe('Catatan Finansial myBCA', () => {
  const ringkas = (over: Partial<RawNotification> = {}) =>
    n({
      packageName: 'com.bca.mybca.omni.android',
      title: 'Catatan Finansial',
      text: 'Pengeluaran sebesar IDR 25,000.00 di kategori Transfer Rekening.',
      ...over,
    });
  const topUp = (postedAt: number) =>
    n({ packageName: 'id.dana', title: 'DANA', text: 'Berhasil top up saldo Rp25.000 dari BCA.', postedAt }); // prettier-ignore

  it('dicatat sebagai pengeluaran di dompet BCA', async () => {
    const w = await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    expect((await processNotifications([ringkas()])).recorded).toBe(1);
    expect((await db.transactions.toArray())[0]).toMatchObject({
      kind: 'expense',
      amount: 25_000,
      walletId: w.id,
      note: 'BCA: Transfer Rekening (otomatis)',
    });
  });

  it('BCA mobile memberi tahu transaksi yang sama: sekali saja, urutan mana pun', async () => {
    await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    await processNotifications([n(), ringkas({ postedAt: T0 + 5_000 })]);
    expect(await db.transactions.count()).toBe(1);
    const besok = T0 + 86_400_000;
    await processNotifications([ringkas({ postedAt: besok }), n({ postedAt: besok + 5_000 })]);
    expect(await db.transactions.count()).toBe(2);
  });

  it('dua belanja sama besar yang masing-masing diberitahukan dua kali tetap dua', async () => {
    await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    await processNotifications([
      n(),
      ringkas({ postedAt: T0 + 1_000 }),
      n({ postedAt: T0 + 30_000, text: 'Pembayaran berhasil Rp25.000 ke Warung B' }),
      ringkas({
        postedAt: T0 + 31_000,
        text: 'Pengeluaran sebesar IDR 25,000.00 di kategori Makanan.',
      }),
    ]);
    expect(await db.transactions.count()).toBe(2);
  });

  it.each([
    ['ringkasan lebih dulu', 0, 20_000],
    ['e-wallet lebih dulu', 20_000, 0],
  ])('isi saldo e-wallet jadi satu transfer: %s', async (_, a, b) => {
    const bca = await addWallet({ name: 'BCA', kind: 'bank', openingBalance: 0 });
    const dana = await addWallet({ name: 'DANA', kind: 'ewallet', openingBalance: 0 });
    // Terpisah, seperti saat aplikasi dibuka di antara keduanya.
    const items = [ringkas({ postedAt: T0 + a }), topUp(T0 + b)];
    for (const i of items.sort((x, y) => x.postedAt - y.postedAt)) await processNotifications([i]);
    const all = await db.transactions.toArray();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ kind: 'transfer', walletId: bca.id, toWalletId: dana.id });
  });
});

describe('paritas daftar paket Kotlin/Java <-> TypeScript', () => {
  it('NotifListenerService.ALLOWED sama dengan KNOWN_SOURCES', () => {
    const java = readFileSync(
      join(
        import.meta.dirname,
        '../../android/app/src/main/java/id/trilinedlabs/keuangan/NotifListenerService.java',
      ),
      'utf8',
    );
    const block = /ALLOWED = new HashSet<>\(Arrays\.asList\(([\s\S]*?)\)\);/.exec(java)![1]!;
    const pkgs = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]!).sort();
    expect(pkgs).toEqual(Object.keys(KNOWN_SOURCES).sort());
  });
});
