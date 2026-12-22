import { t as _ } from '@tl/core';
import { uuidv7 } from '@tl/core';
import {
  DEFAULT_CURRENCY,
  categorySchema,
  walletSchema,
  type Category,
  type Wallet,
} from '@tl/shared';
import { db } from './db';
import { assertWithinLimit } from './plan';

/** Dipakai UI untuk menampilkan alasan penolakan yang bisa dipahami pengguna. */
export class InUseError extends Error {}

type WalletInput = Pick<Wallet, 'name' | 'kind' | 'openingBalance'> &
  Partial<Pick<Wallet, 'currency'>>;
type CategoryInput = Pick<Category, 'name' | 'kind' | 'icon' | 'color'>;

const activeWalletCount = () =>
  db.wallets.filter((w) => w.deletedAt === null && !w.archived).count();

export async function addWallet(input: WalletInput): Promise<Wallet> {
  assertWithinLimit('wallets', await activeWalletCount());
  const now = Date.now();
  const wallet = walletSchema.parse({
    id: uuidv7(now),
    name: input.name,
    kind: input.kind,
    currency: input.currency ?? DEFAULT_CURRENCY,
    openingBalance: input.openingBalance,
    archived: false,
    sortOrder: await db.wallets.count(),
    updatedAt: now,
    deletedAt: null,
  });
  await db.wallets.add(wallet);
  return wallet;
}

export async function updateWallet(
  id: string,
  patch: Partial<WalletInput & Pick<Wallet, 'archived'>>,
): Promise<void> {
  const cur = await db.wallets.get(id);
  if (!cur || cur.deletedAt !== null) throw new Error(_('Dompet tidak ditemukan'));
  // Mata uang tidak bisa diganti: nominal transaksi lama tersimpan dalam satuan mata uang itu.
  if (patch.currency !== undefined && patch.currency !== cur.currency) {
    throw new InUseError(_('Mata uang dompet tidak bisa diubah'));
  }
  // Mengarsipkan dompet aktif terakhir membuat aplikasi tak bisa mencatat apa pun.
  if (patch.archived === true && !cur.archived && (await activeWalletCount()) <= 1) {
    throw new InUseError(_('Harus ada minimal satu dompet aktif'));
  }
  // Mengaktifkan lagi dompet arsip = menambah dompet aktif.
  if (patch.archived === false && cur.archived) {
    assertWithinLimit('wallets', await activeWalletCount());
  }
  await db.wallets.put(walletSchema.parse({ ...cur, ...patch, updatedAt: Date.now() }));
}

/** Hapus dompet hanya bila belum dipakai transaksi (selain itu: arsipkan, agar riwayat tetap utuh). */
export async function deleteWallet(id: string): Promise<void> {
  const cur = await db.wallets.get(id);
  if (!cur || cur.deletedAt !== null) return;
  const used = await db.transactions
    .filter((t) => t.deletedAt === null && (t.walletId === id || t.toWalletId === id))
    .count();
  if (used > 0) throw new InUseError(_('Dompet ini punya transaksi. Arsipkan saja.'));
  if (!cur.archived && (await activeWalletCount()) <= 1) {
    throw new InUseError(_('Harus ada minimal satu dompet aktif'));
  }
  const now = Date.now();
  await db.wallets.update(id, { deletedAt: now, updatedAt: now });
}

export async function addCategory(input: CategoryInput): Promise<Category> {
  const now = Date.now();
  const category = categorySchema.parse({
    id: uuidv7(now),
    ...input,
    archived: false,
    sortOrder: await db.categories.where('kind').equals(input.kind).count(),
    updatedAt: now,
    deletedAt: null,
  });
  await db.categories.add(category);
  return category;
}

export async function updateCategory(
  id: string,
  patch: Partial<Pick<Category, 'name' | 'icon' | 'color' | 'archived'>>,
): Promise<void> {
  const cur = await db.categories.get(id);
  if (!cur || cur.deletedAt !== null) throw new Error(_('Kategori tidak ditemukan'));
  await db.categories.put(categorySchema.parse({ ...cur, ...patch, updatedAt: Date.now() }));
}

/** Hapus kategori hanya bila belum dipakai (selain itu: arsipkan). Anggaran kategori ikut dihapus. */
export async function deleteCategory(id: string): Promise<void> {
  const used = await db.transactions
    .filter((t) => t.deletedAt === null && t.categoryId === id)
    .count();
  if (used > 0) throw new InUseError(_('Kategori ini dipakai transaksi. Arsipkan saja.'));
  const now = Date.now();
  await db.transaction('rw', db.categories, db.budgets, async () => {
    await db.categories.update(id, { deletedAt: now, updatedAt: now });
    await db.budgets
      .filter((b) => b.categoryId === id && b.deletedAt === null)
      .modify({ deletedAt: now, updatedAt: now });
  });
}
