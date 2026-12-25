import type { Transaction, Wallet } from '@tl/shared';
import { isBaseCurrency } from './money';
import { periodRange } from './period';

type Tx = Pick<
  Transaction,
  'kind' | 'amount' | 'walletId' | 'toWalletId' | 'deletedAt' | 'occurredAt'
> & { currency?: string };

/**
 * Saldo dompet DIHITUNG dari saldo awal + transaksi + uang pinjaman (`moves`, lihat debtmoves.ts).
 * `moves` wajib diisi agar tidak ada layar yang lupa menghitung utang piutang.
 * Catatan: transfer antar mata uang berbeda belum didukung (kedua dompet harus satu mata uang).
 */
export function walletBalance(
  wallet: Pick<Wallet, 'id' | 'openingBalance'>,
  txs: readonly Tx[],
  moves: readonly { walletId: string; debt: { delta: number } }[],
): number {
  let balance = wallet.openingBalance;
  for (const t of txs) {
    if (t.deletedAt !== null) continue;
    if (t.kind === 'income' && t.walletId === wallet.id) balance += t.amount;
    else if (t.kind === 'expense' && t.walletId === wallet.id) balance -= t.amount;
    else if (t.kind === 'transfer') {
      if (t.walletId === wallet.id) balance -= t.amount;
      if (t.toWalletId === wallet.id) balance += t.amount;
    }
  }
  for (const m of moves) if (m.walletId === wallet.id) balance += m.debt.delta;
  return balance;
}

export interface MonthSummary {
  income: number;
  expense: number;
  net: number;
}

/**
 * Total pemasukan/pengeluaran sebuah bulan. Transfer TIDAK dihitung (agar laporan tidak berlipat).
 * Hanya mata uang dasar (Rupiah): dompet mata uang lain tidak dikonversi atau dijumlahkan.
 */
export function monthSummary(txs: readonly Tx[], month: string, startDay = 1): MonthSummary {
  const { start, end } = periodRange(month, startDay);
  let income = 0;
  let expense = 0;
  for (const t of txs) {
    if (t.deletedAt !== null || t.occurredAt < start || t.occurredAt >= end) continue;
    if (!isBaseCurrency(t)) continue;
    if (t.kind === 'income') income += t.amount;
    else if (t.kind === 'expense') expense += t.amount;
  }
  return { income, expense, net: income - expense };
}
