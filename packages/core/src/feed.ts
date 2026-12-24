import type { Transaction } from '@tl/shared';
import { t } from './i18n';
import { isBaseCurrency } from './money';
import { periodRange } from './period';
import { WIB_OFFSET_MINUTES } from './time';

type Tx = Pick<Transaction, 'kind' | 'amount' | 'deletedAt' | 'occurredAt'> & {
  currency?: string;
};

export type FeedFilter = 'all' | Transaction['kind'];

const MS_DAY = 86_400_000;
const OFFSET_MS = WIB_OFFSET_MINUTES * 60_000;

/** "YYYY-MM-DD" pada zona WIB. */
export function dayKey(ms: number): string {
  return new Date(ms + OFFSET_MS).toISOString().slice(0, 10);
}

/** Awal hari (00:00 WIB) untuk "YYYY-MM-DD", dalam epoch ms UTC. */
export function dayStart(key: string): number {
  const m = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(key);
  if (!m) throw new RangeError(`Format tanggal tidak valid: ${key}`);
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // Tolak tanggal tak ada (mis. 2026-02-31) yang akan "meluap" ke bulan berikutnya.
  if (new Date(ms).toISOString().slice(0, 10) !== key) {
    throw new RangeError(`Tanggal tidak ada: ${key}`);
  }
  return ms - OFFSET_MS;
}

/** Pindahkan `ms` ke hari lain (WIB) dengan jam-menit-detik yang sama. */
export function moveToDay(ms: number, key: string): number {
  return dayStart(key) + (ms - dayStart(dayKey(ms)));
}

export interface DayGroup<T> {
  day: string;
  /** Pemasukan - pengeluaran hari itu; transfer tidak dihitung. */
  net: number;
  items: T[];
}

/** Transaksi aktif pada satu bulan, terbaru dulu, difilter jenis. */
export function monthFeed<T extends Tx>(
  txs: readonly T[],
  month: string,
  filter: FeedFilter,
  startDay = 1,
): T[] {
  const { start, end } = periodRange(month, startDay);
  return txs
    .filter(
      (t) =>
        t.deletedAt === null &&
        t.occurredAt >= start &&
        t.occurredAt < end &&
        (filter === 'all' || t.kind === filter),
    )
    .sort((a, b) => b.occurredAt - a.occurredAt);
}

/** Kelompokkan (yang sudah terurut terbaru-dulu) per hari WIB, dengan subtotal bersih. */
export function groupByDay<T extends Tx>(sorted: readonly T[]): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  for (const t of sorted) {
    const day = dayKey(t.occurredAt);
    let g = groups[groups.length - 1];
    if (!g || g.day !== day) {
      g = { day, net: 0, items: [] };
      groups.push(g);
    }
    g.items.push(t);
    if (!isBaseCurrency(t)) continue; // subtotal harian hanya Rupiah
    if (t.kind === 'income') g.net += t.amount;
    else if (t.kind === 'expense') g.net -= t.amount;
  }
  return groups;
}

/** Total pengeluaran pada hari `nowMs` (WIB). Transfer tidak dihitung. */
export function expenseOnDay(txs: readonly Tx[], nowMs: number): number {
  const start = dayStart(dayKey(nowMs));
  let sum = 0;
  for (const t of txs) {
    if (
      t.deletedAt === null &&
      t.kind === 'expense' &&
      isBaseCurrency(t) &&
      t.occurredAt >= start &&
      t.occurredAt < start + MS_DAY
    ) {
      sum += t.amount;
    }
  }
  return sum;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Label hari ramah: "Hari ini", "Kemarin", atau tanggal ("21 Des"). */
export function dayLabel(key: string, nowMs: number): string {
  if (key === dayKey(nowMs)) return t('Hari ini');
  if (key === dayKey(nowMs - MS_DAY)) return t('Kemarin');
  const label = `${Number(key.slice(8, 10))} ${t(MONTHS[Number(key.slice(5, 7)) - 1]!)}`;
  // Hasil pencarian bisa dari tahun lalu.
  return key.slice(0, 4) === dayKey(nowMs).slice(0, 4) ? label : `${label} ${key.slice(0, 4)}`;
}
