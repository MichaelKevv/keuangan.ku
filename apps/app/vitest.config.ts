import { defineConfig } from 'vitest/config';

// Konfigurasi tes terpisah dari vite.config.ts agar plugin SvelteKit/PWA tidak ikut dimuat.
export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['fake-indexeddb/auto'],
    include: ['src/**/*.test.ts'],
  },
});
