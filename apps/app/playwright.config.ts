import { defineConfig, devices } from '@playwright/test';

/**
 * E2E web. Menjalankan build produksi (service worker aktif, jadi uji offline sungguhan).
 * Lokal memakai Chrome yang terpasang (tanpa unduh browser); di CI: `npx playwright install chromium`
 * lalu set E2E_CHANNEL= (kosong).
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    serviceWorkers: 'allow',
  },
  projects: [
    {
      name: 'hp',
      use: { ...devices['Pixel 7'], channel: process.env.E2E_CHANNEL || 'chrome' },
    },
    {
      name: 'web',
      use: { ...devices['Desktop Chrome'], channel: process.env.E2E_CHANNEL || 'chrome' },
    },
  ],
  webServer: {
    command: 'node e2e/serve.mjs',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
