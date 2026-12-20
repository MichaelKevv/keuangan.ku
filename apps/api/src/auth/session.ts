import type { Context } from 'hono';
import type { AuthProvider } from '../auth';
import type { AppEnv } from '../env';
import { randomToken, sha256Hex } from './crypto';

export const SESSION_TTL_MS = 60 * 24 * 3600 * 1000; // 60 hari, diperpanjang saat dipakai
export const FLOW_TTL_MS = 10 * 60 * 1000;
export const CODE_TTL_MS = 60 * 1000;

export function bearerToken(c: Context): string | null {
  const m = /^Bearer ([A-Za-z0-9_-]{20,128})$/.exec(c.req.header('authorization') ?? '');
  return m?.[1] ?? null;
}

/** Membuat sesi baru; mengembalikan token mentah (hanya hash-nya yang disimpan). */
export async function issueSession(
  db: D1Database,
  userId: string,
  nowMs: number,
): Promise<{ token: string; expiresAt: number }> {
  const token = randomToken();
  const expiresAt = nowMs + SESSION_TTL_MS;
  await db
    .prepare(
      'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    )
    .bind(await sha256Hex(token), userId, nowMs, expiresAt)
    .run();
  return { token, expiresAt };
}

/** AuthProvider produksi: token Bearer -> sesi di D1 (sliding expiry). */
export function createSessionAuth(now: () => number = Date.now): AuthProvider {
  return {
    async resolveUserId(c: Context<AppEnv>) {
      const token = bearerToken(c);
      if (!token) return null;
      const hash = await sha256Hex(token);
      const t = now();
      const row = await c.env.DB.prepare(
        'SELECT user_id, expires_at FROM sessions WHERE token_hash = ? AND expires_at > ?',
      )
        .bind(hash, t)
        .first<{ user_id: string; expires_at: number }>();
      if (!row) return null;
      // Perpanjang hanya bila sisa < separuh TTL, supaya tidak menulis ke D1 di setiap request.
      if (row.expires_at - t < SESSION_TTL_MS / 2) {
        await c.env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?')
          .bind(t + SESSION_TTL_MS, hash)
          .run();
      }
      return row.user_id;
    },
  };
}
