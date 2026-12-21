import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { uuidv7 } from '@tl/core';
import { requireUser, type AuthProvider } from '../auth';
import type { AppEnv, Env } from '../env';
import { pkceChallenge, randomToken, sha256Hex } from './crypto';
import { buildAuthUrl, exchangeAndVerify, type GoogleConfig } from './google';
import { bearerToken, CODE_TTL_MS, FLOW_TTL_MS, issueSession } from './session';

export interface AuthDeps {
  auth: AuthProvider;
  /** Disuntik di tes untuk memalsukan Google. */
  fetchImpl?: typeof fetch;
  now?: () => number;
}

interface Config {
  google: GoogleConfig;
  allowlist: Set<string>;
}

function readConfig(env: Env): Config | null {
  const {
    GOOGLE_CLIENT_ID: clientId,
    GOOGLE_CLIENT_SECRET: clientSecret,
    PUBLIC_API_URL: api,
  } = env;
  if (!clientId || !clientSecret || !api || !env.AUTH_RETURN_ALLOWLIST) return null;
  const allowlist = new Set(
    env.AUTH_RETURN_ALLOWLIST.split(',')
      .map((s) => canonicalReturnTo(s.trim()))
      .filter((s): s is string => s !== null),
  );
  if (allowlist.size === 0) return null;
  return {
    google: { clientId, clientSecret, publicApiUrl: api.replace(/\/+$/, '') },
    allowlist,
  };
}

/** skema + host + path (tanpa query/fragment); null bila bukan URL atau memuat kredensial. */
function canonicalReturnTo(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.username || u.password) return null;
    return `${u.protocol}//${u.host}${u.pathname}`;
  } catch {
    return null;
  }
}

/** Menambahkan query ke return_to yang sudah tervalidasi. */
function withParams(returnTo: string, params: Record<string, string>): string {
  const u = new URL(returnTo);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}

/** Rute publik /auth/* (dipasang di luar /v1; tidak butuh sesi). */
export function authRoutes(deps: AuthDeps) {
  const now = deps.now ?? Date.now;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const r = new Hono<AppEnv>();

  r.get('/google/start', async (c) => {
    const cfg = readConfig(c.env);
    if (!cfg) return c.json({ error: 'auth_not_configured' }, 503);

    const requested = c.req.query('return_to');
    const canonical = canonicalReturnTo(requested);
    if (!requested || !canonical || !cfg.allowlist.has(canonical)) {
      return c.json({ error: 'invalid_return_to' }, 400);
    }

    // PKCE untuk tahap tukar-kode ke aplikasi: skema kustom (Android) bisa dibajak aplikasi lain
    // yang mendaftarkan skema sama, jadi kode yang dicegat tidak boleh cukup untuk mengambil sesi.
    // Aplikasi menyimpan verifier di perangkat dan mengirim hash-nya (challenge) di sini.
    const appChallenge = c.req.query('app_challenge') ?? null;
    if (appChallenge !== null && !/^[A-Za-z0-9_-]{43}$/.test(appChallenge)) {
      return c.json({ error: 'invalid_app_challenge' }, 400);
    }
    if (appChallenge === null && !/^https?:$/.test(new URL(canonical).protocol)) {
      return c.json({ error: 'app_challenge_required' }, 400);
    }

    const state = randomToken();
    const codeVerifier = randomToken();
    const nonce = randomToken(16);
    const t = now();
    await c.env.DB.batch([
      // Bersih-bersih oportunistik; murah dan menjaga tabel kecil tanpa cron.
      c.env.DB.prepare('DELETE FROM auth_flows WHERE expires_at < ?').bind(t),
      c.env.DB.prepare('DELETE FROM auth_codes WHERE expires_at < ?').bind(t),
      c.env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(t),
      c.env.DB.prepare(
        'INSERT INTO auth_flows (state_hash, code_verifier, nonce, return_to, app_challenge, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(await sha256Hex(state), codeVerifier, nonce, requested, appChallenge, t + FLOW_TTL_MS),
    ]);
    return c.redirect(await buildAuthUrl(cfg.google, { state, nonce, codeVerifier }), 302);
  });

  r.get('/google/callback', async (c) => {
    const cfg = readConfig(c.env);
    if (!cfg) return c.json({ error: 'auth_not_configured' }, 503);

    const state = c.req.query('state');
    if (!state) return c.json({ error: 'invalid_state' }, 400);

    // Sekali pakai: baris dihapus saat dibaca, jadi state yang sama tidak bisa diputar ulang.
    const flow = await c.env.DB.prepare(
      'DELETE FROM auth_flows WHERE state_hash = ? RETURNING code_verifier, nonce, return_to, app_challenge, expires_at',
    )
      .bind(await sha256Hex(state))
      .first<{
        code_verifier: string;
        nonce: string;
        return_to: string;
        app_challenge: string | null;
        expires_at: number;
      }>();
    const t = now();
    // Tanpa flow valid, return_to tidak bisa dipercaya: jangan redirect ke mana pun.
    if (!flow || flow.expires_at <= t) return c.json({ error: 'invalid_state' }, 400);

    const fail = (error: string) => c.redirect(withParams(flow.return_to, { error }), 302);
    const code = c.req.query('code');
    if (c.req.query('error') || !code) return fail('access_denied');

    const verified = await exchangeAndVerify(
      cfg.google,
      { code, codeVerifier: flow.code_verifier, nonce: flow.nonce, nowMs: t },
      fetchImpl,
    );
    if (!verified.ok) {
      console.error('login google gagal:', verified.reason); // alasan saja, tanpa data pengguna
      return fail('login_failed');
    }

    const userId = await findOrCreateUser(c.env.DB, 'google', verified.identity, t);
    const exchangeCode = randomToken();
    await c.env.DB.prepare(
      'INSERT INTO auth_codes (code_hash, user_id, app_challenge, expires_at) VALUES (?, ?, ?, ?)',
    )
      .bind(await sha256Hex(exchangeCode), userId, flow.app_challenge, t + CODE_TTL_MS)
      .run();
    return c.redirect(withParams(flow.return_to, { code: exchangeCode }), 302);
  });

  r.post(
    '/token',
    bodyLimit({ maxSize: 1024, onError: (c) => c.json({ error: 'payload_too_large' }, 413) }),
    async (c) => {
      const body = (await c.req.json().catch(() => null)) as {
        code?: unknown;
        verifier?: unknown;
      } | null;
      if (typeof body?.code !== 'string' || body.code.length < 20 || body.code.length > 128) {
        return c.json({ error: 'invalid_code' }, 400);
      }
      const t = now();
      // Sekali pakai + kedaluwarsa pendek.
      const row = await c.env.DB.prepare(
        'DELETE FROM auth_codes WHERE code_hash = ? AND expires_at > ? RETURNING user_id, app_challenge',
      )
        .bind(await sha256Hex(body.code), t)
        .first<{ user_id: string; app_challenge: string | null }>();
      if (!row) return c.json({ error: 'invalid_code' }, 400);
      // Kode sudah terhapus di atas: tebakan verifier yang salah tidak bisa diulang.
      if (row.app_challenge !== null) {
        const v = body.verifier;
        if (typeof v !== 'string' || v.length < 43 || v.length > 128) {
          return c.json({ error: 'invalid_code' }, 400);
        }
        if ((await pkceChallenge(v)) !== row.app_challenge) {
          return c.json({ error: 'invalid_code' }, 400);
        }
      }

      const session = await issueSession(c.env.DB, row.user_id, t);
      const user = await c.env.DB.prepare('SELECT id, email FROM users WHERE id = ?')
        .bind(row.user_id)
        .first<{ id: string; email: string }>();
      return c.json({ token: session.token, expiresAt: session.expiresAt, user });
    },
  );

  return r;
}

/** Rute /v1/me dan /v1/auth/logout (butuh sesi). */
export function accountRoutes(auth: AuthProvider) {
  const r = new Hono<AppEnv>();
  r.use('*', requireUser(auth));

  r.get('/me', async (c) => {
    const user = await c.env.DB.prepare('SELECT id, email FROM users WHERE id = ?')
      .bind(c.get('userId'))
      .first<{ id: string; email: string }>();
    return user ? c.json(user) : c.json({ error: 'unauthorized' }, 401);
  });

  r.post('/auth/logout', async (c) => {
    const token = bearerToken(c);
    if (token) {
      await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
        .bind(await sha256Hex(token))
        .run();
    }
    return c.json({ ok: true });
  });

  /** Hapus akun + SEMUA data server (syarat Play Store & prinsip produk). Atomik. */
  r.delete('/me', async (c) => {
    const id = c.get('userId');
    const db = c.env.DB;
    await db.batch([
      db.prepare('DELETE FROM records WHERE user_id = ?').bind(id),
      db.prepare('DELETE FROM user_seq WHERE user_id = ?').bind(id),
      db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
      db.prepare('DELETE FROM auth_codes WHERE user_id = ?').bind(id),
      db.prepare('DELETE FROM identities WHERE user_id = ?').bind(id),
      db.prepare('DELETE FROM subscriptions WHERE user_id = ?').bind(id),
      db.prepare('DELETE FROM payments WHERE user_id = ?').bind(id),
      db.prepare('DELETE FROM users WHERE id = ?').bind(id),
    ]);
    return c.json({ ok: true });
  });

  return r;
}

/**
 * Identitas dikenali dari (provider, subject). Bila belum ada tapi email terverifikasi sudah
 * dimiliki akun lain, identitas baru ditautkan ke akun itu (email sudah diverifikasi penyedia).
 */
async function findOrCreateUser(
  db: D1Database,
  provider: string,
  identity: { subject: string; email: string },
  nowMs: number,
): Promise<string> {
  const known = await db
    .prepare('SELECT user_id FROM identities WHERE provider = ? AND subject = ?')
    .bind(provider, identity.subject)
    .first<{ user_id: string }>();
  if (known) {
    // Ikuti perubahan email di penyedia, kecuali bentrok dengan akun lain.
    await db
      .prepare(
        'UPDATE users SET email = ?1 WHERE id = ?2 AND email <> ?1 AND NOT EXISTS (SELECT 1 FROM users WHERE email = ?1 AND id <> ?2)',
      )
      .bind(identity.email, known.user_id)
      .run();
    return known.user_id;
  }

  const byEmail = await db
    .prepare('SELECT id FROM users WHERE email = ?')
    .bind(identity.email)
    .first<{ id: string }>();
  const userId = byEmail?.id ?? uuidv7(nowMs);
  const stmts = [];
  if (!byEmail) {
    stmts.push(
      db
        .prepare('INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)')
        .bind(userId, identity.email, nowMs),
    );
  }
  stmts.push(
    db
      .prepare(
        'INSERT INTO identities (provider, subject, user_id, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (provider, subject) DO NOTHING',
      )
      .bind(provider, identity.subject, userId, nowMs),
  );
  try {
    await db.batch(stmts);
  } catch (e) {
    // Dua login pertama bersamaan dari akun yang sama: pemenang sudah membuat user+identitas.
    const winner = await db
      .prepare('SELECT user_id FROM identities WHERE provider = ? AND subject = ?')
      .bind(provider, identity.subject)
      .first<{ user_id: string }>();
    if (!winner) throw e;
    return winner.user_id;
  }
  return userId;
}
