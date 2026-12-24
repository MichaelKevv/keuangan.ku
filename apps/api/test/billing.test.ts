import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { AuthProvider } from '../src/auth';
import { sha512Hex } from '../src/auth/crypto';
import { PLANS, TRIAL_DAYS, getEntitlement } from '../src/billing';
import { createTestD1 } from './d1-shim';

const DAY = 86_400_000;
const KEY = 'SB-Mid-server-test';
let db: D1Database;
let clock = 1_800_000_000_000;

const testAuth: AuthProvider = {
  async resolveUserId(c) {
    return c.req.header('x-test-user') ?? null;
  },
};
const env = (over: Record<string, unknown> = {}) => ({
  DB: db,
  ALLOWED_ORIGINS: '',
  MIDTRANS_SERVER_KEY: KEY,
  ...over,
});
const addUser = (id: string, createdAt: number) =>
  db
    .prepare('INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)')
    .bind(id, `${id}@example.com`, createdAt)
    .run();

let lastMidtransBody: {
  transaction_details: { order_id: string; gross_amount: number };
  callbacks?: { finish: string };
} | null;
const fakeMidtrans = (async (_url: string, init?: RequestInit) => {
  lastMidtransBody = JSON.parse(String(init?.body));
  return new Response(JSON.stringify({ token: 't', redirect_url: 'https://pay.example/x' }), {
    status: 201,
  });
}) as unknown as typeof fetch;

const makeApp = () => createApp({ auth: testAuth, fetchImpl: fakeMidtrans, now: () => clock });
let app: ReturnType<typeof makeApp>;
const as = (user: string, path: string, init: RequestInit = {}, e = env()) =>
  app.request(path, { ...init, headers: { ...(init.headers as object), 'x-test-user': user } }, e);
const post = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

async function notify(orderId: string, amount: number, over: Record<string, unknown> = {}) {
  const n = {
    order_id: orderId,
    status_code: '200',
    gross_amount: `${amount}.00`,
    transaction_status: 'settlement',
    ...over,
  } as Record<string, string>;
  n.signature_key ??= await sha512Hex(`${n.order_id}${n.status_code}${n.gross_amount}${KEY}`);
  return app.request('/webhooks/midtrans', post(n), env());
}

beforeEach(async () => {
  db = createTestD1();
  clock = 1_800_000_000_000;
  lastMidtransBody = null;
  app = makeApp();
});

describe('gerbang premium (server)', () => {
  it('uji coba 14 hari boleh sync, setelah itu 402 sampai berlangganan', async () => {
    await addUser('u1', clock);
    expect((await as('u1', '/v1/sync/pull?cursor=0')).status).toBe(200);
    expect((await getEntitlement(db, 'u1', clock)).reason).toBe('trial');

    clock += TRIAL_DAYS * DAY + 1;
    const res = await as('u1', '/v1/sync/pull?cursor=0');
    expect(res.status).toBe(402);
    expect(await res.json()).toEqual({ error: 'premium_required' });
    const push = await as('u1', '/v1/sync/push', post({ changes: [] }));
    expect(push.status).toBe(402);
  });

  it('SYNC_FREE membuka sync setelah uji coba habis; status akun tidak ikut jadi premium', async () => {
    await addUser('u1', clock);
    clock += TRIAL_DAYS * DAY + 1;
    const free = { ...env(), SYNC_FREE: 'true' };
    expect((await as('u1', '/v1/sync/pull?cursor=0', {}, free)).status).toBe(200);
    expect(await (await as('u1', '/v1/billing', {}, free)).json()).toMatchObject({
      premium: false,
      syncFree: true,
    });
    expect((await as('u1', '/v1/sync/pull?cursor=0')).status).toBe(402);
  });

  it('pengguna tanpa baris users tidak punya hak akses (fail-closed)', async () => {
    expect((await as('hantu', '/v1/sync/pull?cursor=0')).status).toBe(402);
  });

  it('endpoint status tetap terbuka walau uji coba habis', async () => {
    await addUser('u1', clock - 30 * DAY);
    const res = await as('u1', '/v1/billing');
    expect(res.status).toBe(200);
    const b = (await res.json()) as { premium: boolean; plans: unknown[] };
    expect(b.premium).toBe(false);
    expect(b.plans).toHaveLength(3);
  });
});

describe('checkout & webhook Midtrans', () => {
  beforeEach(() => addUser('u1', clock - 30 * DAY)); // uji coba sudah habis

  async function checkout(plan: string) {
    const res = await as('u1', '/v1/billing/checkout', post({ plan }));
    return { res, orderId: lastMidtransBody?.transaction_details.order_id ?? '' };
  }

  it('setelah membayar diarahkan ke halaman /paid web (bila alamat web diisi)', async () => {
    await checkout('monthly');
    expect(lastMidtransBody?.callbacks).toBeUndefined();
    const e = env({ PUBLIC_WEB_URL: 'https://web.example' });
    await as('u1', '/v1/billing/checkout', post({ plan: 'monthly' }), e);
    expect(lastMidtransBody?.callbacks).toEqual({ finish: 'https://web.example/paid' });
  });

  it('dua webhook bersamaan hanya menambah masa aktif sekali', async () => {
    const { orderId } = await checkout('monthly');
    const send = () => notify(orderId, PLANS.monthly.amount);
    const all = await Promise.all([send(), send(), send()]);
    expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
    expect((await getEntitlement(db, 'u1', clock)).until).toBe(clock + 30 * DAY);
  });

  it('gagal mengaktifkan paket: kiriman ulang Midtrans tetap memprosesnya', async () => {
    const { orderId } = await checkout('monthly');
    await db.prepare('ALTER TABLE subscriptions RENAME TO subs_x').run();
    expect((await notify(orderId, PLANS.monthly.amount)).status).toBe(500);
    await db.prepare('ALTER TABLE subs_x RENAME TO subscriptions').run();
    expect((await notify(orderId, PLANS.monthly.amount)).status).toBe(200);
    expect((await getEntitlement(db, 'u1', clock)).reason).toBe('subscription');
  });

  it('alur penuh: checkout -> webhook settlement -> sync terbuka', async () => {
    const { res, orderId } = await checkout('monthly');
    expect(res.status).toBe(200);
    expect(lastMidtransBody?.transaction_details.gross_amount).toBe(PLANS.monthly.amount);
    expect((await as('u1', '/v1/sync/pull?cursor=0')).status).toBe(402);

    expect((await notify(orderId, PLANS.monthly.amount)).status).toBe(200);
    expect((await as('u1', '/v1/sync/pull?cursor=0')).status).toBe(200);
    const e = await getEntitlement(db, 'u1', clock);
    expect(e).toMatchObject({ premium: true, reason: 'subscription', plan: 'monthly' });
    expect(e.until).toBe(clock + 30 * DAY);

    // sebulan lebih kemudian: habis lagi
    clock += 31 * DAY;
    expect((await as('u1', '/v1/sync/pull?cursor=0')).status).toBe(402);
  });

  it('webhook idempoten: notifikasi ganda tidak menambah masa aktif dua kali', async () => {
    const { orderId } = await checkout('monthly');
    await notify(orderId, PLANS.monthly.amount);
    const again = await notify(orderId, PLANS.monthly.amount);
    expect(await again.json()).toMatchObject({ duplicate: true });
    expect((await getEntitlement(db, 'u1', clock)).until).toBe(clock + 30 * DAY);
  });

  it('perpanjangan menambah dari akhir masa aktif yang masih berlaku', async () => {
    const a = await checkout('monthly');
    await notify(a.orderId, PLANS.monthly.amount);
    const b = await checkout('monthly');
    await notify(b.orderId, PLANS.monthly.amount);
    expect((await getEntitlement(db, 'u1', clock)).until).toBe(clock + 60 * DAY);
  });

  it('seumur hidup tidak berakhir dan tidak diturunkan oleh paket lain', async () => {
    const a = await checkout('lifetime');
    await notify(a.orderId, PLANS.lifetime.amount);
    const b = await checkout('monthly');
    await notify(b.orderId, PLANS.monthly.amount);
    clock += 3650 * DAY;
    expect(await getEntitlement(db, 'u1', clock)).toMatchObject({ premium: true, until: null });
  });

  it('tanda tangan palsu ditolak dan tidak mengaktifkan apa pun', async () => {
    const { orderId } = await checkout('monthly');
    const res = await notify(orderId, PLANS.monthly.amount, { signature_key: 'x'.repeat(128) });
    expect(res.status).toBe(403);
    expect((await getEntitlement(db, 'u1', clock)).premium).toBe(false);
  });

  it('nominal tidak cocok dengan pesanan ditolak', async () => {
    const { orderId } = await checkout('yearly');
    const res = await notify(orderId, 1000);
    expect(res.status).toBe(400);
    expect((await getEntitlement(db, 'u1', clock)).premium).toBe(false);
  });

  it('order yang tidak pernah kita buat ditolak walau tanda tangannya sah', async () => {
    expect((await notify('KU-karangan', 19000)).status).toBe(404);
  });

  it('status pending/expire diabaikan', async () => {
    const { orderId } = await checkout('monthly');
    const res = await notify(orderId, PLANS.monthly.amount, { transaction_status: 'pending' });
    expect(await res.json()).toMatchObject({ ignored: true });
    expect((await getEntitlement(db, 'u1', clock)).premium).toBe(false);
  });

  it('paket tidak dikenal 400; tanpa kunci Midtrans checkout & webhook 503', async () => {
    expect((await checkout('gratis')).res.status).toBe(400);
    const noKey = env({ MIDTRANS_SERVER_KEY: undefined });
    expect((await as('u1', '/v1/billing/checkout', post({ plan: 'monthly' }), noKey)).status).toBe(
      503,
    );
    expect((await app.request('/webhooks/midtrans', post({}), noKey)).status).toBe(503);
  });

  it('hapus akun menghapus langganan & pesanan', async () => {
    const { orderId } = await checkout('monthly');
    await notify(orderId, PLANS.monthly.amount);
    expect((await as('u1', '/v1/me', { method: 'DELETE' })).status).toBe(200);
    const subs = await db.prepare('SELECT COUNT(*) AS n FROM subscriptions').first<{ n: number }>();
    const pays = await db.prepare('SELECT COUNT(*) AS n FROM payments').first<{ n: number }>();
    expect([subs?.n, pays?.n]).toEqual([0, 0]);
  });
});
