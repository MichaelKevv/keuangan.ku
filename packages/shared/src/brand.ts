/**
 * Satu-satunya tempat identitas produk. Nama yang sama ditulis ulang di
 * apps/app/capacitor.config.ts dan strings.xml Android (dijaga brand.test.ts).
 * Pemilik bisnis: TrilinedLabs.
 */
export const BRAND = {
  /** Nama aplikasi: di bawah ikon HP, sidebar, dan layar pembuka. */
  name: 'Secukupnya',
  /** Nama + penjelasan, di tempat orang belum mengenal aplikasinya (judul tab, tautan, rilis). */
  fullName: 'Secukupnya - Pencatat Keuangan',
  tagline: 'Catat uang, tanpa ribet.',
  owner: 'TrilinedLabs',
  /** Email untuk pertanyaan privasi (tampil di /privacy). Kosong = bagian kontak disembunyikan. */
  contactEmail: '' as string,
  /**
   * JANGAN diubah: aplikasi yang sudah terpasang tidak akan bisa diperbarui (dianggap aplikasi
   * lain) dan datanya tertinggal. Karena itu masih memakai nama lama.
   */
  androidAppId: 'id.trilinedlabs.keuangan',
} as const;
