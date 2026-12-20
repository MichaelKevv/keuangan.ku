import type { Context, MiddlewareHandler } from 'hono';
import type { AppEnv } from './env';

/**
 * Autentikasi BELUM diimplementasikan. Sengaja fail-closed: tanpa provider yang valid, semua
 * endpoint /v1 menolak dengan 401. Jangan ganti dengan "terima semua" untuk kemudahan dev;
 * di tes, suntikkan provider palsu lewat createApp({ auth }).
 *
 * TODO (fase 2): implementasi nyata, mis. sesi/token bertanda tangan + Google OAuth, memakai
 * library auth yang teruji (jangan menulis kripto sendiri), lalu kembalikan `users.id`.
 */
export interface AuthProvider {
  /** Mengembalikan id user yang sah, atau null bila tidak terautentikasi. */
  resolveUserId(c: Context<AppEnv>): Promise<string | null>;
}

export const notConfiguredAuth: AuthProvider = {
  async resolveUserId() {
    return null;
  },
};

export function requireUser(provider: AuthProvider): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const userId = await provider.resolveUserId(c);
    if (!userId) return c.json({ error: 'unauthorized' }, 401);
    c.set('userId', userId);
    await next();
  };
}
