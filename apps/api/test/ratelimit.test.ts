import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { AuthProvider } from '../src/auth';
import { createTestD1 } from './d1-shim';

const auth: AuthProvider = { resolveUserId: async (c) => c.req.header('x-test-user') ?? null };

function limiter(allowed: number) {
  const keys: string[] = [];
  return {
    keys,
    limit: async ({ key }: { key: string }) => {
      keys.push(key);
      return { success: keys.length <= allowed };
    },
  };
}

describe('pembatas laju', () => {
  it('rute publik per IP: lewat batas -> 429 dengan retry-after', async () => {
    const app = createApp({ auth });
    const l = limiter(1);
    const env = { DB: createTestD1(), ALLOWED_ORIGINS: '', RATE_LIMITER: l };
    const h = { headers: { 'cf-connecting-ip': '1.2.3.4' } };
    expect((await app.request('/auth/token', { method: 'POST', ...h }, env)).status).not.toBe(429);
    const res = await app.request('/auth/token', { method: 'POST', ...h }, env);
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('60');
    expect(l.keys).toEqual(['1.2.3.4', '1.2.3.4']);
  });

  it('rute /v1 per user (bukan IP), dan penolakan terjadi sebelum menyentuh data', async () => {
    const app = createApp({ auth });
    const l = limiter(0);
    const env = { DB: createTestD1(), ALLOWED_ORIGINS: '', RATE_LIMITER: l };
    const res = await app.request('/v1/sync/pull', { headers: { 'x-test-user': 'u1' } }, env);
    expect(res.status).toBe(429);
    expect(l.keys).toEqual(['u:u1']);
  });

  it('tanpa binding atau binding error: permintaan diteruskan', async () => {
    const app = createApp({ auth });
    const db = createTestD1();
    expect((await app.request('/health', {}, { DB: db, ALLOWED_ORIGINS: '' })).status).toBe(200);
    const broken = {
      limit: async () => {
        throw new Error('down');
      },
    };
    const res = await app.request(
      '/auth/token',
      { method: 'POST' },
      { DB: db, ALLOWED_ORIGINS: '', RATE_LIMITER: broken },
    );
    expect(res.status).not.toBe(429);
  });
});
