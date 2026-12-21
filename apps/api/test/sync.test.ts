import { beforeEach, describe, expect, it } from 'vitest';
import { uuidv7 } from '@tl/core';
import type { SyncChange } from '@tl/shared';
import { createApp } from '../src/app';
import { notConfiguredAuth, type AuthProvider } from '../src/auth';
import { InvalidChangeError, pullChanges, pushChanges } from '../src/sync';
import { createTestD1 } from './d1-shim';

const wallet = (over: Record<string, unknown> = {}) => ({
  id: uuidv7(),
  name: 'Tunai',
  kind: 'cash',
  currency: 'IDR',
  openingBalance: 0,
  archived: false,
  sortOrder: 0,
  updatedAt: 1_000,
  deletedAt: null,
  ...over,
});
const change = (record: Record<string, unknown>): SyncChange => ({ entity: 'wallet', record });

let db: D1Database;
beforeEach(() => {
  db = createTestD1();
});

describe('pushChanges / pullChanges', () => {
  it('push lalu pull mengembalikan data yang sama dan memajukan cursor', async () => {
    const w = wallet();
    expect(await pushChanges(db, 'u1', [change(w)])).toBe(1);
    const page = await pullChanges(db, 'u1', 0, 500);
    expect(page.changes).toEqual([{ entity: 'wallet', record: w }]);
    expect(page.cursor).toBeGreaterThan(0);
    expect(page.hasMore).toBe(false);
    // pull lagi dari cursor baru: kosong
    expect((await pullChanges(db, 'u1', page.cursor, 500)).changes).toEqual([]);
  });

  it('idempoten: kirim ulang perubahan yang sama tidak mengubah hasil akhir', async () => {
    const w = wallet();
    await pushChanges(db, 'u1', [change(w)]);
    await pushChanges(db, 'u1', [change(w)]);
    const page = await pullChanges(db, 'u1', 0, 500);
    expect(page.changes).toHaveLength(1);
    expect(page.changes[0]!.record).toEqual(w);
  });

  it('last-write-wins: versi lebih lama tidak menimpa yang lebih baru (urutan apa pun)', async () => {
    const id = uuidv7();
    await pushChanges(db, 'u1', [change(wallet({ id, name: 'Baru', updatedAt: 2_000 }))]);
    await pushChanges(db, 'u1', [change(wallet({ id, name: 'Lama', updatedAt: 1_000 }))]);
    const { changes } = await pullChanges(db, 'u1', 0, 500);
    expect(changes).toHaveLength(1);
    expect((changes[0]!.record as { name: string }).name).toBe('Baru');
  });

  it('versi lebih baru menimpa dan muncul lagi di pull berikutnya (cursor maju)', async () => {
    const id = uuidv7();
    await pushChanges(db, 'u1', [change(wallet({ id, name: 'A', updatedAt: 1_000 }))]);
    const first = await pullChanges(db, 'u1', 0, 500);
    await pushChanges(db, 'u1', [change(wallet({ id, name: 'B', updatedAt: 3_000 }))]);
    const second = await pullChanges(db, 'u1', first.cursor, 500);
    expect(second.changes).toHaveLength(1);
    expect((second.changes[0]!.record as { name: string }).name).toBe('B');
  });

  it('seri updatedAt: penghapusan menang, apa pun urutan datangnya', async () => {
    const id = uuidv7();
    const live = wallet({ id, updatedAt: 5_000, deletedAt: null });
    const dead = wallet({ id, updatedAt: 5_000, deletedAt: 5_000 });
    await pushChanges(db, 'u1', [change(dead)]);
    await pushChanges(db, 'u1', [change(live)]);
    const { changes } = await pullChanges(db, 'u1', 0, 500);
    expect((changes[0]!.record as { deletedAt: number | null }).deletedAt).toBe(5_000);
  });

  it('seri penuh dengan isi berbeda: hasil sama di kedua urutan (konvergen)', async () => {
    const id = uuidv7();
    const a = wallet({ id, name: 'A', updatedAt: 7_000 });
    const b = wallet({ id, name: 'B', updatedAt: 7_000 });
    const d1 = createTestD1();
    const d2 = createTestD1();
    await pushChanges(d1, 'u', [change(a)]);
    await pushChanges(d1, 'u', [change(b)]);
    await pushChanges(d2, 'u', [change(b)]);
    await pushChanges(d2, 'u', [change(a)]);
    const r1 = (await pullChanges(d1, 'u', 0, 10)).changes[0]!.record;
    const r2 = (await pullChanges(d2, 'u', 0, 10)).changes[0]!.record;
    expect(r1).toEqual(r2);
  });

  it('isolasi antar pengguna: data u1 tidak terlihat oleh u2', async () => {
    await pushChanges(db, 'u1', [change(wallet())]);
    expect((await pullChanges(db, 'u2', 0, 500)).changes).toEqual([]);
  });

  it('pengguna berbeda boleh punya id yang sama tanpa saling menimpa', async () => {
    const id = uuidv7();
    await pushChanges(db, 'u1', [change(wallet({ id, name: 'milik u1' }))]);
    await pushChanges(db, 'u2', [change(wallet({ id, name: 'milik u2', updatedAt: 9_999 }))]);
    const r1 = (await pullChanges(db, 'u1', 0, 10)).changes[0]!.record as { name: string };
    expect(r1.name).toBe('milik u1');
  });

  it('paginasi: limit membatasi halaman dan hasMore benar', async () => {
    await pushChanges(
      db,
      'u1',
      Array.from({ length: 5 }, () => change(wallet())),
    );
    const p1 = await pullChanges(db, 'u1', 0, 2);
    expect(p1.changes).toHaveLength(2);
    expect(p1.hasMore).toBe(true);
    const p2 = await pullChanges(db, 'u1', p1.cursor, 2);
    const p3 = await pullChanges(db, 'u1', p2.cursor, 2);
    expect(p2.changes).toHaveLength(2);
    expect(p3.changes).toHaveLength(1);
    expect(p3.hasMore).toBe(false);
  });

  it('atomik: satu perubahan tidak valid menolak seluruh batch (tidak ada yang tertulis)', async () => {
    const good = change(wallet());
    const bad = change(wallet({ currency: 'rupiah' }));
    await expect(pushChanges(db, 'u1', [good, bad])).rejects.toBeInstanceOf(InvalidChangeError);
    expect((await pullChanges(db, 'u1', 0, 500)).changes).toEqual([]);
  });

  it('transfer: skema menolak transfer ke dompet yang sama', async () => {
    const w = uuidv7();
    const bad: SyncChange = {
      entity: 'transaction',
      record: {
        id: uuidv7(),
        kind: 'transfer',
        amount: 1000,
        currency: 'IDR',
        walletId: w,
        toWalletId: w,
        categoryId: null,
        note: '',
        occurredAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    };
    await expect(pushChanges(db, 'u1', [bad])).rejects.toBeInstanceOf(InvalidChangeError);
  });
});

describe('HTTP', () => {
  const testAuth: AuthProvider = {
    async resolveUserId(c) {
      return c.req.header('x-test-user') ?? null;
    },
  };
  const env = () => ({ DB: db, ALLOWED_ORIGINS: 'https://app.example' });
  // Sync butuh premium/uji coba: akun uji dibuat baru (masih dalam 14 hari uji coba).
  beforeEach(async () => {
    for (const id of ['u1', 'u2']) {
      await db
        .prepare('INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)')
        .bind(id, id + '@example.com', Date.now())
        .run();
    }
  });
  const post = (app: ReturnType<typeof createApp>, body: unknown, user?: string) =>
    app.request(
      '/v1/sync/push',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(user ? { 'x-test-user': user } : {}) },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      },
      env(),
    );

  it('/health terbuka', async () => {
    const res = await createApp({ auth: notConfiguredAuth }).request('/health', {}, env());
    expect(res.status).toBe(200);
  });

  it('fail-closed: tanpa provider auth, semua /v1 menjawab 401', async () => {
    const app = createApp({ auth: notConfiguredAuth });
    expect((await post(app, { changes: [] }, 'siapa-saja')).status).toBe(401);
    expect((await app.request('/v1/sync/pull', {}, env())).status).toBe(401);
  });

  it('tanpa kredensial, provider uji pun menolak (401)', async () => {
    expect((await post(createApp({ auth: testAuth }), { changes: [] })).status).toBe(401);
  });

  it('push lalu pull lewat HTTP, terisolasi per pengguna', async () => {
    const app = createApp({ auth: testAuth });
    const w = wallet();
    const res = await post(app, { changes: [change(w)] }, 'u1');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ accepted: 1 });

    const mine = await app.request(
      '/v1/sync/pull?cursor=0',
      { headers: { 'x-test-user': 'u1' } },
      env(),
    );
    expect(((await mine.json()) as { changes: unknown[] }).changes).toHaveLength(1);
    const theirs = await app.request(
      '/v1/sync/pull?cursor=0',
      { headers: { 'x-test-user': 'u2' } },
      env(),
    );
    expect(((await theirs.json()) as { changes: unknown[] }).changes).toHaveLength(0);
  });

  it('JSON rusak -> 400, struktur salah -> 400, isi entitas salah -> 422 tanpa membocorkan data', async () => {
    const app = createApp({ auth: testAuth });
    expect((await post(app, '{bukan json', 'u1')).status).toBe(400);
    expect((await post(app, { changes: 'x' }, 'u1')).status).toBe(400);
    expect(
      (await post(app, { changes: [{ entity: 'bukan-entitas', record: {} }] }, 'u1')).status,
    ).toBe(400);

    const res = await post(
      app,
      { changes: [change(wallet({ name: 'RAHASIA-123', currency: 'x' }))] },
      'u1',
    );
    expect(res.status).toBe(422);
    expect(await res.text()).not.toContain('RAHASIA-123');
  });

  it('batas jumlah perubahan per push ditegakkan', async () => {
    const app = createApp({ auth: testAuth });
    const many = Array.from({ length: 201 }, () => change(wallet()));
    expect((await post(app, { changes: many }, 'u1')).status).toBe(400);
  });

  it('query pull tidak valid -> 400', async () => {
    const app = createApp({ auth: testAuth });
    const res = await app.request(
      '/v1/sync/pull?cursor=-1',
      { headers: { 'x-test-user': 'u1' } },
      env(),
    );
    expect(res.status).toBe(400);
  });

  it('CORS: hanya origin yang diizinkan', async () => {
    const app = createApp({ auth: testAuth });
    const ok = await app.request('/health', { headers: { origin: 'https://app.example' } }, env());
    const bad = await app.request(
      '/health',
      { headers: { origin: 'https://jahat.example' } },
      env(),
    );
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://app.example');
    expect(bad.headers.get('access-control-allow-origin')).toBeNull();
  });
});
