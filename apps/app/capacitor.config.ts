import type { CapacitorConfig } from '@capacitor/cli';

/**
 * appId = applicationId Android: TIDAK BISA diubah setelah rilis pertama di Play Store.
 * Harus sama dengan BRAND.androidAppId di packages/shared/src/brand.ts (ditulis ulang di sini
 * karena CLI Capacitor tidak memuat paket workspace). appName: ganti saat nama produk final.
 */
const config: CapacitorConfig = {
  appId: 'id.trilinedlabs.keuangan',
  appName: 'Keuangan',
  webDir: 'build',
  android: {
    // Larang konten campuran & debugging WebView di rilis.
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
