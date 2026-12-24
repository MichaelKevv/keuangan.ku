/** Binding Rate Limiting Cloudflare (opsional). */
export interface RateLimiter {
  limit(opts: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  DB: D1Database;
  RATE_LIMITER?: RateLimiter;
  /** Asal yang diizinkan CORS, dipisah koma. */
  ALLOWED_ORIGINS: string;

  // --- Login Google (kosong = login dinonaktifkan, endpoint /auth menjawab 503) ---
  GOOGLE_CLIENT_ID?: string;
  /** RAHASIA: set lewat `wrangler secret put GOOGLE_CLIENT_SECRET`, jangan di wrangler.toml. */
  GOOGLE_CLIENT_SECRET?: string;
  /** URL publik API tanpa slash akhir, mis. https://api.contoh.id (dipakai sebagai redirect_uri). */
  PUBLIC_API_URL?: string;
  /**
   * Daftar return_to yang diizinkan (dipisah koma), cocok persis pada skema+host+path.
   * Mis. "https://app.contoh.id/auth/callback,id.trilinedlabs.keuangan://auth".
   */
  AUTH_RETURN_ALLOWLIST?: string;

  /** "true" = sync terbuka untuk semua akun (sementara, selama pembayaran belum aktif). */
  SYNC_FREE?: string;

  // --- Pembayaran web (Midtrans). Kosong = checkout dinonaktifkan (503) ---
  /** RAHASIA: `wrangler secret put MIDTRANS_SERVER_KEY`. */
  MIDTRANS_SERVER_KEY?: string;
  /** "production" untuk live; selain itu sandbox. */
  MIDTRANS_ENV?: string;
  /** URL web tanpa slash akhir; setelah membayar pengguna diarahkan ke `<url>/paid`. */
  PUBLIC_WEB_URL?: string;
}

export interface Vars {
  userId: string;
}

export type AppEnv = { Bindings: Env; Variables: Vars };
