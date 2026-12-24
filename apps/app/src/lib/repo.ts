import type { Table } from 'dexie';
import { t as _ } from '@tl/core';
import { budgetId, nextStamp, SEED_ID_PREFIX, uuidv7 } from '@tl/core';
import {
  DEFAULT_CURRENCY,
  budgetSchema,
  transactionSchema,
  type Category,
  type Transaction,
  type Wallet,
} from '@tl/shared';
import { db, TABLE_OF, tombstone } from './db';
import { assertWithinLimit } from './plan';

export interface TransactionDraft {
  kind: Transaction['kind'];
  amount: number;
  walletId: string;
  toWalletId?: string | null;
  categoryId?: string | null;
  note?: string;
  occurredAt?: number;
}

/** Validasi referensi (dompet/kategori) sebelum menyimpan; mengembalikan dompet asal. */
async function validateDraft(draft: TransactionDraft): Promise<Wallet> {
  const wallet = await db.wallets.get(draft.walletId);
  if (!wallet || wallet.deletedAt !== null) throw new Error(_('Dompet tidak ditemukan'));
  if (draft.kind === 'transfer') {
    const to = draft.toWalletId ? await db.wallets.get(draft.toWalletId) : undefined;
    if (!to || to.deletedAt !== null) throw new Error(_('Dompet tujuan tidak ditemukan'));
    // Transfer lintas mata uang belum didukung (butuh kurs); tolak daripada salah hitung saldo.
    if (to.currency !== wallet.currency)
      throw new Error(_('Transfer lintas mata uang belum didukung'));
  } else if (draft.categoryId) {
    const cat = await db.categories.get(draft.categoryId);
    if (!cat || cat.deletedAt !== null) throw new Error(_('Kategori tidak ditemukan'));
    if (cat.kind !== draft.kind) throw new Error(_('Jenis kategori tidak sesuai dengan transaksi'));
  }
  return wallet;
}

export async function addTransaction(draft: TransactionDraft): Promise<Transaction> {
  const wallet = await validateDraft(draft);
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

/** Ubah transaksi yang ada (semua field kecuali id). Divalidasi ulang seperti transaksi baru. */
export async function updateTransaction(id: string, draft: TransactionDraft): Promise<Transaction> {
  const existing = await db.transactions.get(id);
  if (!existing || existing.deletedAt !== null) throw new Error(_('Transaksi tidak ditemukan'));
  const wallet = await validateDraft(draft);
  const tx = transactionSchema.parse({
    ...existing,
    kind: draft.kind,
    amount: draft.amount,
    currency: wallet.currency,
    walletId: draft.walletId,
    toWalletId: draft.kind === 'transfer' ? (draft.toWalletId ?? null) : null,
    categoryId: draft.kind === 'transfer' ? null : (draft.categoryId ?? null),
    note: (draft.note ?? '').trim(),
    occurredAt: draft.occurredAt ?? existing.occurredAt,
    updatedAt: nextStamp(existing.updatedAt),
  });
  await db.transactions.put(tx);
  return tx;
}

/** Soft delete: baris tetap ada (dengan deletedAt) agar penghapusan ikut tersinkron. */
export async function softDelete(entity: keyof typeof TABLE_OF, id: string): Promise<void> {
  const table = db[TABLE_OF[entity]] as Table<{ updatedAt: number; deletedAt: number | null }>;
  await table.where('id').equals(id).modify(tombstone);
  if (entity === 'transaction') await db.photos.delete(id);
}

/** Atur anggaran sebulan: `categoryId` null = anggaran total. Satu per (bulan, kategori); set ulang memperbarui. */
export async function setBudget(
  month: string,
  categoryId: string | null,
  limit: number,
): Promise<void> {
  await db.transaction('rw', db.budgets, async () => {
    const existing = await db.budgets
      .where('month')
      .equals(month)
      .filter((b) => b.categoryId === categoryId && b.deletedAt === null)
      .first();
    if (existing) {
      await db.budgets.update(
        existing.id,
        budgetSchema.parse({ ...existing, limit, updatedAt: nextStamp(existing.updatedAt) }),
      );
    } else {
      if (categoryId !== null) {
        const perCategory = await db.budgets
          .where('month')
          .equals(month)
          .filter((b) => b.categoryId !== null && b.deletedAt === null)
          .count();
        assertWithinLimit('budgets', perCategory);
      }
      const id = budgetId(month, categoryId);
      const removed = await db.budgets.get(id); // pernah ada lalu dihapus: hidupkan lagi
      await db.budgets.put(
        budgetSchema.parse({
          id,
          categoryId,
          month,
          limit,
          updatedAt: nextStamp(removed?.updatedAt ?? 0),
          deletedAt: null,
        }),
      );
    }
  });
}

export const setMonthlyBudget = (month: string, limit: number) => setBudget(month, null, limit);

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

/**
 * ID tetap untuk data awal: setiap perangkat membuat dompet/kategori bawaan dengan id SAMA, sehingga
 * setelah login dan sync semuanya menyatu (bukan "Tunai" ganda). Aman karena server menyimpan per
 * (user, entitas, id). `group` 0 = dompet, 1 = kategori pengeluaran, 2 = pemasukan. Daftar bawaan
 * hanya boleh DITAMBAH di akhir, jangan diurutkan ulang (indeks menentukan id).
 */
export function seedId(group: number, index: number): string {
  const tail = String(group).padStart(4, '0') + String(index).padStart(8, '0');
  return SEED_ID_PREFIX + tail;
}

/**
 * updatedAt data awal sengaja paling tua: suntingan pengguna (mis. mengganti nama "Tunai" di HP lain)
 * selalu menang last-write-wins atas data bawaan perangkat baru.
 */
const SEED_UPDATED_AT = 1;

/** Nama bawaan; masing-masing butuh terjemahan `seed|<nama>` di kamus (dijaga en.test.ts). */
export const SEED_NAMES = ['Tunai', ...[...DEFAULT_EXPENSE, ...DEFAULT_INCOME].map(([n]) => n)];

/** Isi data awal (dompet "Tunai" + kategori umum Indonesia) sekali saja, aman dipanggil berulang. */
export async function ensureSeed(): Promise<void> {
  await db.transaction('rw', db.wallets, db.categories, async () => {
    if ((await db.wallets.count()) > 0) return;
    const now = SEED_UPDATED_AT;
    const wallet: Wallet = {
      id: seedId(0, 0),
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
      id: seedId(kind === 'expense' ? 1 : 2, i),
      name,
      kind,
      icon,
      color,
      archived: false,
      sortOrder: i,
      parentId: null,
      updatedAt: now,
      deletedAt: null,
    }));
    await db.wallets.add(wallet);
    await db.categories.bulkAdd(cats);
  });
}
