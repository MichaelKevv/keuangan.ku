import { t as _ } from '@tl/core';
import { nextStamp, uuidv7 } from '@tl/core';
import {
  DEFAULT_CURRENCY,
  categorySchema,
  walletSchema,
  type Category,
  type Wallet,
} from '@tl/shared';
import { db, tombstone } from './db';
import { assertWithinLimit } from './plan';
import { addTransaction } from './repo';

/** Dipakai UI untuk menampilkan alasan penolakan yang bisa dipahami pengguna. */
export class InUseError extends Error {}

type WalletInput = Pick<Wallet, 'name' | 'kind' | 'openingBalance'> &
  Partial<Pick<Wallet, 'currency'>>;
type CategoryInput = Pick<Category, 'name' | 'kind' | 'icon' | 'color'> &
  Partial<Pick<Category, 'parentId'>>;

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
  await db.wallets.put(
    walletSchema.parse({ ...cur, ...patch, updatedAt: nextStamp(cur.updatedAt) }),
  );
}

export interface BalanceChange {
  /** Saldo baru dikurangi saldo sekarang. */
  diff: number;
  /** true = selisihnya jadi transaksi hari ini; false = hanya saldonya yang dibetulkan (lewat saldo awal). */
  record: boolean;
  categoryId: string | null;
}

/** Simpan formulir ubah dompet beserta perubahan saldonya, sekaligus atau tidak sama sekali. */
export async function editWallet(
  id: string,
  patch: Pick<Wallet, 'name' | 'kind'>,
  { diff, record, categoryId }: BalanceChange,
): Promise<void> {
  await db.transaction('rw', db.wallets, db.categories, db.transactions, async () => {
    const cur = await db.wallets.get(id);
    if (!cur) throw new Error(_('Dompet tidak ditemukan'));
    const openingBalance = cur.openingBalance + (record ? 0 : diff);
    await updateWallet(id, { ...patch, openingBalance });
    if (!record || diff === 0) return;
    await addTransaction({
      kind: diff < 0 ? 'expense' : 'income',
      amount: Math.abs(diff),
      walletId: id,
      categoryId,
      note: _('Penyesuaian saldo'),
    });
  });
}

/** Hapus dompet hanya bila belum dipakai transaksi (selain itu: arsipkan, agar riwayat tetap utuh). */
export async function deleteWallet(id: string): Promise<void> {
  const cur = await db.wallets.get(id);
  if (!cur || cur.deletedAt !== null) return;
  const used = await db.transactions
    .filter((t) => t.deletedAt === null && (t.walletId === id || t.toWalletId === id))
    .count();
  const loan = (d: { deletedAt: number | null; walletId?: string | null }) =>
    d.deletedAt === null && d.walletId === id;
  const lent = (await db.debts.filter(loan).count()) + (await db.debtPayments.filter(loan).count());
  if (used + lent > 0) throw new InUseError(_('Dompet ini punya transaksi. Arsipkan saja.'));
  if (!cur.archived && (await activeWalletCount()) <= 1) {
    throw new InUseError(_('Harus ada minimal satu dompet aktif'));
  }
  await db.wallets.where('id').equals(id).modify(tombstone);
}

/** Subkategori hanya satu tingkat: induknya kategori utama sejenis, dan ia sendiri belum punya anak. */
async function checkParent(
  parentId: string | null | undefined,
  kind: Category['kind'],
  id?: string,
): Promise<void> {
  if (!parentId) return;
  const parent = await db.categories.get(parentId);
  if (!parent || parent.deletedAt !== null || parent.kind !== kind || parentId === id) {
    throw new Error(_('Kategori induk tidak ditemukan'));
  }
  if (parent.parentId) throw new Error(_('Subkategori tidak bisa punya subkategori lagi'));
  if (id && (await childCount(id)) > 0) {
    throw new InUseError(_('Kategori ini punya subkategori. Pindahkan dulu subkategorinya.'));
  }
}
const childCount = (id: string) =>
  db.categories.filter((c) => c.deletedAt === null && c.parentId === id).count();

export async function addCategory(input: CategoryInput): Promise<Category> {
  await checkParent(input.parentId, input.kind);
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
  patch: Partial<Pick<Category, 'name' | 'icon' | 'color' | 'archived' | 'parentId'>>,
): Promise<void> {
  const cur = await db.categories.get(id);
  if (!cur || cur.deletedAt !== null) throw new Error(_('Kategori tidak ditemukan'));
  await checkParent(patch.parentId, cur.kind, id);
  await db.categories.put(
    categorySchema.parse({ ...cur, ...patch, updatedAt: nextStamp(cur.updatedAt) }),
  );
}

/** Hapus kategori hanya bila belum dipakai (selain itu: arsipkan). Anggaran kategori ikut dihapus. */
export async function deleteCategory(id: string): Promise<void> {
  const used = await db.transactions
    .filter((t) => t.deletedAt === null && t.categoryId === id)
    .count();
  if (used > 0) throw new InUseError(_('Kategori ini dipakai transaksi. Arsipkan saja.'));
  if ((await childCount(id)) > 0) {
    throw new InUseError(_('Kategori ini punya subkategori. Pindahkan dulu subkategorinya.'));
  }
  await db.transaction('rw', db.categories, db.budgets, async () => {
    await db.categories.where('id').equals(id).modify(tombstone);
    await db.budgets.filter((b) => b.categoryId === id && b.deletedAt === null).modify(tombstone);
  });
}
