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

/**
 * Identitas login eksternal. Kunci = (provider, subject), BUKAN email, karena email bisa berubah
 * di sisi provider. Satu user bisa punya beberapa identitas (mis. Google, nanti yang lain).
 */
export const identities = sqliteTable(
  'identities',
  {
    provider: text('provider').notNull(),
    subject: text('subject').notNull(),
    userId: text('user_id').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.subject] }),
    index('identities_user_idx').on(t.userId),
  ],
);

/** Sesi login. Hanya hash SHA-256 token yang disimpan: kebocoran DB tidak membocorkan token. */
export const sessions = sqliteTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: text('user_id').notNull(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

/** Alur OAuth yang sedang berjalan (state/PKCE/nonce). Sekali pakai, kedaluwarsa pendek. */
export const authFlows = sqliteTable('auth_flows', {
  stateHash: text('state_hash').primaryKey(),
  codeVerifier: text('code_verifier').notNull(),
  nonce: text('nonce').notNull(),
  returnTo: text('return_to').notNull(),
  /** PKCE untuk tahap tukar-kode ke aplikasi native; null untuk web (https). */
  appChallenge: text('app_challenge'),
  expiresAt: integer('expires_at').notNull(),
});

/** Kode tukar sekali pakai (±60 detik) yang dikirim ke aplikasi; ditukar jadi token sesi. */
export const authCodes = sqliteTable(
  'auth_codes',
  {
    codeHash: text('code_hash').primaryKey(),
    userId: text('user_id').notNull(),
    appChallenge: text('app_challenge'),
    expiresAt: integer('expires_at').notNull(),
  },
  (t) => [index('auth_codes_user_idx').on(t.userId)],
);

/** Penghitung seq per user. Dinaikkan di dalam batch (transaksi) yang sama dengan penulisan. */
export const userSeq = sqliteTable('user_seq', {
  userId: text('user_id').primaryKey(),
  seq: integer('seq').notNull().default(0),
});

/** Langganan premium aktif. `expiresAt` null = seumur hidup. Satu baris per user. */
export const subscriptions = sqliteTable('subscriptions', {
  userId: text('user_id').primaryKey(),
  plan: text('plan').notNull(),
  expiresAt: integer('expires_at'),
  source: text('source').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/**
 * Pesanan pembayaran (dibuat saat checkout). Webhook hanya mengaktifkan pesanan yang ADA di sini,
 * dengan nominal yang cocok, dan hanya sekali (status 'paid' = sudah diproses -> idempoten).
 */
export const payments = sqliteTable(
  'payments',
  {
    orderId: text('order_id').primaryKey(),
    userId: text('user_id').notNull(),
    plan: text('plan').notNull(),
    amount: integer('amount').notNull(),
    status: text('status').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('payments_user_idx').on(t.userId)],
);
