/**
 * Satu-satunya tempat identitas produk. Nama yang sama ditulis ulang di
 * apps/app/capacitor.config.ts dan strings.xml Android (dijaga brand.test.ts).
 * Pemilik bisnis: TrilinedLabs.
 */
export const BRAND = {
  name: 'Secukupnya',
  tagline: 'Catat uang, tanpa ribet.',
  owner: 'TrilinedLabs',
  /**
   * JANGAN diubah: aplikasi yang sudah terpasang tidak akan bisa diperbarui (dianggap aplikasi
   * lain) dan datanya tertinggal. Karena itu masih memakai nama lama.
   */
  androidAppId: 'id.trilinedlabs.keuangan',
} as const;
