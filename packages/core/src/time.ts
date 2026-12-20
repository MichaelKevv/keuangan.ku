/** Zona waktu default: Asia/Jakarta (WIB, UTC+7, tanpa DST). Semua waktu disimpan UTC. */
export const WIB_OFFSET_MINUTES = 7 * 60;

/** "YYYY-MM" untuk waktu tertentu pada zona offset. */
export function monthOf(ms: number, offsetMinutes: number = WIB_OFFSET_MINUTES): string {
  const d = new Date(ms + offsetMinutes * 60_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Rentang [start, end) epoch ms UTC untuk bulan "YYYY-MM" pada zona offset. */
export function monthRange(
  month: string,
  offsetMinutes: number = WIB_OFFSET_MINUTES,
): { start: number; end: number } {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) throw new RangeError(`Format bulan tidak valid: ${month}`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const shift = offsetMinutes * 60_000;
  return { start: Date.UTC(y, mo - 1, 1) - shift, end: Date.UTC(y, mo, 1) - shift };
}

/** Sisa hari di bulan berjalan, termasuk hari ini (minimal 1). */
export function daysLeftInMonth(nowMs: number, offsetMinutes: number = WIB_OFFSET_MINUTES): number {
  const d = new Date(nowMs + offsetMinutes * 60_000);
  const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return daysInMonth - d.getUTCDate() + 1;
}
