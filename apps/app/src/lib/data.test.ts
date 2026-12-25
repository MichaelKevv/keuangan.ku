import { beforeEach, describe, expect, it, vi } from 'vitest';
import { walletBalance } from '@tl/core';
import { createApp } from '../../../api/src/app';
import type { AuthProvider } from '../../../api/src/auth';
import { createTestD1 } from '../../../api/test/d1-shim';
import { db } from './db';
import { addTransaction, ensureSeed, setBudget, setMonthlyBudget, softDelete } from './repo';
import { claimSyncUser, hasUnsyncedChanges, syncOnce } from './sync';

async function resetLocal() {
  await Promise.all([
    db.wallets.clear(),
    db.categories.clear(),
    db.transactions.clear(),
    db.budgets.clear(),
    db.recurrings.clear(),
    db.settings.clear(),
    db.meta.clear(),
  ]);
  await Promise.all([db.outbox.clear()]);
}

beforeEach(resetLocal);

describe('repo', () => {
  it('seed membuat dompet Tunai + kategori Indonesia, dan aman dipanggil berulang', async () => {
    await ensureSeed();
    await ensureSeed();
    expect(await db.wallets.count()).toBe(1);
    const cats = await db.categories.toArray();
    const names = cats.map((c) => c.name);
    expect(names).toContain('Makan & Minum');
    expect(names).toContain('Gaji');
    expect(new Set(cats.map((c) => c.id)).size).toBe(cats.length);
  });

  it('transaksi mengubah saldo dihitung; soft delete mengembalikannya', async () => {
    await ensureSeed();
    const wallet = (await db.wallets.toArray())[0]!;
    await addTransaction({ kind: 'income', amount: 1_000_000, walletId: wallet.id });
    const spend = await addTransaction({ kind: 'expense', amount: 250_000, walletId: wallet.id });
    expect(walletBalance(wallet, await db.transactions.toArray(), [])).toBe(750_000);

    await softDelete('transaction', spend.id);
    const row = await db.transactions.get(spend.id);
    expect(row?.deletedAt).not.toBeNull(); // baris tetap ada (tombstone) agar sync menghapusnya
    expect(walletBalance(wallet, await db.transactions.toArray(), [])).toBe(1_000_000);
  });

  it('menolak nominal tidak valid dan transfer ke dompet sendiri', async () => {
    await ensureSeed();
    const wallet = (await db.wallets.toArray())[0]!;
    await expect(
      addTransaction({ kind: 'expense', amount: 0, walletId: wallet.id }),
    ).rejects.toThrow();
    await expect(
      addTransaction({ kind: 'expense', amount: 1.5, walletId: wallet.id }),
    ).rejects.toThrow();
    await expect(
      addTransaction({
        kind: 'transfer',
        amount: 1000,
        walletId: wallet.id,
        toWalletId: wallet.id,
      }),
    ).rejects.toThrow();
  });

  it('anggaran bulanan: satu per bulan, set ulang memperbarui, bukan menggandakan', async () => {
    await setMonthlyBudget('2026-02', 3_000_000);
    await setMonthlyBudget('2026-02', 4_000_000);
    const rows = await db.budgets.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.limit).toBe(4_000_000);
  });
});

describe('sync klien <-> API (end-to-end, SQLite asli)', () => {
  const auth: AuthProvider = {
    async resolveUserId(c) {
      return c.req.header('authorization')?.replace('Bearer ', '') ?? null;
    },
  };
  type Server = {
    app: ReturnType<typeof createApp>;
    env: { DB: D1Database; ALLOWED_ORIGINS: string };
  };
  let server: Server;
  beforeEach(async () => {
    const DB = createTestD1();
    server = { app: createApp({ auth }), env: { DB, ALLOWED_ORIGINS: '' } };
    // Sync = premium/uji coba: akun uji baru dibuat (masih dalam uji coba 14 hari).
    for (const id of ['user-1', 'user-2']) {
      await DB.prepare('INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)')
        .bind(id, id + '@example.com', Date.now())
        .run();
    }
  });

  function makeOpts(token: string | null, s: Server = server) {
    return {
      baseUrl: 'http://api.test',
      getToken: async () => token,
      fetchImpl: ((url: string, init?: RequestInit) =>
        s.app.request(url.replace('http://api.test', ''), init, s.env)) as typeof fetch,
    };
  }

  it('perangkat A mengirim, perangkat B (database kosong) menerima data yang identik', async () => {
    await ensureSeed();
    const wallet = (await db.wallets.toArray())[0]!;
    await addTransaction({ kind: 'income', amount: 5_000_000, walletId: wallet.id, note: 'gaji' });
    const spend = await addTransaction({ kind: 'expense', amount: 35_000, walletId: wallet.id });
    await softDelete('transaction', spend.id);

    const before = {
      wallets: await db.wallets.toArray(),
      categories: await db.categories.toArray(),
      transactions: await db.transactions.toArray(),
    };
    const a = await syncOnce(makeOpts('user-1'));
    expect(a.pushed).toBe(
      before.wallets.length + before.categories.length + before.transactions.length,
    );

    await resetLocal(); // "perangkat B": penyimpanan lokal kosong
    const b = await syncOnce(makeOpts('user-1'));
    expect(b.pulled).toBe(a.pushed);

    const byId = <T extends { id: string }>(xs: T[]) =>
      [...xs].sort((x, y) => x.id.localeCompare(y.id));
    expect(byId(await db.wallets.toArray())).toEqual(byId(before.wallets));
    expect(byId(await db.categories.toArray())).toEqual(byId(before.categories));
    expect(byId(await db.transactions.toArray())).toEqual(byId(before.transactions));
  });

  it('jadwal berulang: dua perangkat membuat transaksi sendiri-sendiri, setelah sync tetap satu', async () => {
    const { addRecurring, runDueRecurring } = await import('./recurring');
    await ensureSeed();
    const wallet = (await db.wallets.toArray())[0]!;
    const income = (await db.categories.toArray()).find((c) => c.name === 'Gaji')!;
    await addRecurring({
      name: 'Gaji',
      kind: 'income',
      amount: 5_000_000,
      walletId: wallet.id,
      categoryId: income.id,
      note: '',
      dayOfMonth: 25,
      startMonth: '2026-11',
      autoPost: true,
    });
    const now = Date.parse('2026-12-26T08:00:00+07:00');
    await syncOnce(makeOpts('user-1')); // A mengirim jadwal + dompet + kategori (belum ada transaksi)
    expect(await runDueRecurring(now)).toBe(2); // A offline membuat Nov + Des

    // Perangkat B menarik jadwal dari server dan membuat transaksi yang sama secara mandiri.
    const aTxs = await db.transactions.toArray();
    await resetLocal();
    await syncOnce(makeOpts('user-1'));
    expect(await db.recurrings.count()).toBe(1);
    expect(await runDueRecurring(now)).toBe(2);
    const bTxs = await db.transactions.toArray();
    expect(bTxs.map((t) => t.id).sort()).toEqual(aTxs.map((t) => t.id).sort()); // id deterministik

    // B lalu A sinkron: server menyimpan satu salinan per bulan.
    await syncOnce(makeOpts('user-1'));
    await resetLocal();
    await syncOnce(makeOpts('user-1'));
    expect(await db.transactions.count()).toBe(2);
  });

  it('sync kedua tanpa perubahan tidak mengirim apa-apa (outbox kosong)', async () => {
    await ensureSeed();
    await syncOnce(makeOpts('user-1'));
    const again = await syncOnce(makeOpts('user-1'));
    expect(again.pushed).toBe(0);
  });

  it('data pengguna lain tidak ikut tertarik', async () => {
    await ensureSeed();
    await syncOnce(makeOpts('user-1'));
    await resetLocal();
    const other = await syncOnce(makeOpts('user-2'));
    expect(other.pulled).toBe(0);
    expect(await db.wallets.count()).toBe(0);
  });

  it('ganti akun: claimSyncUser mereset penanda sehingga data lokal terkirim ke akun baru', async () => {
    await ensureSeed();
    await claimSyncUser('user-1');
    const first = await syncOnce(makeOpts('user-1'));
    expect(first.pushed).toBeGreaterThan(0);

    // Tanpa reset, sync ke akun lain tidak mengirim apa pun (bug yang dicegah claimSyncUser).
    expect((await syncOnce(makeOpts('user-2'))).pushed).toBe(0);

    await claimSyncUser('user-2'); // akun berganti -> mulai dari nol
    expect((await syncOnce(makeOpts('user-2'))).pushed).toBe(first.pushed);

    await claimSyncUser('user-2'); // akun yang sama -> tidak mereset
    expect((await syncOnce(makeOpts('user-2'))).pushed).toBe(0);
  });

  it('tanpa login atau ditolak server: error jelas, data lokal tidak tersentuh', async () => {
    await ensureSeed();
    await expect(syncOnce(makeOpts(null))).rejects.toThrow('Belum login');
    const closed: Server = {
      app: createApp({ auth: { resolveUserId: async () => null } }),
      env: server.env,
    };
    await expect(syncOnce(makeOpts('x', closed))).rejects.toThrow('Push gagal: 401');
    expect(await db.wallets.count()).toBe(1);
  });

  /** Kosongkan penyimpanan lokal lalu isi dengan salinan: berpindah "perangkat" dalam satu proses. */
  async function device() {
    const dump = await Promise.all(
      db.tables.map(async (t) => [t.name, await t.toArray()] as const),
    );
    return async () => {
      await Promise.all(db.tables.filter((t) => t.name !== 'outbox').map((t) => t.clear()));
      for (const [name, rows] of dump) if (name !== 'outbox') await db.table(name).bulkPut(rows);
      await db.outbox.clear();
      await db.outbox.bulkPut(dump.find(([n]) => n === 'outbox')![1]);
    };
  }

  it('baris lama (dipulihkan dari cadangan) tetap terkirim walau sudah pernah sync', async () => {
    await ensureSeed();
    const wallet = (await db.wallets.toArray())[0]!;
    const tx = await addTransaction({ kind: 'expense', amount: 1_000, walletId: wallet.id });
    await syncOnce(makeOpts('user-1'));
    const old = { ...tx, id: crypto.randomUUID(), updatedAt: tx.updatedAt - 86_400_000 };
    await db.transactions.put(old);
    expect(await hasUnsyncedChanges()).toBe(true);
    expect((await syncOnce(makeOpts('user-1'))).pushed).toBe(1);
  });

  it('jam perangkat lain lebih maju: catatan dan suntingan di perangkat ini tidak hilang', async () => {
    await ensureSeed();
    const wallet = (await db.wallets.toArray())[0]!;
    const tx = await addTransaction({ kind: 'expense', amount: 1_000, walletId: wallet.id });
    // Ditulis perangkat yang jamnya 1 jam lebih cepat, sudah ada di server dan di sini.
    await db.transactions.put({ ...tx, amount: 2_000, updatedAt: tx.updatedAt + 3_600_000 });
    await syncOnce(makeOpts('user-1'));

    const fresh = await addTransaction({ kind: 'expense', amount: 3_000, walletId: wallet.id });
    await softDelete('transaction', tx.id);
    await syncOnce(makeOpts('user-1'));
    await resetLocal();
    await syncOnce(makeOpts('user-1'));
    expect(await db.transactions.get(fresh.id)).toBeDefined();
    expect((await db.transactions.get(tx.id))?.deletedAt).not.toBeNull();
  });

  it('baris yang ditarik tidak dikirim balik', async () => {
    await ensureSeed();
    await syncOnce(makeOpts('user-1'));
    await resetLocal();
    const b = await syncOnce(makeOpts('user-1'));
    expect(b.pulled).toBeGreaterThan(0);
    expect(b.pushed).toBe(0);
    expect(await hasUnsyncedChanges()).toBe(false);
  });

  it('yang dicatat saat pengiriman berjalan tetap terkirim', async () => {
    await ensureSeed();
    const wallet = (await db.wallets.toArray())[0]!;
    const tx = await addTransaction({ kind: 'expense', amount: 1_000, walletId: wallet.id });
    const base = makeOpts('user-1');
    let edited = false;
    await syncOnce({
      ...base,
      fetchImpl: (async (url: string, init?: RequestInit) => {
        if (!edited && url.includes('push')) {
          edited = true; // isi permintaan sudah disusun; suntingan ini datang belakangan
          await db.transactions.update(tx.id, { amount: 9_000, updatedAt: tx.updatedAt + 1 });
        }
        return base.fetchImpl(url, init);
      }) as typeof fetch,
    });
    await resetLocal();
    await syncOnce(makeOpts('user-1'));
    expect((await db.transactions.get(tx.id))?.amount).toBe(9_000);
  });

  it('jadwal berulang: yang dihapus pengguna di HP tidak hidup lagi karena dibuat perangkat lain', async () => {
    const { addRecurring, runDueRecurring } = await import('./recurring');
    await ensureSeed();
    const wallet = (await db.wallets.toArray())[0]!;
    await addRecurring({
      name: 'Kos',
      kind: 'expense',
      amount: 1_000_000,
      walletId: wallet.id,
      categoryId: null,
      note: '',
      dayOfMonth: 5,
      startMonth: '2026-12',
      autoPost: true,
    });
    await syncOnce(makeOpts('user-1'));
    const web = await device(); // web sudah punya jadwalnya, belum membuat transaksinya
    await runDueRecurring(Date.parse('2026-12-06T08:00:00+07:00'));
    const id = (await db.transactions.toArray())[0]!.id;
    await softDelete('transaction', id);
    await syncOnce(makeOpts('user-1'));

    await web();
    await runDueRecurring(Date.now() + 60_000); // dibuka belakangan
    expect((await db.transactions.get(id))?.deletedAt).toBeNull();
    await syncOnce(makeOpts('user-1'));
    expect((await db.transactions.get(id))?.deletedAt).not.toBeNull();
  });

  it('anggaran bulan yang sama dari dua perangkat menjadi satu', async () => {
    await ensureSeed();
    const food = (await db.categories.toArray())[0]!;
    await setBudget('2026-12', food.id, 100_000);
    await setMonthlyBudget('2026-12', 2_000_000);
    await syncOnce(makeOpts('user-1'));
    await resetLocal();
    await setMonthlyBudget('2026-12', 3_000_000); // HP, belum pernah sinkron
    await syncOnce(makeOpts('user-1'));
    const live = (await db.budgets.toArray()).filter((b) => b.deletedAt === null);
    expect(live).toHaveLength(2);
    expect(live.find((b) => b.categoryId === null)?.limit).toBe(3_000_000);
  });

  it('anggaran dobel dari versi lama (id acak) digabung, yang terbaru dipakai', async () => {
    const row = { categoryId: null, month: '2026-12', deletedAt: null };
    await db.budgets.put({ ...row, id: crypto.randomUUID(), limit: 1, updatedAt: 10 });
    await db.budgets.put({ ...row, id: crypto.randomUUID(), limit: 2, updatedAt: 20 });
    await syncOnce(makeOpts('user-1'));
    await resetLocal();
    await syncOnce(makeOpts('user-1'));
    const live = (await db.budgets.toArray()).filter((b) => b.deletedAt === null);
    expect(live.map((b) => b.limit)).toEqual([2]);
  });

  it('lebih dari satu kiriman (200) terkirim semua', async () => {
    await ensureSeed();
    const wallet = (await db.wallets.toArray())[0]!;
    const tx = await addTransaction({ kind: 'expense', amount: 1_000, walletId: wallet.id });
    await db.transactions.bulkPut(
      Array.from({ length: 450 }, () => ({ ...tx, id: crypto.randomUUID() })),
    );
    await syncOnce(makeOpts('user-1'));
    await resetLocal();
    await syncOnce(makeOpts('user-1'));
    expect(await db.transactions.count()).toBe(451);
  });

  it('tanggal gajian ikut akun; pilihan pengguna menang atas bawaan perangkat baru', async () => {
    vi.stubGlobal('$state', <T>(v: T) => v); // vitest di sini tanpa compiler Svelte
    const { adoptStartDay, applyStartDay, saveStartDay } = await import('./prefs');
    const { settings } = await import('./settings.svelte');
    settings.setStartDay(25); // dipilih di versi lama: belum ada barisnya
    await adoptStartDay();
    await syncOnce(makeOpts('user-1'));

    await resetLocal();
    settings.setStartDay(1); // perangkat baru
    await adoptStartDay();
    await syncOnce(makeOpts('user-1'));
    await applyStartDay();
    expect(settings.startDay).toBe(25);

    await saveStartDay(1);
    await syncOnce(makeOpts('user-1'));
    await resetLocal();
    settings.setStartDay(25);
    await adoptStartDay(); // kalah dari pilihan yang sudah ada di akun
    await syncOnce(makeOpts('user-1'));
    await applyStartDay();
    expect(settings.startDay).toBe(1);
  });
});
