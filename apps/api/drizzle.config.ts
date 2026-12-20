import { defineConfig } from 'drizzle-kit';

// Migrasi dihasilkan ke ./migrations lalu dijalankan oleh `wrangler d1 migrations apply`.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './migrations',
});
