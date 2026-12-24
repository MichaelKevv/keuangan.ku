import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NATIVE_RETURN_TO, createLoginAttempt, nativeLoginUrl, parseNativeCallback } from './auth';
import { autoCaptureEnabled, runAutoCapture } from './native';

describe('login native: PKCE tahap tukar-kode', () => {
  it('verifier & challenge: S256 base64url 43 karakter, acak tiap percobaan', async () => {
    const a = await createLoginAttempt();
    const b = await createLoginAttempt();
    expect(a.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.verifier).not.toBe(b.verifier);
    // RFC 7636 lampiran B: S256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") = E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
    );
    const expected = btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '');
    expect(expected).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
    // verifier tidak pernah ikut ke URL login; hanya challenge
    expect(nativeLoginUrl(a.challenge, 'https://api.test')).not.toContain(a.verifier);
  });

  it('URL login memakai return_to skema kustom dan app_challenge', () => {
    const u = new URL(nativeLoginUrl('c'.repeat(43), 'https://api.test'));
    expect(u.origin + u.pathname).toBe('https://api.test/auth/google/start');
    expect(u.searchParams.get('return_to')).toBe(NATIVE_RETURN_TO);
    expect(u.searchParams.get('app_challenge')).toBe('c'.repeat(43));
  });
});

describe('parseNativeCallback', () => {
  it('mengambil code atau error', () => {
    expect(parseNativeCallback(`${NATIVE_RETURN_TO}?code=abc`)).toEqual({ code: 'abc' });
    expect(parseNativeCallback(`${NATIVE_RETURN_TO}?error=access_denied`)).toEqual({
      error: 'access_denied',
    });
    expect(parseNativeCallback(`${NATIVE_RETURN_TO}`)).toEqual({ error: 'login_failed' });
  });
  it('mengabaikan URL lain (skema/host/path berbeda, bukan URL)', () => {
    expect(parseNativeCallback('https://evil.test/auth?code=abc')).toBeNull();
    expect(parseNativeCallback('id.trilinedlabs.keuangan://lain?code=abc')).toBeNull();
    expect(parseNativeCallback('id.lain.app://auth?code=abc')).toBeNull();
    expect(parseNativeCallback('bukan url')).toBeNull();
  });
});

describe('handleLoginUrl', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });

  it('tanpa verifier tersimpan, kode ditolak tanpa menghubungi server', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const { handleLoginUrl } = await import('./native');
    const r = await handleLoginUrl(`${NATIVE_RETURN_TO}?code=${'k'.repeat(30)}`);
    expect(r.status).toBe('failed');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('verifier kedaluwarsa (>10 menit) ditolak dan dibuang', async () => {
    store.set(
      'login_attempt',
      JSON.stringify({ verifier: 'v'.repeat(43), at: Date.now() - 11 * 60_000 }),
    );
    const { handleLoginUrl } = await import('./native');
    expect((await handleLoginUrl(`${NATIVE_RETURN_TO}?code=${'k'.repeat(30)}`)).status).toBe(
      'failed',
    );
    expect(store.has('login_attempt')).toBe(false);
  });

  it('URL bukan callback diabaikan dan tidak menyentuh verifier', async () => {
    store.set('login_attempt', 'x');
    const { handleLoginUrl } = await import('./native');
    expect((await handleLoginUrl('https://lain.test/')).status).toBe('ignored');
    expect(store.get('login_attempt')).toBe('x');
  });

  it('sukses: mengirim verifier tersimpan ke /auth/token, lalu verifier dibuang', async () => {
    store.set('login_attempt', JSON.stringify({ verifier: 'v'.repeat(43), at: Date.now() }));
    let sent: unknown;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        sent = JSON.parse(String(init.body));
        return Response.json({
          token: 't',
          expiresAt: Date.now() + 1e6,
          user: { id: 'u', email: 'a@b.id' },
        });
      }),
    );
    const { handleLoginUrl } = await import('./native');
    const r = await handleLoginUrl(`${NATIVE_RETURN_TO}?code=${'k'.repeat(30)}`);
    expect(r.status).toBe('ok');
    expect(sent).toEqual({ code: 'k'.repeat(30), verifier: 'v'.repeat(43) });
    expect(store.has('login_attempt')).toBe(false);
  });

  it('access_denied = cancelled', async () => {
    const { handleLoginUrl } = await import('./native');
    expect((await handleLoginUrl(`${NATIVE_RETURN_TO}?error=access_denied`)).status).toBe(
      'cancelled',
    );
  });
});

describe('plugin auto-catat', () => {
  it('proxy plugin Capacitor tidak pernah di-await langsung (then() diteruskan ke native)', async () => {
    // Tiruan perilaku Capacitor: properti apa pun, termasuk `then`, menjadi panggilan native.
    const methods: Record<string, () => Promise<unknown>> = {
      isEnabled: async () => ({ enabled: true }),
      pending: async () => ({ items: [] }),
    };
    const proxy = new Proxy(
      {},
      {
        get: (_t, name) =>
          methods[String(name)] ??
          (() => Promise.reject(new Error(`"${String(name)}()" is not implemented`))),
      },
    );
    vi.doMock('@capacitor/core', () => ({ registerPlugin: () => proxy }));
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    try {
      const outcome = Promise.race([
        autoCaptureEnabled(),
        new Promise((r) => setTimeout(() => r('macet'), 500)),
      ]);
      expect(await outcome).toBe(true);
      expect(await runAutoCapture()).toBeNull();
    } finally {
      vi.doUnmock('@capacitor/core');
      vi.unstubAllGlobals();
    }
  });
});

it('antrean notifikasi baru dihapus setelah dicatat; gagal mencatat = tetap di antrean', async () => {
  const items = [{ packageName: 'id.dana', title: 'DANA', text: 'x', postedAt: 1 }];
  const done = vi.fn(async () => {});
  const processNotifications = vi.fn().mockRejectedValueOnce(new Error('basis data'));
  processNotifications.mockResolvedValue({ recorded: 0, unmatchedSources: ['DANA'] });
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  });
  vi.doMock('./autocatat', () => ({ processNotifications }));
  vi.doMock('@capacitor/core', () => ({
    registerPlugin: () => ({
      isEnabled: async () => ({ enabled: true }),
      pending: async () => ({ items }),
      done,
    }),
  }));
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
  try {
    const m = await import('./native');
    await expect(m.runAutoCapture()).rejects.toThrow('basis data');
    expect(done).not.toHaveBeenCalled();
    const both = [m.runAutoCapture(), m.runAutoCapture()];
    await Promise.all(both);
    expect(processNotifications).toHaveBeenCalledTimes(2);
    expect(done).toHaveBeenCalledWith({ count: 1 });
    expect(m.unmatchedSources()).toEqual(['DANA']);
  } finally {
    vi.doUnmock('./autocatat');
    vi.doUnmock('@capacitor/core');
    vi.unstubAllGlobals();
  }
});

it('halaman pembayaran di Android dibuka di Custom Tab, aplikasi tidak berpindah halaman', async () => {
  const open = vi.fn(async () => {});
  vi.doMock('@capacitor/browser', () => ({ Browser: { open } }));
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
  vi.stubGlobal('window', { location: { href: 'https://localhost/profile' } });
  try {
    const { openExternal } = await import('./native');
    await openExternal('https://pay.example/a');
    expect(open).toHaveBeenCalledWith({ url: 'https://pay.example/a' });
    expect(window.location.href).toBe('https://localhost/profile');
    vi.stubGlobal('Capacitor', undefined);
    await openExternal('https://pay.example/b');
    expect(open).toHaveBeenCalledTimes(1);
    expect(window.location.href).toBe('https://pay.example/b');
  } finally {
    vi.doUnmock('@capacitor/browser');
    vi.unstubAllGlobals();
  }
});
