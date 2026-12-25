import type { Debt, DebtPayment, Transaction } from '@tl/shared';
import { t } from './i18n';
import { groupDebts } from './ledger';
import { BASE_CURRENCY } from './money';

/**
 * Uang pinjaman yang lewat dompet, dalam bentuk baris Riwayat. Berjenis 'transfer' supaya tidak pernah
 * terhitung sebagai pemasukan, pengeluaran, anggaran, atau jatah harian: meminjam bukan penghasilan.
 */
export interface DebtMove extends Transaction {
  debt: {
    title: string;
    /** Perubahan saldo dompet: + uang masuk, - uang keluar. */
    delta: number;
  };
}

/** Pinjam & menerima pelunasan = uang masuk; meminjamkan & membayar utang = uang keluar. */
export function debtMoves(debts: readonly Debt[], payments: readonly DebtPayment[]): DebtMove[] {
  return groupDebts(debts, payments).flatMap((g) =>
    g.events.flatMap((e) => {
      if (!e.walletId) return [];
      const lend = g.direction === 'lend';
      const loan = e.type === 'loan';
      const title = loan
        ? lend
          ? t('Dipinjamkan ke {0}', g.person)
          : t('Pinjam dari {0}', g.person)
        : lend
          ? t('Dibayar {0}', g.person)
          : t('Bayar utang ke {0}', g.person);
      return {
        id: e.id,
        kind: 'transfer' as const,
        amount: e.amount,
        currency: BASE_CURRENCY,
        walletId: e.walletId,
        toWalletId: null,
        categoryId: null,
        note: e.note,
        occurredAt: e.at,
        updatedAt: e.at,
        deletedAt: null,
        debt: { title, delta: lend === loan ? -e.amount : e.amount },
      };
    }),
  );
}
