import type { Transaction } from '@tl/shared';
import { isBaseCurrency } from './money';
import { periodDays, periodRange } from './period';
import { WIB_OFFSET_MINUTES } from './time';

type Tx = Pick<Transaction, 'kind' | 'amount' | 'deletedAt' | 'occurredAt'> & {
  currency?: string;
};

export interface CalendarDay {
  /** "YYYY-MM-DD" (WIB), sama dengan `dayKey`. */
  key: string;
  /** Tanggal 1..31 untuk label sel. */
  date: number;
  expense: number;
  income: number;
}

export interface CalendarMonth {
  /** Jumlah sel kosong sebelum hari pertama (minggu mulai Senin). */
  lead: number;
  days: CalendarDay[];
}

const MS_DAY = 86_400_000;
const OFFSET_MS = WIB_OFFSET_MINUTES * 60_000;

/**
 * Kalender satu periode (menghormati tanggal gajian `startDay`) dengan total harian.
 * Hanya Rupiah (mata uang lain tidak dijumlahkan, sesuai aturan multi-mata uang); transfer diabaikan.
 */
export function calendarMonth(txs: readonly Tx[], month: string, startDay = 1): CalendarMonth {
  const { start, end } = periodRange(month, startDay);
  const n = periodDays(month, startDay);
  const days: CalendarDay[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(start + i * MS_DAY + OFFSET_MS);
    days.push({ key: d.toISOString().slice(0, 10), date: d.getUTCDate(), expense: 0, income: 0 });
  }
  for (const t of txs) {
    if (t.deletedAt !== null || t.kind === 'transfer' || !isBaseCurrency(t)) continue;
    if (t.occurredAt < start || t.occurredAt >= end) continue;
    const day = days[Math.floor((t.occurredAt - start) / MS_DAY)];
    if (!day) continue;
    if (t.kind === 'expense') day.expense += t.amount;
    else day.income += t.amount;
  }
  const weekday = new Date(start + OFFSET_MS).getUTCDay(); // 0 = Minggu
  return { lead: (weekday + 6) % 7, days };
}
