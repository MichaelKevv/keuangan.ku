import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './env';

/**
 * Pembatas laju memakai binding Rate Limiting Cloudflare (lihat wrangler.toml). Kuncinya: IP untuk
 * rute publik (/auth), id user untuk rute bersesi. Bila binding tidak terpasang (dev/tes),
 * permintaan diteruskan: pembatasan sungguhan terjadi di edge Cloudflare, bukan di kode ini.
 * Bila pemanggilan binding sendiri gagal, juga diteruskan (lebih baik layanan hidup daripada
 * menolak semua pengguna karena gangguan pembatas).
 */
export function rateLimit(
  keyOf: (c: Parameters<MiddlewareHandler<AppEnv>>[0]) => string,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const limiter = c.env.RATE_LIMITER;
    if (limiter) {
      try {
        const { success } = await limiter.limit({ key: keyOf(c) });
        if (!success) return c.json({ error: 'rate_limited' }, 429, { 'retry-after': '60' });
      } catch {
        /* gangguan pembatas: lanjutkan */
      }
    }
    await next();
  };
}

export const byIp = (c: Parameters<MiddlewareHandler<AppEnv>>[0]) =>
  c.req.header('cf-connecting-ip') ?? 'unknown';
