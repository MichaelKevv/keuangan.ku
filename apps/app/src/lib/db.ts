import Dexie, { type EntityTable } from 'dexie';
import type { Budget, Category, EntityName, Transaction, Wallet } from '@tl/shared';

export interface Meta {
  key: string;
  value: unknown;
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
  meta!: EntityTable<Meta, 'key'>;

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
  }
}

export const db = new AppDB();

/** Pemetaan nama entitas protokol sync -> tabel lokal. */
export const TABLE_OF: Record<EntityName, 'wallets' | 'categories' | 'transactions' | 'budgets'> = {
  wallet: 'wallets',
  category: 'categories',
  transaction: 'transactions',
  budget: 'budgets',
};
