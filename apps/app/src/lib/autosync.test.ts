import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** Pemicu sync otomatis dengan server palsu. Modul dimuat ulang tiap tes (statusnya tingkat modul). */
vi.stubGlobal('$state', <T>(v: T) => v); // vitest di sini tanpa compiler Svelte

const kv = new Map<string, string>();
const session = { token: 't', expiresAt: Date.now() + 1e9, user: { id: 'u1', email: 'a@b.c' } };
let status = 200;
let pushed: string[] = [];
let calls = 0;

beforeEach(() => {
  vi.resetModules();
  kv.clear();
  status = 200;
  pushed = [];
  calls = 0;
  const target = new EventTarget();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kv.get(k) ?? null,
    setItem: (k: string, v: string) => void kv.set(k, v),
    removeItem: (k: string) => void kv.delete(k),
  });
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal('addEventListener', target.addEventListener.bind(target));
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (!url.includes('/sync/')) return new Response('{}', { status: 500 });
    calls++;
    if (status === 0) throw new TypeError('Failed to fetch');
    if (status !== 200) return new Response('{}', { status });
    if (url.includes('push')) {
      const { changes } = JSON.parse(String(init!.body)) as {
        changes: { record: { id: string } }[];
      };
      pushed.push(...changes.map((c) => c.record.id));
      return Response.json({ accepted: changes.length });
    }
    return Response.json({ changes: [], cursor: 0, hasMore: false });
  });
});
afterEach(async () => {
  const { db } = await import('./db');
  await Promise.all(db.tables.map((t) => t.clear()));
  db.close();
});

async function open(loggedIn: boolean) {
  if (loggedIn) kv.set('session', JSON.stringify(session));
  const { account } = await import('./account.svelte');
  const sync = await import('./autosync.svelte');
  const repo = await import('./repo');
  await repo.ensureSeed();
  await sync.startSync();
  const add = async () =>
    (await repo.addTransaction({ kind: 'expense', amount: 1_000, walletId: repo.seedId(0, 0) })).id;
  return { account, sync, add };
}

it('mencatat transaksi langsung memicu pengiriman, tanpa membuka Profil', async () => {
  const { account, add } = await open(true);
  await vi.waitFor(() => expect(account.lastAt).toBeGreaterThan(0));
  const id = await add();
  await vi.waitFor(() => expect(pushed).toContain(id), 5_000);
  expect(account.problem).toBeNull();
});

it('tanpa login tidak menghubungi server', async () => {
  const { add, sync } = await open(false);
  await add();
  expect(await sync.syncNow()).toBe(false);
  expect(calls).toBe(0);
});

it('offline: catatan tetap di antrean lalu terkirim saat tersambung', async () => {
  status = 0;
  const { account, add, sync } = await open(true);
  const id = await add();
  expect(await sync.syncNow()).toBe(false);
  expect(account.problem).toBe('offline');
  status = 200;
  expect(await sync.syncNow()).toBe(true);
  expect(pushed).toContain(id);
  expect(account.problem).toBeNull();
});

it('sesi dicabut server: minta masuk lagi, juga setelah aplikasi dibuka ulang', async () => {
  status = 401;
  const first = await open(true);
  await first.sync.syncNow();
  expect(first.account.session).toBeNull();
  expect(first.account.problem).toBe('expired');
  vi.resetModules();
  expect((await open(false)).account.problem).toBe('expired');
});

it('keluar sendiri tidak dianggap sesi berakhir', async () => {
  const first = await open(true);
  await first.sync.syncNow();
  await first.sync.signOut();
  expect(first.account.problem).toBeNull();
  vi.resetModules();
  expect((await open(false)).account.problem).toBeNull();
});

it('kembali dari halaman pembayaran: status paket diperiksa sampai aktif', async () => {
  const { account } = await open(true);
  const free = { premium: false, reason: 'none', until: null, plan: null, plans: [] };
  let billing: object = free;
  const other = globalThis.fetch;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
    url.endsWith('/v1/billing') ? Response.json(billing) : other(url, init),
  );
  const { paymentStarted } = await import('./billing');
  paymentStarted(free as never);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(account.paying).toBe(true);
  await vi.waitFor(() => expect(account.billing?.reason).toBe('none'));
  expect(account.paying).toBe(true);
  billing = { ...free, premium: true, reason: 'subscription', plan: 'monthly', until: 9e15 };
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(() => expect(account.billing?.reason).toBe('subscription'));
  expect(account.paying).toBe(false);
  expect(kv.has('pay_started')).toBe(false);
});
