import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Skema server. Sengaja generik: satu tabel `records` untuk semua entitas (payload JSON yang sudah
 * divalidasi Zod), jadi menambah entitas/kolom di packages/shared tidak butuh migrasi server.
 * Trade-off: server tidak bisa query per kolom (cukup, karena server hanya replika sync).
 */
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  createdAt: integer('created_at').notNull(),
});

export const records = sqliteTable(
  'records',
  {
    userId: text('user_id').notNull(),
    entity: text('entity').notNull(),
    id: text('id').notNull(),
    /** JSON entitas (kunci terurut = stableStringify). */
    payload: text('payload').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
    /** Nomor urut per-user yang diberikan server; dipakai sebagai cursor pull. */
    seq: integer('seq').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.entity, t.id] }),
    index('records_user_seq_idx').on(t.userId, t.seq),
  ],
);

/** Penghitung seq per user. Dinaikkan di dalam batch (transaksi) yang sama dengan penulisan. */
export const userSeq = sqliteTable('user_seq', {
  userId: text('user_id').primaryKey(),
  seq: integer('seq').notNull().default(0),
});
