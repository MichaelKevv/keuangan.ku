import { t as _ } from '@tl/core';
import { splitByShares } from '@tl/core';
import { addDebt } from './debts';
import { addTransaction } from './repo';
import { db } from './db';

export interface SplitInput {
  total: number;
  walletId: string;
  categoryId: string | null;
  note: string;
  /** Bobot saya (indeks 0) lalu tiap teman. */
  people: { name: string; share: number }[];
  /** 'mine' = catat hanya bagian saya sebagai pengeluaran; 'all' = seluruh tagihan yang saya bayar. */
  record: 'mine' | 'all';
  occurredAt?: number;
}

export interface SplitSaved {
  mine: number;
  debts: { person: string; amount: number }[];
}

/**
 * Saya membayar penuh tagihan, teman-teman berutang bagiannya (dicatat sebagai piutang). Semua
 * ditulis dalam satu transaksi Dexie: gagal di tengah tidak meninggalkan setengah data.
 */
export async function saveSplit(input: SplitInput): Promise<SplitSaved> {
  if (input.people.length < 2) throw new Error('Tambahkan minimal satu teman');
  const names = input.people.slice(1).map((p) => p.name.trim());
  if (names.some((n) => n === '')) throw new Error(_('Nama teman tidak boleh kosong'));
  const parts = splitByShares(
    input.total,
    input.people.map((p) => p.share),
  );
  const mine = parts[0]!;
  const noteBase = input.note.trim() || _('Bagi tagihan');

  return db.transaction(
    'rw',
    [db.wallets, db.categories, db.transactions, db.debts, db.debtPayments],
    async () => {
      const amount = input.record === 'all' ? input.total : mine;
      if (amount > 0) {
        await addTransaction({
          kind: 'expense',
          amount,
          walletId: input.walletId,
          categoryId: input.categoryId,
          note: input.record === 'all' ? noteBase : `${noteBase} (bagian saya)`,
          occurredAt: input.occurredAt,
        });
      }
      const debts: SplitSaved['debts'] = [];
      for (let i = 1; i < parts.length; i++) {
        const owed = parts[i]!;
        if (owed <= 0) continue;
        await addDebt({
          person: names[i - 1]!,
          direction: 'lend',
          amount: owed,
          note: noteBase,
          // 'all': seluruh tagihan sudah keluar sebagai pengeluaran, jangan dipotong dua kali.
          walletId: input.record === 'mine' ? input.walletId : null,
          occurredAt: input.occurredAt,
        });
        debts.push({ person: names[i - 1]!, amount: owed });
      }
      return { mine, debts };
    },
  );
}
