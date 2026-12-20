export interface Env {
  DB: D1Database;
  /** Asal yang diizinkan CORS, dipisah koma. */
  ALLOWED_ORIGINS: string;
}

export interface Vars {
  userId: string;
}

export type AppEnv = { Bindings: Env; Variables: Vars };
