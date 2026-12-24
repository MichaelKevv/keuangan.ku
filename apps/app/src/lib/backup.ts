import { t as _ } from '@tl/core';
import { parseTransactionCsv, pickWinner, uuidv7, type ImportRow } from '@tl/core';
import {
  DEFAULT_CURRENCY,
  ENTITY_NAMES,
  categorySchema,
  entitySchemas,
  transactionSchema,
  walletSchema,
  type Category,
  type Wallet,
} from '@tl/shared';
import { db, TABLE_OF, tombstone } from './db';

/** Cadangan & impor/ekspor data. Semuanya lokal: berkas dibuat dan dibaca di perangkat. */

const BACKUP_APP = 'keuangan';
const BACKUP_VERSION = 1;
const MAX_BACKUP_CHARS = 30_000_000;

type Row = { id: string; updatedAt: number; deletedAt: number | null };
type AnyTable = {
  toArray(): Promise<unknown[]>;
  get(id: string): Promise<Row | undefined>;
  put(v: unknown): Promise<unknown>;
};
const tableOf = (entity: (typeof ENTITY_NAMES)[number]) =>
  db[TABLE_OF[entity]] as unknown as AnyTable;

/** Seluruh data (termasuk catatan yang ditandai terhapus agar penghapusan ikut terbawa) sebagai JSON. */
export async function exportBackup(now = Date.now()): Promise<string> {
  const data: Record<string, unknown[]> = {};
  for (const entity of ENTITY_NAMES) data[entity] = await tableOf(entity).toArray();
  return JSON.stringify({ app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now, data });
}

export interface BackupResult {
  added: number;
  updated: number;
  /** Sudah ada dengan versi yang sama/lebih baru. */
  unchanged: number;
  /** Gagal validasi skema (dilewati). */
  invalid: number;
}

/**
 * Menggabungkan cadangan ke data lokal dengan aturan yang sama seperti sync (last-write-wins per
 * baris): memulihkan tanpa menimpa perubahan yang lebih baru. Aman dijalankan berulang.
 */
export async function importBackup(json: string): Promise<BackupResult> {
  if (json.length > MAX_BACKUP_CHARS) throw new Error(_('Berkas cadangan terlalu besar'));
  if (json.trim() === '') throw new Error(_('Berkas cadangan kosong atau tidak terbaca'));
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error(_('Berkas bukan cadangan yang valid'));
  }
  const doc = parsed as { app?: unknown; version?: unknown; data?: unknown } | null;
  if (doc?.app !== BACKUP_APP || typeof doc.data !== 'object' || doc.data === null) {
    throw new Error(_('Berkas bukan cadangan aplikasi ini'));
  }
  if (typeof doc.version !== 'number' || doc.version > BACKUP_VERSION) {
    throw new Error(_('Versi cadangan lebih baru dari aplikasi ini. Perbarui aplikasi dulu.'));
  }
  const data = doc.data as Record<string, unknown>;
  const result: BackupResult = { added: 0, updated: 0, unchanged: 0, invalid: 0 };

  await db.transaction(
    'rw',
    Object.values(TABLE_OF).map((n) => db[n]),
    async () => {
      for (const entity of ENTITY_NAMES) {
        const list = data[entity];
        if (!Array.isArray(list)) continue;
        const table = tableOf(entity);
        for (const item of list) {
          const ok = entitySchemas[entity].safeParse(item);
          if (!ok.success) {
            result.invalid++;
            continue;
          }
          const incoming = ok.data as Row;
          const existing = await table.get(incoming.id);
          if (pickWinner(existing, incoming) === incoming && existing !== incoming) {
            await table.put(incoming);
            if (existing) result.updated++;
            else result.added++;
          } else result.unchanged++;
        }
      }
    },
  );
  return result;
}

export interface CsvImportResult {
  added: number;
  /** Sudah ada (tanggal, jenis, nominal, dompet, catatan sama) sehingga tidak diduplikasi. */
  duplicates: number;
  createdWallets: string[];
  createdCategories: string[];
  errors: string[];
}

const minute = (ms: number) => Math.floor(ms / 60_000);

/**
 * Impor transaksi dari CSV hasil ekspor aplikasi ini. Dompet/kategori yang belum ada dibuat.
 * Idempoten: mengimpor berkas yang sama dua kali tidak menggandakan (transaksi kembar yang sah
 * di dalam satu berkas tetap masuk semua, karena yang dibandingkan adalah jumlah kemunculannya).
 */
export async function importTransactionsCsv(text: string): Promise<CsvImportResult> {
  const { rows, errors } = parseTransactionCsv(text);
  return importRows(rows, errors);
}

/**
 * Simpan baris impor (dari CSV ekspor, CSV/Excel aplikasi lain, dsb.). Dompet/kategori yang belum ada
 * dibuat; duplikat dilewati. `errors` = pesan penguraian yang ikut dilaporkan.
 */
export async function importRows(
  rows: readonly ImportRow[],
  errors: readonly string[] = [],
): Promise<CsvImportResult> {
  const result: CsvImportResult = {
    added: 0,
    duplicates: 0,
    createdWallets: [],
    createdCategories: [],
    errors: [...errors],
  };
  if (rows.length === 0) return result;

  await db.transaction('rw', db.wallets, db.categories, db.transactions, async () => {
    const now = Date.now();
    const wallets = await db.wallets.filter((w) => w.deletedAt === null).toArray();
    const categories = await db.categories.filter((c) => c.deletedAt === null).toArray();
    const walletByName = new Map(wallets.map((w) => [w.name.toLowerCase(), w]));
    const catByKey = new Map(categories.map((c) => [`${c.kind}|${c.name.toLowerCase()}`, c]));

    const walletFor = async (name: string, currency = DEFAULT_CURRENCY): Promise<Wallet> => {
      const hit = walletByName.get(name.toLowerCase());
      if (hit) return hit;
      const w = walletSchema.parse({
        id: uuidv7(now),
        name,
        kind: 'other',
        currency,
        openingBalance: 0,
        archived: false,
        sortOrder: walletByName.size,
        updatedAt: now,
        deletedAt: null,
      });
      await db.wallets.add(w);
      walletByName.set(w.name.toLowerCase(), w);
      result.createdWallets.push(w.name);
      return w;
    };
    const categoryFor = async (
      name: string,
      kind: 'income' | 'expense',
    ): Promise<Category | null> => {
      if (!name) return null;
      const key = `${kind}|${name.toLowerCase()}`;
      const hit = catByKey.get(key);
      if (hit) return hit;
      const c = categorySchema.parse({
        id: uuidv7(now),
        name,
        kind,
        icon: '🏷️',
        color: '#64748b',
        archived: false,
        sortOrder: catByKey.size,
        updatedAt: now,
        deletedAt: null,
      });
      await db.categories.add(c);
      catByKey.set(key, c);
      result.createdCategories.push(c.name);
      return c;
    };

    // Hitung kemunculan transaksi yang sudah ada untuk mendeteksi duplikat.
    const keyOf = (t: {
      occurredAt: number;
      kind: string;
      amount: number;
      walletId: string;
      toWalletId: string | null;
      note: string;
    }) =>
      `${minute(t.occurredAt)}|${t.kind}|${t.amount}|${t.walletId}|${t.toWalletId ?? ''}|${t.note}`;
    const seen = new Map<string, number>();
    for (const t of await db.transactions.filter((x) => x.deletedAt === null).toArray()) {
      seen.set(keyOf(t), (seen.get(keyOf(t)) ?? 0) + 1);
    }

    for (const [i, row] of rows.entries()) {
      const currency = row.currency ?? DEFAULT_CURRENCY;
      const wallet = await walletFor(row.wallet, currency);
      if (wallet.currency !== currency) {
        result.errors.push(
          _('Transaksi #{0}: mata uang berbeda dengan dompet "{1}"', i + 1, wallet.name),
        );
        continue;
      }
      const toWallet = row.kind === 'transfer' ? await walletFor(row.toWallet, currency) : null;
      if (toWallet && toWallet.currency !== wallet.currency) {
        result.errors.push(_('Transfer #{0}: lintas mata uang belum didukung', i + 1));
        continue;
      }
      const draft = {
        kind: row.kind,
        amount: row.amount,
        walletId: wallet.id,
        toWalletId: toWallet?.id ?? null,
        note: row.note,
        occurredAt: row.occurredAt,
      };
      const key = keyOf(draft);
      const left = seen.get(key) ?? 0;
      if (left > 0) {
        seen.set(key, left - 1);
        result.duplicates++;
        continue;
      }
      const category = row.kind === 'transfer' ? null : await categoryFor(row.category, row.kind);
      await db.transactions.add(
        transactionSchema.parse({
          id: uuidv7(now + i),
          ...draft,
          currency: wallet.currency,
          categoryId: category?.id ?? null,
          updatedAt: now,
          deletedAt: null,
        }),
      );
      result.added++;
    }
  });
  return result;
}

/** Hapus SEMUA transaksi (soft delete agar ikut tersinkron). Dompet dan kategori tetap. */
export async function deleteAllTransactions(): Promise<number> {
  return db.transaction('rw', db.transactions, db.photos, async () => {
    await db.photos.clear();
    return db.transactions.filter((t) => t.deletedAt === null).modify(tombstone);
  });
}
