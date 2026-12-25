import type { DebtMove } from '@tl/core';
import { db } from './db';

/**
 * Uang pinjaman yang mengubah saldo dompet, untuk `live()`. Hitungannya dimuat lazy (setelah kedua
 * tabel dibaca, supaya liveQuery tetap mengamatinya) agar tidak menambah JS awal halaman.
 */
export async function loadDebtMoves(): Promise<DebtMove[]> {
  const [debts, payments] = await Promise.all([db.debts.toArray(), db.debtPayments.toArray()]);
  if (!debts.length) return [];
  return (await import('./debtmoves-core')).debtMoves(debts, payments);
}
