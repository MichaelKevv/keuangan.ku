import type { Recurring, Transaction } from '@tl/shared';
import { monthSummary } from './balance';
import { dayKey, dayStart, expenseOnDay } from './feed';
import { isBaseCurrency } from './money';
import { daysLeftInPeriod, periodOf, periodRange } from './period';
import { billsForMonth, occurrenceId } from './recurring';
import { shiftMonth } from './report';
import { monthOf } from './time';

const DAY_MS = 86_400_000;

export interface UpcomingBill<T> {
  item: T;
  /** Kunci kejadian (lihat occurrenceId). */
  key: string;
  dueDate: string;
  /** Hari menuju jatuh tempo; negatif = terlambat. */
  daysUntil: number;
}

/**
 * Pengeluaran terjadwal yang belum keluar sampai akhir periode berjalan, urut tanggal: tagihan yang
 * belum dibayar (termasuk yang terlambat) dan jadwal otomatis yang tanggalnya belum lewat.
 */
export function upcomingBills<T extends Recurring>(
  items: readonly T[],
  txs: readonly Pick<Transaction, 'id' | 'deletedAt'>[],
  nowMs: number,
  startDay = 1,
): UpcomingBill<T>[] {
  const { start, end } = periodRange(periodOf(nowMs, startDay), startDay);
  const first = dayKey(start);
  const last = dayKey(end - 1);
  const today = dayKey(nowMs);
  const expenses = items.filter((i) => i.kind === 'expense');
  // billsForMonth hanya membaca tagihan manual; jadwal otomatis dihitung dengan aturan yang sama.
  const manual = expenses.map((i) => ({ ...i, autoPost: false, source: i }));
  const out: UpcomingBill<T>[] = [];
  // Periode dengan awal bulan selain tanggal 1 melewati dua bulan kalender.
  for (let m = monthOf(start); m <= monthOf(end - 1); m = shiftMonth(m, 1)) {
    for (const b of billsForMonth(manual, txs, m, nowMs)) {
      if (b.paid || b.dueDate < first || b.dueDate > last) continue;
      // Otomatis yang sudah lewat tapi tidak ada transaksinya = sengaja dihapus pengguna.
      if (b.item.source.autoPost && b.dueDate < today) continue;
      out.push({
        item: b.item.source,
        key: b.key,
        dueDate: b.dueDate,
        daysUntil: Math.round((dayStart(b.dueDate) - dayStart(today)) / DAY_MS),
      });
    }
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** Apakah transaksi ini berasal dari sebuah jadwal (id-nya dibuat oleh occurrenceId). */
function isScheduled(tx: Pick<Transaction, 'id'>, items: readonly Pick<Recurring, 'id'>[]) {
  const tail = tx.id.slice(-8);
  if (!/^\d{6}$/.test(tail.slice(2))) return false;
  const month = `${tail.slice(2, 6)}-${tail.slice(6)}`;
  const date = `${tail.slice(0, 4)}-${tail.slice(4, 6)}-${tail.slice(6)}`;
  return items.some(
    (i) =>
      occurrenceId(i.id, month) === tx.id ||
      (/^\d{8}$/.test(tail) && occurrenceId(i.id, date) === tx.id),
  );
}

export interface DailyAllowance {
  /** Jatah untuk hari ini, sebelum belanja hari ini. */
  allowance: number;
  /** Belanja hari ini di luar tagihan terjadwal. */
  spentToday: number;
  /** Sisa jatah hari ini; negatif = lewat. */
  left: number;
  /** Jatah besok bila hari ini tidak belanja lagi; null pada hari terakhir periode. */
  tomorrow: number | null;
  /** Sisa anggaran periode setelah tagihan disisihkan; negatif = anggaran tidak cukup. */
  remaining: number;
  /** Tagihan yang belum keluar dan sudah disisihkan. */
  reserved: number;
  /** Pengeluaran periode ini, termasuk hari ini. */
  spent: number;
  daysLeft: number;
}

/**
 * "Masih boleh belanja hari ini". Sisa anggaran (dikurangi tagihan yang belum keluar) dibagi rata ke
 * sisa hari, lalu belanja hari ini memotong jatah hari ini sepenuhnya. Tagihan yang dibayar hari ini
 * tidak memotong jatah: uangnya sudah disisihkan. Hanya Rupiah.
 *
 * `items` sebaiknya termasuk jadwal yang sudah dihapus, agar pembayarannya tetap dikenali.
 */
export function dailyAllowance(
  limit: number,
  txs: readonly Transaction[],
  items: readonly Recurring[],
  currencyOf: (walletId: string) => string | undefined,
  nowMs: number,
  startDay = 1,
): DailyAllowance {
  const spent = monthSummary(txs, periodOf(nowMs, startDay), startDay).expense;
  const spentToday = expenseOnDay(
    txs.filter((t) => dayKey(t.occurredAt) === dayKey(nowMs) && !isScheduled(t, items)),
    nowMs,
  );
  const reserved = upcomingBills(items, txs, nowMs, startDay)
    .filter((b) => isBaseCurrency({ currency: currencyOf(b.item.walletId) }))
    .reduce((sum, b) => sum + b.item.amount, 0);
  const daysLeft = daysLeftInPeriod(nowMs, startDay);
  const remaining = limit - spent - reserved;
  const allowance = Math.max(0, Math.floor((remaining + spentToday) / daysLeft));
  return {
    allowance,
    spentToday,
    left: allowance - spentToday,
    tomorrow: daysLeft > 1 ? Math.max(0, Math.floor(remaining / (daysLeft - 1))) : null,
    remaining,
    reserved,
    spent,
    daysLeft,
  };
}

/** Jatah setelah belanja `amount` lagi hari ini (pratinjau sebelum disimpan). */
export function afterSpending(d: DailyAllowance, amount: number): DailyAllowance {
  const remaining = d.remaining - amount;
  return {
    ...d,
    spentToday: d.spentToday + amount,
    left: d.left - amount,
    tomorrow: d.daysLeft > 1 ? Math.max(0, Math.floor(remaining / (d.daysLeft - 1))) : null,
    remaining,
    spent: d.spent + amount,
  };
}
