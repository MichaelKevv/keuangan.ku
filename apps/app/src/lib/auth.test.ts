import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearSession,
  deleteAccount,
  exchangeCode,
  loadSession,
  loginEnabled,
  loginUrl,
  logout,
  type Session,
} from './auth';

const API = 'https://api.test';
const session: Session = {
  token: 't'.repeat(43),
  expiresAt: 2_000,
  user: { id: 'u1', email: 'a@b.id' },
};

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}
let storage: ReturnType<typeof memoryStorage>;
beforeEach(() => {
  storage = memoryStorage();
});

const reply = (status: number, body: unknown = {}) =>
  (async () => Response.json(body, { status })) as unknown as typeof fetch;

describe('sesi klien', () => {
  it('loginUrl meng-encode return_to', async () => {
    expect(loginUrl('https://app.test/auth/callback', API)).toBe(
      `${API}/auth/google/start?return_to=https%3A%2F%2Fapp.test%2Fauth%2Fcallback`,
    );
  });

  it('login dinonaktifkan tanpa URL API (mode lokal murni)', async () => {
    expect(loginEnabled('')).toBe(false);
    expect(loginEnabled(API)).toBe(true);
  });

  it('exchangeCode sukses menyimpan sesi', async () => {
    const got = await exchangeCode('kode', {
      apiUrl: API,
      storage,
      fetchImpl: reply(200, session),
      now: 1,
    });
    expect(got).toEqual(session);
    expect(await loadSession({ storage, now: 1 })).toEqual(session);
  });

  it('exchangeCode gagal tidak menyimpan apa pun dan memberi pesan jelas', async () => {
    await expect(
      exchangeCode('kode', {
        apiUrl: API,
        storage,
        fetchImpl: reply(400, { error: 'invalid_code' }),
      }),
    ).rejects.toThrow(/tidak valid/);
    expect(await loadSession({ storage, now: 1 })).toBeNull();
  });

  it('sesi kedaluwarsa dibuang saat dibaca', async () => {
    storage.setItem('session', JSON.stringify(session));
    expect(await loadSession({ storage, now: 2_001 })).toBeNull();
    expect(await storage.getItem('session')).toBeNull();
  });

  it('data sesi rusak/ngawur diabaikan, tidak melempar error', async () => {
    storage.setItem('session', '{bukan json');
    expect(await loadSession({ storage })).toBeNull();
    storage.setItem('session', JSON.stringify({ token: 1 }));
    expect(await loadSession({ storage })).toBeNull();
  });

  it('logout menghapus sesi lokal walau server tidak terjangkau', async () => {
    storage.setItem('session', JSON.stringify(session));
    const offline = (async () => {
      throw new TypeError('network');
    }) as unknown as typeof fetch;
    await logout({ apiUrl: API, storage, fetchImpl: offline, now: 1 });
    expect(await loadSession({ storage, now: 1 })).toBeNull();
  });

  it('logout memanggil server dengan token Bearer', async () => {
    storage.setItem('session', JSON.stringify(session));
    let seen: { url: string; auth: string | null } | null = null;
    const spy = (async (url: string, init?: RequestInit) => {
      seen = { url, auth: new Headers(init?.headers).get('authorization') };
      return Response.json({ ok: true });
    }) as unknown as typeof fetch;
    await logout({ apiUrl: API, storage, fetchImpl: spy, now: 1 });
    expect(seen).toEqual({ url: `${API}/v1/auth/logout`, auth: `Bearer ${session.token}` });
  });

  it('deleteAccount: sukses membersihkan sesi; gagal mempertahankannya agar bisa dicoba lagi', async () => {
    storage.setItem('session', JSON.stringify(session));
    await expect(
      deleteAccount({ apiUrl: API, storage, fetchImpl: reply(500), now: 1 }),
    ).rejects.toThrow();
    expect(await loadSession({ storage, now: 1 })).toEqual(session);
    await deleteAccount({ apiUrl: API, storage, fetchImpl: reply(200), now: 1 });
    expect(await loadSession({ storage, now: 1 })).toBeNull();
  });

  it('deleteAccount tanpa login ditolak', async () => {
    await expect(deleteAccount({ apiUrl: API, storage, fetchImpl: reply(200) })).rejects.toThrow(
      'Belum login',
    );
  });

  it('clearSession idempoten', async () => {
    await clearSession({ storage });
    await clearSession({ storage });
    expect(await loadSession({ storage })).toBeNull();
  });
});
