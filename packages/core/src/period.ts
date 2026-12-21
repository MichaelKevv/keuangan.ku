import { monthOf, WIB_OFFSET_MINUTES } from './time';

/**
 * Periode keuangan dengan "awal bulan" yang bisa diatur (mis. tanggal gajian).
 *
 * Label periode = "YYYY-MM" bulan tempat periode BERAKHIR (bulan yang memuat sebagian besar harinya).
 * startDay=1  : periode "2026-12" = 1 Des .. 31 Des.
 * startDay=25 : periode "2026-12" = 25 Nov .. 24 Des (berakhir sebelum 25 Des; 25 Des masuk "2027-01").
 * startDay dibatasi 1..28 supaya tanggalnya ada di semua bulan.
 */

export const MAX_START_DAY = 28;
const MS_DAY = 86_400_000;
const OFFSET_MS = WIB_OFFSET_MINUTES * 60_000;

export function assertStartDay(startDay: number): void {
  if (!Number.isInteger(startDay) || startDay < 1 || startDay > MAX_START_DAY) {
    throw new RangeError(`Awal bulan harus bilangan bulat 1..${MAX_START_DAY}`);
  }
}

function parseMonth(month: string): [number, number] {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) throw new RangeError(`Format bulan tidak valid: ${month}`);
  return [Number(m[1]), Number(m[2])];
}

const shift = (month: string, delta: number): string => {
  const [y, mo] = parseMonth(month);
  const idx = y * 12 + (mo - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
};

/** Rentang [start, end) epoch ms UTC untuk periode berlabel `month`. */
export function periodRange(month: string, startDay = 1): { start: number; end: number } {
  assertStartDay(startDay);
  const [y, mo] = parseMonth(startDay === 1 ? month : shift(month, -1));
  return {
    start: Date.UTC(y, mo - 1, startDay) - OFFSET_MS,
    // bulan berikutnya, tanggal yang sama (Des -> Jan ditangani Date.UTC)
    end: Date.UTC(y, mo, startDay) - OFFSET_MS,
  };
}

/** Label periode yang memuat waktu `ms`. */
export function periodOf(ms: number, startDay = 1): string {
  assertStartDay(startDay);
  const calendarMonth = monthOf(ms);
  if (startDay === 1) return calendarMonth;
  const day = new Date(ms + OFFSET_MS).getUTCDate();
  return day >= startDay ? shift(calendarMonth, 1) : calendarMonth;
}

/** Jumlah hari dalam periode. */
export function periodDays(month: string, startDay = 1): number {
  const { start, end } = periodRange(month, startDay);
  return Math.round((end - start) / MS_DAY);
}

/** Indeks hari (0 = hari pertama periode) untuk `ms`; di luar periode hasilnya di luar 0..periodDays-1. */
export function dayIndexInPeriod(ms: number, month: string, startDay = 1): number {
  return Math.floor((ms - periodRange(month, startDay).start) / MS_DAY);
}

/** Sisa hari di periode yang sedang berjalan, termasuk hari ini (minimal 1). */
export function daysLeftInPeriod(nowMs: number, startDay = 1): number {
  const { end } = periodRange(periodOf(nowMs, startDay), startDay);
  const todayStart = Math.floor((nowMs + OFFSET_MS) / MS_DAY) * MS_DAY - OFFSET_MS;
  return Math.max(1, Math.round((end - todayStart) / MS_DAY));
}
