import type { Recurring, Transaction } from '@tl/shared';
import { dayKey, dayStart } from './feed';
import { daysInMonth, shiftMonth } from './report';
import { monthOf } from './time';

type Schedule = Pick<
  Recurring,
  'id' | 'dayOfMonth' | 'startMonth' | 'autoPost' | 'archived' | 'deletedAt' | 'everyMonths'
> &
  Partial<Pick<Recurring, 'freq' | 'everyWeeks' | 'startDate'>>;

const NOON_MS = 12 * 3_600_000;
const DAY_MS = 86_400_000;

const isWeekly = (s: Schedule): s is Schedule & { startDate: string } =>
  s.freq === 'weekly' && typeof s.startDate === 'string';

/** Nomor hari (epoch day) untuk "YYYY-MM-DD"; murni kalender, tanpa zona waktu. */
function dayNum(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!) / DAY_MS;
}
const dateOfNum = (n: number): string => new Date(n * DAY_MS).toISOString().slice(0, 10);

/**
 * Tanggal-tanggal kejadian jadwal mingguan dalam rentang [from, to] (inklusif, "YYYY-MM-DD"):
 * startDate, startDate + 7·N hari, dst.
 */
export function weeklyDates(
  item: { startDate: string; everyWeeks?: 1 | 2 },
  from: string,
  to: string,
): string[] {
  const step = 7 * (item.everyWeeks ?? 1);
  const start = dayNum(item.startDate);
  const lo = Math.max(dayNum(from), start);
  const hi = dayNum(to);
  // Kejadian pertama >= lo yang sefase dengan start.
  let n = start + Math.ceil((lo - start) / step) * step;
  const out: string[] = [];
  for (; n <= hi; n += step) out.push(dateOfNum(n));
  return out;
}

/** Waktu transaksi otomatis untuk kejadian pada tanggal "YYYY-MM-DD": tengah hari WIB. */
export function dateOccurrenceTime(date: string): number {
  return dayStart(date) + NOON_MS;
}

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
export function occurrenceId(recurringId: string, key: string): string {
  const hex = recurringId.replaceAll('-', '');
  // key: "YYYY-MM" (bulanan, 6 digit terakhir) atau "YYYY-MM-DD" (mingguan, 8 digit terakhir).
  if (hex.length !== 32 || !/^\d{4}-\d{2}(-\d{2})?$/.test(key)) {
    throw new RangeError('id/bulan tidak valid');
  }
  const digits = key.replaceAll('-', '');
  const h = hex.slice(0, 32 - digits.length) + digits;
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export interface Occurrence {
  /** "YYYY-MM" (bulanan) atau "YYYY-MM-DD" (mingguan); masukan untuk occurrenceId. */
  key: string;
  /** Waktu transaksi (epoch ms). */
  at: number;
}

/**
 * Kejadian yang harus dibuatkan transaksi otomatis sekarang, untuk jadwal bulanan maupun mingguan.
 * Mengejar maksimal `maxBack` bulan ke belakang; hanya yang waktunya sudah lewat.
 */
export function autoOccurrences(item: Schedule, nowMs: number, maxBack = 12): Occurrence[] {
  if (!isWeekly(item)) {
    return autoMonths(item, nowMs, maxBack).map((m) => ({
      key: m,
      at: occurrenceTime(m, item.dayOfMonth),
    }));
  }
  if (!item.autoPost || item.archived || item.deletedAt !== null) return [];
  const today = dayKey(nowMs);
  const earliest = `${shiftMonth(monthOf(nowMs), -maxBack)}-01`;
  return weeklyDates(item, earliest, today)
    .map((d) => ({ key: d, at: dateOccurrenceTime(d) }))
    .filter((o) => o.at <= nowMs);
}

/**
 * Bulan-bulan yang harus dibuatkan transaksi otomatis sekarang: dari startMonth (maksimal
 * `maxBack` bulan ke belakang, agar perangkat yang lama mati tidak membanjiri) sampai bulan ini,
 * hanya yang jatuh temponya sudah lewat. Hanya untuk jadwal autoPost yang aktif.
 */
export function autoMonths(item: Schedule, nowMs: number, maxBack = 12): string[] {
  if (!item.autoPost || item.archived || item.deletedAt !== null || isWeekly(item)) return [];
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
  /** Kunci kejadian untuk setBillPaid/occurrenceId ("YYYY-MM" atau "YYYY-MM-DD"). */
  key: string;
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
  const first = `${month}-01`;
  const last = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
  const bill = (item: T, key: string, due: string): Bill<T> => {
    const id = occurrenceId(item.id, key);
    const paid = live.has(id);
    return { item, key, dueDate: due, paid, overdue: !paid && due < today, txId: paid ? id : null };
  };
  return items
    .filter((i) => !i.autoPost && !i.archived && i.deletedAt === null)
    .flatMap((item) =>
      isWeekly(item)
        ? weeklyDates(item, first, last).map((d) => bill(item, d, d))
        : isDueMonth(item, month)
          ? [bill(item, month, dueDate(month, item.dayOfMonth))]
          : [],
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
