import Dexie, { type EntityTable } from 'dexie';
import { nextStamp } from '@tl/core';
import type {
  Budget,
  Category,
  Debt,
  DebtPayment,
  EntityName,
  Goal,
  GoalDeposit,
  Recurring,
  Setting,
  Transaction,
  Wallet,
} from '@tl/shared';

export interface Meta {
  key: string;
  value: unknown;
}

/** Baris yang belum terkirim ke server. `key` = "<tabel>:<id>". */
export interface OutboxEntry {
  key: string;
  /** Berubah setiap baris ditulis: penanda "terkirim" hanya dihapus bila barisnya tidak berubah lagi. */
  rev: number;
}

/** Foto struk; hanya di perangkat ini (lihat photos.ts). */
export interface Photo {
  txId: string;
  blob: Blob;
}

/**
 * Penyimpanan lokal (IndexedDB). Sumber kebenaran utama di perangkat; server hanya replika sync.
 * Nama tabel jamak karena `db.transaction` bentrok dengan method Dexie.
 * Akses data lewat repo.ts, bukan langsung dari komponen, agar mudah diganti ke SQLite native.
 */
export class AppDB extends Dexie {
  wallets!: EntityTable<Wallet, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  transactions!: EntityTable<Transaction, 'id'>;
  budgets!: EntityTable<Budget, 'id'>;
  recurrings!: EntityTable<Recurring, 'id'>;
  debts!: EntityTable<Debt, 'id'>;
  debtPayments!: EntityTable<DebtPayment, 'id'>;
  goals!: EntityTable<Goal, 'id'>;
  goalDeposits!: EntityTable<GoalDeposit, 'id'>;
  settings!: EntityTable<Setting, 'id'>;
  meta!: EntityTable<Meta, 'key'>;
  outbox!: EntityTable<OutboxEntry, 'key'>;
  photos!: EntityTable<Photo, 'txId'>;

  constructor() {
    super('keuangan');
    // Migrasi hanya maju: tambah version(2) dst., jangan ubah version(1).
    this.version(1).stores({
      wallets: 'id, updatedAt',
      categories: 'id, kind, updatedAt',
      transactions: 'id, occurredAt, walletId, categoryId, updatedAt',
      budgets: 'id, month, updatedAt',
      meta: 'key',
    });
    this.version(2).stores({ recurrings: 'id, updatedAt' });
    this.version(3).stores({
      debts: 'id, updatedAt',
      debtPayments: 'id, debtId, updatedAt',
      goals: 'id, updatedAt',
      goalDeposits: 'id, goalId, updatedAt',
    });
    this.version(4).stores({ settings: 'id', outbox: 'key' });
    this.version(5).stores({ photos: 'txId' });
    this.trackChanges();
  }

  /**
   * Setiap baris entitas yang ditulis, dari mana pun, masuk outbox dalam transaksi yang SAMA. Dipasang
   * di lapisan penyimpanan agar tidak ada penulis yang bisa lupa. (Dulu memakai "updatedAt terbesar
   * yang sudah terkirim", yang melewatkan baris lama dari cadangan dan bila jam perangkat berbeda.)
   */
  private trackChanges() {
    const synced = new Set<string>(Object.values(TABLE_OF));
    this.use({
      stack: 'dbcore',
      name: 'outbox',
      create: (core) => ({
        ...core,
        transaction: (tables, mode, options) =>
          core.transaction(
            mode === 'readwrite' && tables.some((t) => synced.has(t))
              ? [...new Set([...tables, 'outbox'])]
              : tables,
            mode,
            options,
          ),
        table: (name) => {
          const table = core.table(name);
          if (!synced.has(name)) return table;
          return {
            ...table,
            mutate: (req) =>
              table.mutate(req).then((res) =>
                req.type === 'add' || req.type === 'put'
                  ? core
                      .table('outbox')
                      .mutate({
                        type: 'put',
                        trans: req.trans,
                        values: req.values.map((v: { id: string }) => ({
                          key: `${name}:${v.id}`,
                          rev: Math.random(),
                        })),
                      })
                      .then(() => res)
                  : res,
              ),
          };
        },
      }),
    });
  }
}

/** Pemetaan nama entitas protokol sync -> tabel lokal. */
export const TABLE_OF: Record<
  EntityName,
  | 'wallets'
  | 'categories'
  | 'transactions'
  | 'budgets'
  | 'recurrings'
  | 'debts'
  | 'debtPayments'
  | 'goals'
  | 'goalDeposits'
  | 'settings'
> = {
  wallet: 'wallets',
  category: 'categories',
  transaction: 'transactions',
  budget: 'budgets',
  recurring: 'recurrings',
  debt: 'debts',
  debtPayment: 'debtPayments',
  goal: 'goals',
  goalDeposit: 'goalDeposits',
  setting: 'settings',
};

export const db = new AppDB();

/** Soft delete untuk `.modify()`: baris tetap ada agar penghapusannya ikut tersinkron. */
export function tombstone(row: { updatedAt: number; deletedAt: number | null }): void {
  row.deletedAt = row.updatedAt = nextStamp(row.updatedAt);
}
