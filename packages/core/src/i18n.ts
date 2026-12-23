/**
 * Terjemahan gaya gettext: teks Indonesia adalah kuncinya, jadi bahasa bawaan tidak butuh kamus
 * (tidak menambah JS awal). Kamus bahasa lain dimuat lazy oleh aplikasi lalu dipasang sekali
 * sebelum render pertama lewat `setDictionary`; ganti bahasa = muat ulang halaman.
 *
 * Placeholder: `{0}`, `{1}`, ... diisi argumen berikutnya, mis. t('Hapus {0}?', nama).
 */
export type Lang = 'id' | 'en';

let dict: Readonly<Record<string, string>> | null = null;
let current: Lang = 'id';

export function setDictionary(lang: Lang, entries: Readonly<Record<string, string>> | null): void {
  current = lang;
  dict = lang === 'id' ? null : entries;
}

export const lang = (): Lang => current;

/** Locale BCP 47 untuk Intl (tanggal, bulan). Angka/uang tetap gaya Indonesia di semua bahasa. */
export const dateLocale = (): string => (current === 'en' ? 'en-GB' : 'id-ID');

export function t(text: string, ...args: readonly (string | number)[]): string {
  return fill(dict?.[text] ?? text, args);
}

/**
 * Seperti t(), untuk teks pendek yang artinya bergantung konteks ("Keluar" = sign out vs
 * pengeluaran). Kunci kamus: `konteks|teks`; tanpa terjemahan tampil `teks` apa adanya.
 */
export function tc(context: string, text: string, ...args: readonly (string | number)[]): string {
  return fill(dict?.[`${context}|${text}`] ?? text, args);
}

/** Awalan id data bawaan (dompet "Tunai" + kategori awal); lihat seedId() di aplikasi. */
export const SEED_ID_PREFIX = '00000000-0000-7000-8000-';

/**
 * Nama dompet/kategori untuk DITAMPILKAN. Data bawaan tersimpan dalam bahasa Indonesia (agar sync,
 * ekspor, dan impor ulang konsisten) dan hanya diterjemahkan di tampilan; nama buatan pengguna apa adanya.
 */
export function nameOf(item: { id: string; name: string }): string {
  return item.id.startsWith(SEED_ID_PREFIX) ? tc('seed', item.name) : item.name;
}

/** Nama untuk DISIMPAN dari formulir ubah: bila tidak diganti pengguna, pertahankan nama aslinya. */
export function storedName(item: { id: string; name: string }, typed: string): string {
  return typed.trim() === nameOf(item) ? item.name : typed;
}

function fill(out: string, args: readonly (string | number)[]): string {
  if (args.length === 0) return out;
  return out.replace(/\{(\d)\}/g, (m, i: string) => {
    const v = args[Number(i)];
    return v === undefined ? m : String(v);
  });
}
