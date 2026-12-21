import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { pullQuerySchema, pushRequestSchema } from '@tl/shared';
import { requireUser } from './auth';
import { byIp, rateLimit } from './ratelimit';
import { billingRoutes, requirePremium, webhookRoutes } from './billing';
import { accountRoutes, authRoutes, type AuthDeps } from './auth/routes';
import type { AppEnv } from './env';
import { InvalidChangeError, pullChanges, pushChanges } from './sync';

/** auth wajib; fetchImpl/now hanya disuntik di tes (memalsukan Google & jam). */
export type AppDeps = AuthDeps;

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB: cukup untuk 200 perubahan, menahan penyalahgunaan

export function createApp(deps: AppDeps) {
  const { auth } = deps;
  const app = new Hono<AppEnv>();

  app.use('*', secureHeaders());
  app.use('*', async (c, next) => {
    const allowed = (c.env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return cors({
      origin: (origin) => (allowed.includes(origin) ? origin : null),
      allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowHeaders: ['authorization', 'content-type'],
      maxAge: 86_400,
    })(c, next);
  });

  app.get('/health', (c) => c.json({ ok: true }));

  // Rute publik dibatasi per IP (anti brute force / penyalahgunaan); /v1 dibatasi per user di bawah.
  app.use('/auth/*', rateLimit(byIp));
  app.use('/webhooks/*', rateLimit(byIp));

  // Login (publik): /auth/google/start, /auth/google/callback, /auth/token
  app.route('/auth', authRoutes(deps));
  // Akun (butuh sesi): GET/DELETE /v1/me, POST /v1/auth/logout
  app.route('/v1', accountRoutes(auth));
  // Langganan: status & checkout (butuh sesi); webhook penyedia pembayaran (publik, bertanda tangan)
  app.route('/v1', billingRoutes({ auth, fetchImpl: deps.fetchImpl, now: deps.now }));
  app.route('/webhooks', webhookRoutes({ now: deps.now }));

  const v1 = new Hono<AppEnv>();
  v1.use('*', requireUser(auth));
  v1.use(
    '*',
    rateLimit((c) => `u:${c.get('userId')}`),
  );
  // Sync = fitur premium (atau masa uji coba): ditegakkan di server, bukan di UI.
  v1.use('/sync/*', requirePremium(deps.now ?? Date.now));

  v1.post(
    '/sync/push',
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json({ error: 'payload_too_large' }, 413),
    }),
    async (c) => {
      let body: unknown;
      try {
        body = await c.req.json();
      } catch {
        return c.json({ error: 'invalid_json' }, 400);
      }
      const parsed = pushRequestSchema.safeParse(body);
      if (!parsed.success) return c.json({ error: 'invalid_request' }, 400);

      try {
        const accepted = await pushChanges(c.env.DB, c.get('userId'), parsed.data.changes);
        return c.json({ accepted });
      } catch (e) {
        if (e instanceof InvalidChangeError) {
          return c.json({ error: 'invalid_change', index: e.index, detail: e.detail }, 422);
        }
        throw e;
      }
    },
  );

  v1.get('/sync/pull', async (c) => {
    const q = pullQuerySchema.safeParse(c.req.query());
    if (!q.success) return c.json({ error: 'invalid_query' }, 400);
    return c.json(await pullChanges(c.env.DB, c.get('userId'), q.data.cursor, q.data.limit));
  });

  app.route('/v1', v1);

  app.notFound((c) => c.json({ error: 'not_found' }, 404));
  app.onError((err, c) => {
    console.error('unhandled', err.message); // jangan log body/token
    return c.json({ error: 'internal_error' }, 500);
  });

  return app;
}
