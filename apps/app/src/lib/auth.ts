import { t as _ } from '@tl/core';
/**
 * Sesi login di sisi klien. Login itu OPSIONAL: aplikasi penuh fungsi tanpa login; login hanya
 * untuk sinkronisasi. Tanpa VITE_API_URL, tombol login disembunyikan (mode lokal murni).
 *
 * Penyimpanan token: web = localStorage (risiko XSS diterima untuk SPA ber-token Bearer; mitigasi:
 * CSP ketat, tanpa HTML dinamis tak tepercaya). Android = Keystore lewat plugin SecureToken
 * (lihat native.ts), jadi token tidak tersimpan sebagai teks biasa di penyimpanan WebView.
 */
export interface SessionUser {
  id: string;
  email: string;
}
export interface Session {
  token: string;
  expiresAt: number;
  user: SessionUser;
}

type Maybe<T> = T | Promise<T>;
/** Antarmuka mirip Storage tetapi boleh async (Keystore native). */
export interface KV {
  getItem(key: string): Maybe<string | null>;
  setItem(key: string, value: string): Maybe<void>;
  removeItem(key: string): Maybe<void>;
}
interface Opts {
  apiUrl?: string;
  fetchImpl?: typeof fetch;
  storage?: KV;
  now?: number;
}

const KEY = 'session';

export const API_URL: string = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(
  /\/+$/,
  '',
);
export const loginEnabled = (apiUrl: string = API_URL) => apiUrl !== '';

/** Penyimpanan default; native mengganti ini lewat setDefaultStorage (native.ts). */
let defaultStorage: KV | null = null;
export const setDefaultStorage = (kv: KV | null) => {
  defaultStorage = kv;
};
const store = (o?: Opts): KV => o?.storage ?? defaultStorage ?? globalThis.localStorage;

export async function loadSession(o?: Opts): Promise<Session | null> {
  try {
    const raw = await store(o).getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (typeof s.token !== 'string' || typeof s.expiresAt !== 'number' || !s.user?.email)
      return null;
    if (s.expiresAt <= (o?.now ?? Date.now())) {
      await store(o).removeItem(KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export async function clearSession(o?: Opts): Promise<void> {
  await store(o).removeItem(KEY);
}

// --- Login Android native -------------------------------------------------------------------
// Google memblokir OAuth di WebView tertanam, jadi login lewat browser sistem (Custom Tabs) dan
// kembali lewat deep link. Skema kustom bisa dibajak aplikasi lain, maka tahap tukar-kode memakai
// PKCE: verifier tinggal di perangkat, server hanya menerima hash-nya (app_challenge).

export const NATIVE_RETURN_TO = 'id.trilinedlabs.keuangan://auth';

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

export interface LoginAttempt {
  verifier: string;
  challenge: string;
}

/** Verifier acak 256 bit + challenge S256-nya (base64url tanpa padding, 43 karakter). */
export async function createLoginAttempt(): Promise<LoginAttempt> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: b64url(new Uint8Array(digest)) };
}

export function nativeLoginUrl(challenge: string, apiUrl: string = API_URL): string {
  return `${loginUrl(NATIVE_RETURN_TO, apiUrl)}&app_challenge=${encodeURIComponent(challenge)}`;
}

/** Hasil deep link login: kode, galat, atau null bila URL bukan callback login kita. */
export function parseNativeCallback(url: string): { code: string } | { error: string } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const base = `${u.protocol}//${u.host}${u.pathname}`.replace(/\/$/, '');
  if (base !== NATIVE_RETURN_TO) return null;
  const code = u.searchParams.get('code');
  if (code) return { code };
  return { error: u.searchParams.get('error') ?? 'login_failed' };
}

/** URL untuk memulai login; server akan mengembalikan ke `returnTo` (harus ada di allowlist server). */
export function loginUrl(returnTo: string, apiUrl: string = API_URL): string {
  return `${apiUrl}/auth/google/start?return_to=${encodeURIComponent(returnTo)}`;
}

/** Menukar kode sekali-pakai dari redirect login menjadi sesi, lalu menyimpannya. */
export async function exchangeCode(
  code: string,
  o: Opts & { verifier?: string } = {},
): Promise<Session> {
  const f = o.fetchImpl ?? fetch;
  const res = await f(`${o.apiUrl ?? API_URL}/auth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(o.verifier ? { code, verifier: o.verifier } : { code }),
  });
  if (!res.ok)
    throw new Error(_('Kode login tidak valid atau sudah kedaluwarsa. Coba masuk lagi.'));
  const session = (await res.json()) as Session;
  await store(o).setItem(KEY, JSON.stringify(session));
  return session;
}

/** Keluar: sesi lokal SELALU dihapus, walau server tidak terjangkau (pencabutan di server best-effort). */
export async function logout(o: Opts = {}): Promise<void> {
  const session = await loadSession(o);
  await clearSession(o);
  if (!session) return;
  try {
    await (o.fetchImpl ?? fetch)(`${o.apiUrl ?? API_URL}/v1/auth/logout`, {
      method: 'POST',
      headers: { authorization: `Bearer ${session.token}` },
    });
  } catch {
    /* offline: sesi lokal sudah hilang; sesi server akan kedaluwarsa sendiri */
  }
}

/** Hapus akun + semua data di server. Data di perangkat ini TIDAK dihapus. */
export async function deleteAccount(o: Opts = {}): Promise<void> {
  const session = await loadSession(o);
  if (!session) throw new Error(_('Belum login'));
  const res = await (o.fetchImpl ?? fetch)(`${o.apiUrl ?? API_URL}/v1/me`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${session.token}` },
  });
  if (!res.ok) throw new Error(_('Gagal menghapus akun. Periksa koneksi lalu coba lagi.'));
  await clearSession(o);
}
