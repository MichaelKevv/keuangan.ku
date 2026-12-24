import { t as _, dateLocale } from '@tl/core';
import { API_URL, loadSession, loginEnabled } from './auth';
import { initNativeStorage } from './native';
import { savePlan } from './plan';

/**
 * Perbarui salinan status paket di perangkat (dipanggil lazy saat Beranda dibuka). Tanpa sesi =
 * paket gratis. Offline/gagal: salinan lama dibiarkan (berlaku sampai tanggal berakhirnya).
 */
export async function refreshPlan(o: Opts = {}): Promise<void> {
  if (!loginEnabled(o.apiUrl)) return;
  await initNativeStorage(); // Android: token ada di Keystore
  const session = await loadSession();
  if (!session) {
    savePlan(null);
    return;
  }
  const status = await fetchBilling(session.token, o);
  if (status) savePlan(status);
}

/** Status langganan dari server (sumber kebenaran: server menegakkan gerbang sync, UI hanya menampilkan). */
export interface BillingStatus {
  premium: boolean;
  reason: 'subscription' | 'trial' | 'none';
  /** Akhir masa berlaku (epoch ms); null = seumur hidup / tidak ada. */
  until: number | null;
  plan: string | null;
  plans: { id: string; label: string; amount: number }[];
  checkoutAvailable: boolean;
  /** Sync sedang digratiskan server untuk semua akun (tidak ada dari server lama). */
  syncFree?: boolean;
}

interface Opts {
  apiUrl?: string;
  fetchImpl?: typeof fetch;
}

export async function fetchBilling(token: string, o: Opts = {}): Promise<BillingStatus | null> {
  try {
    const res = await (o.fetchImpl ?? fetch)(`${o.apiUrl ?? API_URL}/v1/billing`, {
      headers: { authorization: `Bearer ${token}` },
    });
    return res.ok ? ((await res.json()) as BillingStatus) : null;
  } catch {
    return null; // offline: tampilan status disembunyikan, aplikasi tetap jalan
  }
}

/** Mengembalikan URL halaman pembayaran (Midtrans Snap) untuk paket yang dipilih. */
export async function startCheckout(token: string, plan: string, o: Opts = {}): Promise<string> {
  const res = await (o.fetchImpl ?? fetch)(`${o.apiUrl ?? API_URL}/v1/billing/checkout`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ plan }),
  });
  if (!res.ok) throw new Error(_('Pembayaran belum bisa dimulai. Coba lagi nanti.'));
  const data = (await res.json()) as { redirectUrl?: string };
  if (!data.redirectUrl?.startsWith('https://'))
    throw new Error(_('Respons pembayaran tidak valid.'));
  return data.redirectUrl;
}

/** Teks status singkat untuk UI. */
export function billingLabel(b: BillingStatus, now = Date.now()): string {
  const date = (ms: number) =>
    new Date(ms).toLocaleDateString(dateLocale(), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  if (b.reason === 'subscription')
    return b.until === null ? _('Premium seumur hidup') : _('Premium sampai {0}', date(b.until));
  if (b.reason === 'trial' && b.until !== null) {
    const days = Math.max(1, Math.ceil((b.until - now) / 86_400_000));
    return _('Uji coba premium, sisa {0} hari', days);
  }
  return b.syncFree ? _('Paket gratis') : _('Sinkronisasi butuh Premium');
}
