import { dayKey, limitMessage, remaining, withinLimit, type LimitKind } from '@tl/core';

/**
 * Status paket di perangkat. Sumber kebenaran ada di server (GET /v1/billing); di sini hanya salinan
 * terakhir agar batas paket gratis tetap berlaku saat offline. Belum login / belum pernah dicek = gratis.
 * Ini bukan pengaman: batas di klien bisa diakali pengguna sendiri, dan itu dapat diterima (yang
 * ditegakkan server adalah sync).
 */

const PLAN_KEY = 'plan';
const QUICK_KEY = 'quickTextUsage';

interface CachedPlan {
  premium: boolean;
  /** Akhir masa berlaku (epoch ms); null = tanpa batas waktu. */
  until: number | null;
}

function store(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readJson<T>(key: string): T | null {
  try {
    const raw = store()?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Simpan status dari server; null = keluar/akun dihapus (kembali ke paket gratis). */
export function savePlan(status: CachedPlan | null): void {
  const s = store();
  if (!s) return;
  if (status) s.setItem(PLAN_KEY, JSON.stringify({ premium: status.premium, until: status.until }));
  else s.removeItem(PLAN_KEY);
}

export function isPremium(now = Date.now()): boolean {
  const p = readJson<CachedPlan>(PLAN_KEY);
  return !!p && p.premium === true && (p.until === null || p.until > now);
}

/** Ditolak karena batas paket gratis; UI menampilkan pesannya apa adanya. */
export class PlanLimitError extends Error {}

/** Lempar PlanLimitError bila menambah satu lagi melewati batas paket gratis. */
export function assertWithinLimit(kind: LimitKind, count: number, now = Date.now()): void {
  if (!withinLimit(kind, count, isPremium(now))) throw new PlanLimitError(limitMessage(kind));
}

/** Pemakaian catat cepat hari ini (per perangkat, hari WIB). */
function quickUsed(now: number): number {
  const u = readJson<{ day: string; count: number }>(QUICK_KEY);
  return u && u.day === dayKey(now) ? u.count : 0;
}

/** Sisa kuota catat cepat hari ini; null = tanpa batas (premium). */
export function quickTextLeft(now = Date.now()): number | null {
  return remaining('quickText', quickUsed(now), isPremium(now));
}

/** Catat satu pemakaian catat cepat (panggil SETELAH transaksi tersimpan). */
export function countQuickText(now = Date.now()): void {
  store()?.setItem(QUICK_KEY, JSON.stringify({ day: dayKey(now), count: quickUsed(now) + 1 }));
}
