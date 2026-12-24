import { t as _ } from '@tl/core';
import { autoOccurrences, nextStamp, occurrenceId, uuidv7 } from '@tl/core';
import { recurringSchema, transactionSchema, type Recurring } from '@tl/shared';
import { db, tombstone } from './db';
import { assertWithinLimit } from './plan';

const activeScheduleCount = () =>
  db.recurrings.filter((r) => r.deletedAt === null && !r.archived).count();

type Input = Pick<
  Recurring,
  | 'name'
  | 'kind'
  | 'amount'
  | 'walletId'
  | 'categoryId'
  | 'note'
  | 'dayOfMonth'
  | 'startMonth'
  | 'autoPost'
  | 'everyMonths'
  | 'toWalletId'
> &
  Partial<Pick<Recurring, 'freq' | 'everyWeeks' | 'startDate'>>;

/** Pastikan dompet/kategori ada dan cocok; kembalikan dompet. */
async function validateRefs(r: Pick<Recurring, 'walletId' | 'categoryId' | 'kind' | 'toWalletId'>) {
  const wallet = await db.wallets.get(r.walletId);
  if (!wallet || wallet.deletedAt !== null) throw new Error(_('Dompet tidak ditemukan'));
  if (r.kind === 'transfer') {
    const to = r.toWalletId ? await db.wallets.get(r.toWalletId) : undefined;
    if (!to || to.deletedAt !== null) throw new Error(_('Dompet tujuan tidak ditemukan'));
    if (to.currency !== wallet.currency)
      throw new Error(_('Transfer lintas mata uang belum didukung'));
  }
  if (r.categoryId) {
    const cat = await db.categories.get(r.categoryId);
    if (!cat || cat.deletedAt !== null) throw new Error(_('Kategori tidak ditemukan'));
    if (cat.kind !== r.kind) throw new Error(_('Jenis kategori tidak sesuai'));
  }
  return wallet;
}

export async function addRecurring(input: Input): Promise<Recurring> {
  assertWithinLimit('bills', await activeScheduleCount());
  await validateRefs(input);
  const now = Date.now();
  const r = recurringSchema.parse({
    ...input,
    id: uuidv7(now),
    archived: false,
    updatedAt: now,
    deletedAt: null,
  });
  await db.recurrings.add(r);
  return r;
}

export async function updateRecurring(
  id: string,
  patch: Partial<Input> & { archived?: boolean },
): Promise<Recurring> {
  const existing = await db.recurrings.get(id);
  if (!existing || existing.deletedAt !== null) throw new Error(_('Jadwal tidak ditemukan'));
  if (patch.archived === false && existing.archived) {
    assertWithinLimit('bills', await activeScheduleCount());
  }
  const next = recurringSchema.parse({
    ...existing,
    ...patch,
    updatedAt: nextStamp(existing.updatedAt),
  });
  await validateRefs(next);
  await db.recurrings.put(next);
  return next;
}

/** Soft delete jadwal. Transaksi yang sudah terbentuk tetap ada. */
export async function deleteRecurring(id: string): Promise<void> {
  await db.recurrings.where('id').equals(id).modify(tombstone);
}

/** Kategori hanya berlaku bila masih ada dan jenisnya sama; transfer tidak punya kategori. */
function categoryFor(
  item: Pick<Recurring, 'kind'>,
  cat: { id: string; kind: string; deletedAt: number | null } | undefined,
): string | null {
  return item.kind !== 'transfer' && cat && cat.deletedAt === null && cat.kind === item.kind
    ? cat.id
    : null;
}

const noteOf = (item: Pick<Recurring, 'name' | 'note'>) =>
  item.note ? `${item.name} · ${item.note}`.slice(0, 500) : item.name;

/**
 * Membuat transaksi otomatis untuk jadwal autoPost yang sudah jatuh tempo. Aman dipanggil
 * berulang dan dari banyak perangkat: id transaksi deterministik, dan transaksi yang pernah ada
 * (termasuk yang sengaja dihapus pengguna) tidak dibuat ulang. Mengembalikan jumlah yang dibuat.
 */
export async function runDueRecurring(now = Date.now()): Promise<number> {
  let created = 0;
  await db.transaction(
    'rw',
    db.recurrings,
    db.transactions,
    db.wallets,
    db.categories,
    async () => {
      const items = await db.recurrings.filter((r) => r.deletedAt === null && r.autoPost).toArray();
      for (const item of items) {
        const wallet = await db.wallets.get(item.walletId);
        if (!wallet || wallet.deletedAt !== null) continue; // dompet hilang: lewati, jangan menebak
        const cat = item.categoryId ? await db.categories.get(item.categoryId) : undefined;
        const categoryId = categoryFor(item, cat);
        const dest = item.toWalletId ? await db.wallets.get(item.toWalletId) : undefined;
        if (item.kind === 'transfer' && (!dest || dest.deletedAt !== null)) continue;
        for (const occ of autoOccurrences(item, now)) {
          const id = occurrenceId(item.id, occ.key);
          if (await db.transactions.get(id)) continue;
          await db.transactions.add(
            transactionSchema.parse({
              id,
              kind: item.kind,
              amount: item.amount,
              currency: wallet.currency,
              walletId: item.walletId,
              toWalletId: item.kind === 'transfer' ? item.toWalletId : null,
              categoryId,
              note: noteOf(item),
              occurredAt: occ.at,
              // Cap = saat jatuh tempo, bukan sekarang: bila di perangkat lain transaksi ini sudah
              // diubah atau dihapus pengguna, versi pengguna itu selalu lebih baru dan menang.
              updatedAt: occ.at,
              deletedAt: null,
            }),
          );
          created++;
        }
      }
    },
  );
  return created;
}

/**
 * Tandai satu kejadian tagihan sudah/belum dibayar (membuat atau menghapus transaksinya).
 * `key` = Bill.key: "YYYY-MM" untuk jadwal bulanan, "YYYY-MM-DD" untuk mingguan.
 */
export async function setBillPaid(
  item: Recurring,
  key: string,
  paid: boolean,
  now = Date.now(),
): Promise<void> {
  const id = occurrenceId(item.id, key);
  await db.transaction('rw', db.transactions, db.wallets, db.categories, async () => {
    const existing = await db.transactions.get(id);
    const updatedAt = nextStamp(existing?.updatedAt ?? 0, now);
    if (!paid) {
      if (existing && existing.deletedAt === null) {
        await db.transactions.update(id, { deletedAt: updatedAt, updatedAt });
      }
      return;
    }
    if (existing && existing.deletedAt === null) return; // sudah dibayar
    const wallet = await db.wallets.get(item.walletId);
    if (!wallet || wallet.deletedAt !== null) throw new Error(_('Dompet tidak ditemukan'));
    const cat = item.categoryId ? await db.categories.get(item.categoryId) : undefined;
    await db.transactions.put(
      transactionSchema.parse({
        id,
        kind: item.kind,
        amount: item.amount,
        currency: wallet.currency,
        walletId: item.walletId,
        toWalletId: item.kind === 'transfer' ? item.toWalletId : null,
        categoryId: categoryFor(item, cat),
        note: noteOf(item),
        occurredAt: now,
        updatedAt,
        deletedAt: null,
      }),
    );
  });
}
