/**
 * Jembatan ke fitur khusus aplikasi Android (Capacitor). Semua modul native di-import dinamis
 * supaya web/PWA tidak memuatnya (anggaran JS awal).
 */
import {
  createLoginAttempt,
  exchangeCode,
  nativeLoginUrl,
  parseNativeCallback,
  setDefaultStorage,
  type KV,
  type Session,
} from './auth';

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
}

/** `window.Capacitor` disuntik oleh bridge native; di web nilainya undefined. */
export const isNative = (): boolean =>
  (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor?.isNativePlatform?.() === true;

interface SecureTokenPlugin {
  get(): Promise<{ value: string | null }>;
  set(opts: { value: string }): Promise<void>;
  remove(): Promise<void>;
}

/** Penyimpanan sesi berbasis Android Keystore (AES-GCM), lihat SecureTokenPlugin.java. */
async function keystoreStorage(): Promise<KV> {
  const { registerPlugin } = await import('@capacitor/core');
  const plugin = registerPlugin<SecureTokenPlugin>('SecureToken');
  return {
    getItem: async () => (await plugin.get()).value,
    setItem: async (_key, value) => plugin.set({ value }),
    removeItem: async () => plugin.remove(),
  };
}

/** Panggil sekali saat aplikasi mulai: di native, token pindah ke Keystore. */
export async function initNativeStorage(): Promise<void> {
  if (!isNative()) return;
  setDefaultStorage(await keystoreStorage());
}

const ATTEMPT_KEY = 'login_attempt';
const ATTEMPT_TTL_MS = 10 * 60_000;

/** Buka login Google di browser sistem (Custom Tabs). Verifier disimpan sampai deep link kembali. */
export async function startNativeLogin(): Promise<void> {
  const attempt = await createLoginAttempt();
  localStorage.setItem(ATTEMPT_KEY, JSON.stringify({ ...attempt, at: Date.now() }));
  const { Browser } = await import('@capacitor/browser');
  await Browser.open({ url: nativeLoginUrl(attempt.challenge) });
}

/** Mengambil verifier yang tersimpan (sekali pakai) bila belum kedaluwarsa. */
function takeVerifier(now = Date.now()): string | null {
  const raw = localStorage.getItem(ATTEMPT_KEY);
  localStorage.removeItem(ATTEMPT_KEY);
  try {
    const a = JSON.parse(raw ?? 'null') as { verifier?: unknown; at?: unknown } | null;
    if (
      typeof a?.verifier === 'string' &&
      typeof a.at === 'number' &&
      now - a.at < ATTEMPT_TTL_MS
    ) {
      return a.verifier;
    }
  } catch {
    /* rusak: anggap tidak ada */
  }
  return null;
}

export type NativeLoginResult =
  | { status: 'ignored' }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string }
  | { status: 'ok'; session: Session };

/** Memproses deep link; mengabaikan URL yang bukan callback login kita. */
export async function handleLoginUrl(url: string): Promise<NativeLoginResult> {
  const parsed = parseNativeCallback(url);
  if (!parsed) return { status: 'ignored' };
  const verifier = takeVerifier();
  if ('error' in parsed) {
    return parsed.error === 'access_denied'
      ? { status: 'cancelled' }
      : { status: 'failed', message: 'Login gagal. Silakan coba lagi.' };
  }
  if (!verifier) {
    return { status: 'failed', message: 'Sesi login kedaluwarsa. Tekan Masuk lagi.' };
  }
  try {
    return { status: 'ok', session: await exchangeCode(parsed.code, { verifier }) };
  } catch (e) {
    return { status: 'failed', message: (e as Error).message };
  } finally {
    try {
      (await import('@capacitor/browser')).Browser.close().catch(() => {});
    } catch {
      /* Custom Tab mungkin sudah tertutup */
    }
  }
}

const handledUrls = new Set<string>();

/** Mendengarkan deep link (saat app berjalan) dan URL peluncur (cold start lewat deep link). */
export async function listenForLogin(
  onResult: (r: Exclude<NativeLoginResult, { status: 'ignored' }>) => void,
): Promise<() => void> {
  const { App } = await import('@capacitor/app');
  const dispatch = async (url: string) => {
    // URL yang sama bisa datang dua kali (appUrlOpen + getLaunchUrl, atau komponen dipasang ulang).
    if (handledUrls.has(url)) return;
    handledUrls.add(url);
    const r = await handleLoginUrl(url);
    if (r.status !== 'ignored') onResult(r);
  };
  const handle = await App.addListener('appUrlOpen', (e) => void dispatch(e.url));
  const launch = await App.getLaunchUrl();
  if (launch?.url) void dispatch(launch.url);
  return () => void handle.remove();
}
