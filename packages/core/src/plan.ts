import { t } from './i18n';
/**
 * Batas paket gratis (keputusan pemilik 22 Des 2026). Premium membuka semua batas. Data yang sudah ada
 * tidak pernah dikunci: batas hanya menolak MENAMBAH item baru di atas jumlah ini.
 */
export const FREE_LIMITS = {
  /** Dompet aktif (tidak diarsipkan). */
  wallets: 3,
  /** Anggaran per kategori dalam satu bulan (anggaran total bulanan tidak dihitung). */
  budgets: 3,
  /** Jadwal tagihan & berulang yang aktif. */
  bills: 3,
  /** Tujuan tabungan. */
  goals: 2,
  /** Catat cepat lewat teks, per hari (WIB). */
  quickText: 10,
} as const;

export type LimitKind = keyof typeof FREE_LIMITS;

const NOUN: Record<LimitKind, string> = {
  wallets: 'dompet aktif',
  budgets: 'anggaran kategori per bulan',
  bills: 'jadwal tagihan & berulang aktif',
  goals: 'tujuan tabungan',
  quickText: 'catat cepat lewat teks per hari',
};

/** Masih boleh menambah satu lagi? `count` = jumlah yang sudah ada. */
export function withinLimit(kind: LimitKind, count: number, premium: boolean): boolean {
  return premium || count < FREE_LIMITS[kind];
}

/** Pesan penolakan yang menjelaskan batas dan jalan keluarnya. */
export function limitMessage(kind: LimitKind): string {
  return t(
    'Paket gratis maksimal {0} {1}. Buka Premium di Profil untuk tanpa batas.',
    FREE_LIMITS[kind],
    t(NOUN[kind]),
  );
}

/** Sisa kuota (null = tanpa batas karena premium). */
export function remaining(kind: LimitKind, used: number, premium: boolean): number | null {
  return premium ? null : Math.max(0, FREE_LIMITS[kind] - used);
}
