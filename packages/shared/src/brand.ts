/**
 * Satu-satunya tempat identitas produk. Nama produk BELUM final; ganti di sini
 * (dan di apps/app/capacitor.config.ts, apps/app/static/manifest) saat nama diputuskan.
 * Pemilik bisnis: TrilinedLabs.
 */
export const BRAND = {
  name: 'Keuangan',
  tagline: 'Catat uang, tanpa ribet.',
  owner: 'TrilinedLabs',
  /**
   * PERHATIAN: applicationId Android TIDAK BISA diubah setelah rilis pertama di Play Store.
   * Finalkan sebelum build rilis pertama.
   */
  androidAppId: 'id.trilinedlabs.keuangan',
} as const;
