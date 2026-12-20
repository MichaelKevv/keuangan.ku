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
