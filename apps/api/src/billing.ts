import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { requireUser, type AuthProvider } from './auth';
import { randomToken, safeEqual, sha512Hex } from './auth/crypto';
import type { AppEnv } from './env';

/** Harga dan masa berlaku paket (hipotesis awal di CLAUDE.md; ubah di sini saja). */
export const PLANS = {
  monthly: { label: 'Bulanan', amount: 19_000, days: 30 },
  yearly: { label: 'Tahunan', amount: 129_000, days: 365 },
  lifetime: { label: 'Seumur hidup', amount: 249_000, days: null },
} as const;
export type PlanId = keyof typeof PLANS;
const isPlan = (v: unknown): v is PlanId => typeof v === 'string' && v in PLANS;

export const TRIAL_DAYS = 14;
const DAY_MS = 86_400_000;

export interface Entitlement {
  premium: boolean;
  reason: 'subscription' | 'trial' | 'none';
  /** Akhir masa berlaku (epoch ms); null = seumur hidup atau tidak ada. */
  until: number | null;
  plan: PlanId | null;
}

/**
 * Hak akses premium (sync). Aktif bila ada langganan yang belum habis, atau akun masih dalam masa uji
 * coba 14 hari sejak dibuat. Dihitung di server pada setiap permintaan sync: UI hanya menampilkan.
 */
export async function getEntitlement(
  db: D1Database,
  userId: string,
  now: number,
): Promise<Entitlement> {
  const sub = await db
    .prepare('SELECT plan, expires_at FROM subscriptions WHERE user_id = ?')
    .bind(userId)
    .first<{ plan: string; expires_at: number | null }>();
  if (sub && (sub.expires_at === null || sub.expires_at > now)) {
    return {
      premium: true,
      reason: 'subscription',
      until: sub.expires_at,
      plan: isPlan(sub.plan) ? sub.plan : null,
    };
  }
  const user = await db
    .prepare('SELECT created_at FROM users WHERE id = ?')
    .bind(userId)
    .first<{ created_at: number }>();
  if (user) {
    const trialEnd = user.created_at + TRIAL_DAYS * DAY_MS;
    if (trialEnd > now) return { premium: true, reason: 'trial', until: trialEnd, plan: null };
  }
  return { premium: false, reason: 'none', until: null, plan: null };
}

const syncFree = (env: AppEnv['Bindings']) => env.SYNC_FREE === 'true';

/**
 * Middleware: sync hanya untuk premium/uji coba, kecuali sedang digratiskan (SYNC_FREE). 402 agar
 * klien bisa menampilkan paywall.
 */
export function requirePremium(now: () => number) {
  return async (c: import('hono').Context<AppEnv>, next: () => Promise<void>) => {
    if (syncFree(c.env)) return next();
    const e = await getEntitlement(c.env.DB, c.get('userId'), now());
    if (!e.premium) return c.json({ error: 'premium_required' }, 402);
    await next();
  };
}

export interface BillingDeps {
  auth: AuthProvider;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

const SNAP_URL = {
  sandbox: 'https://app.sandbox.midtrans.com/snap/v1/transactions',
  production: 'https://app.midtrans.com/snap/v1/transactions',
};

/** Memperpanjang langganan: dari akhir masa aktif saat ini bila masih berlaku, kalau tidak dari sekarang. */
export async function grantPlan(
  db: D1Database,
  userId: string,
  plan: PlanId,
  source: string,
  now: number,
): Promise<void> {
  const cur = await db
    .prepare('SELECT expires_at FROM subscriptions WHERE user_id = ?')
    .bind(userId)
    .first<{ expires_at: number | null }>();
  const days = PLANS[plan].days;
  let expires: number | null;
  if (days === null || (cur && cur.expires_at === null))
    expires = null; // seumur hidup tidak turun
  else expires = Math.max(now, cur?.expires_at ?? 0) + days * DAY_MS;
  await db
    .prepare(
      `INSERT INTO subscriptions (user_id, plan, expires_at, source, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET plan = excluded.plan, expires_at = excluded.expires_at,
         source = excluded.source, updated_at = excluded.updated_at`,
    )
    .bind(userId, plan, expires, source, now)
    .run();
}

/** GET /v1/billing, POST /v1/billing/checkout (butuh sesi). */
export function billingRoutes({ auth, fetchImpl = fetch, now = Date.now }: BillingDeps) {
  const r = new Hono<AppEnv>();
  r.use('*', requireUser(auth));

  r.get('/billing', async (c) => {
    const e = await getEntitlement(c.env.DB, c.get('userId'), now());
    return c.json({
      ...e,
      plans: Object.entries(PLANS).map(([id, p]) => ({ id, label: p.label, amount: p.amount })),
      checkoutAvailable: Boolean(c.env.MIDTRANS_SERVER_KEY),
      syncFree: syncFree(c.env),
    });
  });

  r.post(
    '/billing/checkout',
    bodyLimit({ maxSize: 1024, onError: (c) => c.json({ error: 'payload_too_large' }, 413) }),
    async (c) => {
      const key = c.env.MIDTRANS_SERVER_KEY;
      if (!key) return c.json({ error: 'billing_not_configured' }, 503);
      const body = (await c.req.json().catch(() => null)) as { plan?: unknown } | null;
      if (!body || !isPlan(body.plan)) return c.json({ error: 'invalid_plan' }, 400);
      const plan = body.plan;
      const amount = PLANS[plan].amount;
      const orderId = `KU-${randomToken(12)}`;
      await c.env.DB.prepare(
        'INSERT INTO payments (order_id, user_id, plan, amount, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
        .bind(orderId, c.get('userId'), plan, amount, 'pending', now())
        .run();
      const url = SNAP_URL[c.env.MIDTRANS_ENV === 'production' ? 'production' : 'sandbox'];
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          authorization: `Basic ${btoa(`${key}:`)}`,
        },
        body: JSON.stringify({
          transaction_details: { order_id: orderId, gross_amount: amount },
          ...(c.env.PUBLIC_WEB_URL && {
            callbacks: { finish: `${c.env.PUBLIC_WEB_URL}/paid` },
          }),
        }),
      });
      if (!res.ok) return c.json({ error: 'payment_provider_error' }, 502);
      const data = (await res.json().catch(() => null)) as {
        token?: string;
        redirect_url?: string;
      } | null;
      if (!data?.redirect_url) return c.json({ error: 'payment_provider_error' }, 502);
      return c.json({ orderId, redirectUrl: data.redirect_url });
    },
  );
  return r;
}

interface MidtransNotification {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  signature_key?: string;
  transaction_status?: string;
  fraud_status?: string;
}

/**
 * Webhook Midtrans (publik, tanpa sesi): keamanan dari tanda tangan SHA-512
 * (order_id + status_code + gross_amount + server key). Hanya pesanan yang kita buat sendiri dan
 * nominalnya cocok yang diaktifkan, dan hanya sekali (idempoten).
 */
export function webhookRoutes({ now = Date.now }: Pick<BillingDeps, 'now'> = {}) {
  const r = new Hono<AppEnv>();
  r.post(
    '/midtrans',
    bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ error: 'payload_too_large' }, 413) }),
    async (c) => {
      const key = c.env.MIDTRANS_SERVER_KEY;
      if (!key) return c.json({ error: 'billing_not_configured' }, 503);
      const n = (await c.req.json().catch(() => null)) as MidtransNotification | null;
      if (!n?.order_id || !n.status_code || !n.gross_amount || !n.signature_key) {
        return c.json({ error: 'invalid_request' }, 400);
      }
      const expected = await sha512Hex(n.order_id + n.status_code + n.gross_amount + key);
      if (!safeEqual(expected, n.signature_key)) return c.json({ error: 'bad_signature' }, 403);

      const settled =
        (n.transaction_status === 'settlement' ||
          (n.transaction_status === 'capture' && n.fraud_status === 'accept')) &&
        n.status_code === '200';
      if (!settled) return c.json({ ok: true, ignored: true }); // pending/expire/deny: tidak ada aksi

      const db = c.env.DB;
      const order = await db
        .prepare('SELECT user_id, plan, amount, status FROM payments WHERE order_id = ?')
        .bind(n.order_id)
        .first<{ user_id: string; plan: string; amount: number; status: string }>();
      if (!order || !isPlan(order.plan)) return c.json({ error: 'unknown_order' }, 404);
      if (Math.round(Number(n.gross_amount)) !== order.amount) {
        return c.json({ error: 'amount_mismatch' }, 400);
      }
      if (order.status === 'paid') return c.json({ ok: true, duplicate: true });

      // Tandai dulu secara kondisional: dua webhook bersamaan tidak boleh menambah masa aktif dua kali.
      const claimed = await db
        .prepare(
          "UPDATE payments SET status = 'paid' WHERE order_id = ? AND status <> 'paid' RETURNING order_id",
        )
        .bind(n.order_id)
        .first();
      if (!claimed) return c.json({ ok: true, duplicate: true });
      try {
        await grantPlan(db, order.user_id, order.plan, 'midtrans', now());
      } catch (e) {
        // Sudah dibayar tetapi paket belum aktif: buka lagi agar kiriman ulang Midtrans memprosesnya.
        await db
          .prepare("UPDATE payments SET status = 'pending' WHERE order_id = ?")
          .bind(n.order_id)
          .run();
        throw e;
      }
      return c.json({ ok: true });
    },
  );
  return r;
}
