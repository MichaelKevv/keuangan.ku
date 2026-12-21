import type { Recurring, Transaction } from '@tl/shared';
import { dayKey, dayStart } from './feed';
import { daysInMonth, shiftMonth } from './report';
import { monthOf } from './time';

type Schedule = Pick<
  Recurring,
  'id' | 'dayOfMonth' | 'startMonth' | 'autoPost' | 'archived' | 'deletedAt' | 'everyMonths'
>;

const NOON_MS = 12 * 3_600_000;

/** Hari jatuh tempo efektif: bulan pendek memakai hari terakhirnya (31 -> 28/29/30). */
export function dueDay(month: string, dayOfMonth: number): number {
  return Math.min(dayOfMonth, daysInMonth(month));
}

/** Selisih bulan (b - a) untuk dua string "YYYY-MM". */
function monthsBetween(a: string, b: string): number {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return (by! - ay!) * 12 + (bm! - am!);
}

/** Apakah jadwal jatuh tempo pada bulan ini (mulai dari startMonth, tiap everyMonths bulan). */
export function isDueMonth(
  item: Pick<Schedule, 'startMonth' | 'everyMonths'>,
  month: string,
): boolean {
  const d = monthsBetween(item.startMonth, month);
  return d >= 0 && d % item.everyMonths === 0;
}

/** "YYYY-MM-DD" jatuh tempo sebuah bulan. */
export function dueDate(month: string, dayOfMonth: number): string {
  return `${month}-${String(dueDay(month, dayOfMonth)).padStart(2, '0')}`;
}

/** Waktu transaksi otomatis: tengah hari WIB pada hari jatuh tempo. */
export function occurrenceTime(month: string, dayOfMonth: number): number {
  return dayStart(dueDate(month, dayOfMonth)) + NOON_MS;
}

/**
 * ID transaksi hasil jadwal untuk satu bulan, DETERMINISTIK: dua perangkat yang membuatnya sendiri-
 * sendiri menghasilkan id yang sama, sehingga setelah sync tetap satu transaksi (bukan dua).
 * 6 karakter hex terakhir diganti digit "YYYYMM"; versi/varian UUID tidak disentuh.
 */
export function occurrenceId(recurringId: string, month: string): string {
  const hex = recurringId.replaceAll('-', '');
  if (hex.length !== 32 || !/^\d{4}-\d{2}$/.test(month)) {
    throw new RangeError('id/bulan tidak valid');
  }
  const h = hex.slice(0, 26) + month.replace('-', '');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Bulan-bulan yang harus dibuatkan transaksi otomatis sekarang: dari startMonth (maksimal
 * `maxBack` bulan ke belakang, agar perangkat yang lama mati tidak membanjiri) sampai bulan ini,
 * hanya yang jatuh temponya sudah lewat. Hanya untuk jadwal autoPost yang aktif.
 */
export function autoMonths(item: Schedule, nowMs: number, maxBack = 12): string[] {
  if (!item.autoPost || item.archived || item.deletedAt !== null) return [];
  const current = monthOf(nowMs);
  const earliest = shiftMonth(current, -maxBack);
  let m = item.startMonth > earliest ? item.startMonth : earliest;
  const months: string[] = [];
  while (m <= current) {
    if (isDueMonth(item, m) && occurrenceTime(m, item.dayOfMonth) <= nowMs) months.push(m);
    m = shiftMonth(m, 1);
  }
  return months;
}

export interface Bill<T extends Schedule> {
  item: T;
  dueDate: string;
  paid: boolean;
  /** Belum dibayar dan hari jatuh tempo sudah terlewat. */
  overdue: boolean;
  /** Transaksi pembayaran bila sudah dibayar. */
  txId: string | null;
}

/** Tagihan (jadwal tanpa autoPost) untuk satu bulan beserta status bayarnya, urut tanggal. */
export function billsForMonth<T extends Schedule>(
  items: readonly T[],
  txs: readonly Pick<Transaction, 'id' | 'deletedAt'>[],
  month: string,
  nowMs: number,
): Bill<T>[] {
  const live = new Set(txs.filter((t) => t.deletedAt === null).map((t) => t.id));
  const today = dayKey(nowMs);
  return items
    .filter((i) => !i.autoPost && !i.archived && i.deletedAt === null && isDueMonth(i, month))
    .map((item) => {
      const id = occurrenceId(item.id, month);
      const due = dueDate(month, item.dayOfMonth);
      const paid = live.has(id);
      return { item, dueDate: due, paid, overdue: !paid && due < today, txId: paid ? id : null };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
