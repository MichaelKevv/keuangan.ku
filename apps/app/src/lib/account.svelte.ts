import type { Session } from './auth';
import type { BillingStatus } from './billing';

/**
 * Status akun dan sinkronisasi untuk tampilan. Diisi autosync.svelte.ts; dipisah agar halaman bisa
 * membacanya tanpa ikut memuat kode sync.
 */
export type SyncProblem = 'offline' | 'failed' | 'premium' | 'expired';

export const account = $state<{
  session: Session | null;
  busy: boolean;
  problem: SyncProblem | null;
  /** Waktu sync terakhir yang berhasil sejak aplikasi dibuka (epoch ms); 0 = belum. */
  lastAt: number;
  billing: BillingStatus | null;
  /** Halaman pembayaran sudah dibuka dan paket belum aktif. */
  paying: boolean;
  /** Pesan dari alur login di Android (batal, gagal). */
  loginMessage: string;
}>({
  session: null,
  busy: false,
  problem: null,
  lastAt: 0,
  billing: null,
  paying: false,
  loginMessage: '',
});

/** Butuh tindakan pengguna. Offline tidak termasuk: itu wajar dan pulih sendiri. */
export const needsAttention = () => account.problem !== null && account.problem !== 'offline';
