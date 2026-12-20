/**
 * Sesi login di sisi klien. Login itu OPSIONAL: aplikasi penuh fungsi tanpa login; login hanya
 * untuk sinkronisasi. Tanpa VITE_API_URL, tombol login disembunyikan (mode lokal murni).
 *
 * Penyimpanan token: localStorage (web & WebView Capacitor). Risiko XSS diterima untuk SPA ber-token
 * Bearer; mitigasi: CSP ketat, tanpa HTML dinamis tak tepercaya. Android: pindah ke penyimpanan
 * aman (Keystore) saat plugin native ditambahkan.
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

type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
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

const store = (o?: Opts): KV => o?.storage ?? globalThis.localStorage;

export function loadSession(o?: Opts): Session | null {
  try {
    const raw = store(o).getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (typeof s.token !== 'string' || typeof s.expiresAt !== 'number' || !s.user?.email)
      return null;
    if (s.expiresAt <= (o?.now ?? Date.now())) {
      store(o).removeItem(KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function clearSession(o?: Opts): void {
  store(o).removeItem(KEY);
}

/** URL untuk memulai login; server akan mengembalikan ke `returnTo` (harus ada di allowlist server). */
export function loginUrl(returnTo: string, apiUrl: string = API_URL): string {
  return `${apiUrl}/auth/google/start?return_to=${encodeURIComponent(returnTo)}`;
}

/** Menukar kode sekali-pakai dari redirect login menjadi sesi, lalu menyimpannya. */
export async function exchangeCode(code: string, o: Opts = {}): Promise<Session> {
  const f = o.fetchImpl ?? fetch;
  const res = await f(`${o.apiUrl ?? API_URL}/auth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  if (!res.ok) throw new Error('Kode login tidak valid atau sudah kedaluwarsa. Coba masuk lagi.');
  const session = (await res.json()) as Session;
  store(o).setItem(KEY, JSON.stringify(session));
  return session;
}

/** Keluar: sesi lokal SELALU dihapus, walau server tidak terjangkau (pencabutan di server best-effort). */
export async function logout(o: Opts = {}): Promise<void> {
  const session = loadSession(o);
  clearSession(o);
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
  const session = loadSession(o);
  if (!session) throw new Error('Belum login');
  const res = await (o.fetchImpl ?? fetch)(`${o.apiUrl ?? API_URL}/v1/me`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${session.token}` },
  });
  if (!res.ok) throw new Error('Gagal menghapus akun. Periksa koneksi lalu coba lagi.');
  clearSession(o);
}
