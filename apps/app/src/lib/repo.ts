import { uuidv7 } from '@tl/core';
import {
  DEFAULT_CURRENCY,
  budgetSchema,
  transactionSchema,
  type Category,
  type Transaction,
  type Wallet,
} from '@tl/shared';
import { db, TABLE_OF } from './db';

export interface TransactionDraft {
  kind: Transaction['kind'];
  amount: number;
  walletId: string;
  toWalletId?: string | null;
  categoryId?: string | null;
  note?: string;
  occurredAt?: number;
}

export async function addTransaction(draft: TransactionDraft): Promise<Transaction> {
  const wallet = await db.wallets.get(draft.walletId);
  if (!wallet) throw new Error('Dompet tidak ditemukan');
  const now = Date.now();
  const tx = transactionSchema.parse({
    id: uuidv7(now),
    kind: draft.kind,
    amount: draft.amount,
    currency: wallet.currency,
    walletId: draft.walletId,
    toWalletId: draft.kind === 'transfer' ? (draft.toWalletId ?? null) : null,
    categoryId: draft.kind === 'transfer' ? null : (draft.categoryId ?? null),
    note: (draft.note ?? '').trim(),
    occurredAt: draft.occurredAt ?? now,
    updatedAt: now,
    deletedAt: null,
  });
  await db.transactions.add(tx);
  return tx;
}

/** Soft delete: baris tetap ada (dengan deletedAt) agar penghapusan ikut tersinkron. */
export async function softDelete(entity: keyof typeof TABLE_OF, id: string): Promise<void> {
  const now = Date.now();
  await db[TABLE_OF[entity]].update(id, { deletedAt: now, updatedAt: now });
}

export async function setMonthlyBudget(month: string, limit: number): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.budgets, async () => {
    const existing = await db.budgets
      .where('month')
      .equals(month)
      .filter((b) => b.categoryId === null && b.deletedAt === null)
      .first();
    if (existing) {
      await db.budgets.update(existing.id, { limit, updatedAt: now });
    } else {
      await db.budgets.add(
        budgetSchema.parse({
          id: uuidv7(now),
          categoryId: null,
          month,
          limit,
          updatedAt: now,
          deletedAt: null,
        }),
      );
    }
  });
}

const DEFAULT_EXPENSE: [string, string, string][] = [
  ['Makan & Minum', '🍜', '#f97316'],
  ['Transport', '🚌', '#0ea5e9'],
  ['Belanja', '🛍️', '#ec4899'],
  ['Tagihan', '🧾', '#8b5cf6'],
  ['Pulsa & Internet', '📱', '#14b8a6'],
  ['Kesehatan', '💊', '#ef4444'],
  ['Hiburan', '🎮', '#eab308'],
  ['Pendidikan', '📚', '#6366f1'],
  ['Zakat & Donasi', '🤲', '#10b981'],
  ['Lainnya', '📦', '#64748b'],
];
const DEFAULT_INCOME: [string, string, string][] = [
  ['Gaji', '💼', '#059669'],
  ['Bonus', '🎁', '#16a34a'],
  ['Usaha', '🏪', '#0d9488'],
  ['Lainnya', '💰', '#64748b'],
];

/** Isi data awal (dompet "Tunai" + kategori umum Indonesia) sekali saja, aman dipanggil berulang. */
export async function ensureSeed(): Promise<void> {
  await db.transaction('rw', db.wallets, db.categories, async () => {
    if ((await db.wallets.count()) > 0) return;
    const now = Date.now();
    const wallet: Wallet = {
      id: uuidv7(now),
      name: 'Tunai',
      kind: 'cash',
      currency: DEFAULT_CURRENCY,
      openingBalance: 0,
      archived: false,
      sortOrder: 0,
      updatedAt: now,
      deletedAt: null,
    };
    const cats: Category[] = [
      ...DEFAULT_EXPENSE.map(([name, icon, color], i) => ({
        name,
        icon,
        color,
        i,
        kind: 'expense' as const,
      })),
      ...DEFAULT_INCOME.map(([name, icon, color], i) => ({
        name,
        icon,
        color,
        i,
        kind: 'income' as const,
      })),
    ].map(({ name, icon, color, i, kind }) => ({
      id: uuidv7(now),
      name,
      kind,
      icon,
      color,
      archived: false,
      sortOrder: i,
      updatedAt: now,
      deletedAt: null,
    }));
    await db.wallets.add(wallet);
    await db.categories.bulkAdd(cats);
  });
}
