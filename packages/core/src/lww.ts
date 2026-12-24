/**
 * Resolusi konflik last-write-wins per baris. Harus DETERMINISTIK dan simetris supaya semua
 * replika (klien & server) konvergen walau menerima perubahan dalam urutan berbeda.
 */
export interface Versioned {
  updatedAt: number;
  deletedAt: number | null;
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

/** Pilih versi pemenang. `existing` undefined = belum ada. */
export function pickWinner<T extends Versioned>(existing: T | undefined, incoming: T): T {
  if (existing === undefined) return incoming;
  if (incoming.updatedAt !== existing.updatedAt) {
    return incoming.updatedAt > existing.updatedAt ? incoming : existing;
  }
  // updatedAt sama: penghapusan menang; selebihnya urutan leksikal tetap agar deterministik.
  const incomingDeleted = incoming.deletedAt !== null;
  const existingDeleted = existing.deletedAt !== null;
  if (incomingDeleted !== existingDeleted) return incomingDeleted ? incoming : existing;
  return stableStringify(incoming) > stableStringify(existing) ? incoming : existing;
}

/**
 * Cap waktu untuk menyunting baris: selalu lebih baru dari versi yang disunting, walau jam perangkat
 * ini tertinggal dari perangkat yang terakhir menulisnya. Tanpa ini suntingan kalah last-write-wins
 * lalu hilang diam-diam setelah sync.
 */
export const nextStamp = (previous: number, now = Date.now()): number =>
  Math.max(now, previous + 1);

const TOTAL_BUDGET_BASE = '00000000-0000-7000-8000-ffffffffffff';

/**
 * ID anggaran, DETERMINISTIK per (bulan, kategori; null = total): dua perangkat yang mengatur bulan
 * yang sama menulis baris yang sama. Enam hex pertama diganti "YYYYMM"; ekornya tidak boleh disentuh
 * karena itulah pembeda antar kategori bawaan (lihat seedId di aplikasi).
 */
export function budgetId(month: string, categoryId: string | null): string {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new RangeError('bulan tidak valid');
  return month.replace('-', '') + (categoryId ?? TOTAL_BUDGET_BASE).slice(6);
}
