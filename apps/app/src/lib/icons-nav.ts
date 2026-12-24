/**
 * Ikon navigasi bawah (dipakai +layout.svelte di setiap rute). Dipisah dari icons.ts agar layout
 * tidak ikut membawa semua ikon halaman: bundler memecah chunk per modul, bukan per ekspor.
 * Bentuk diadaptasi dari Lucide (lisensi ISC); konstanta statis untuk Icon.svelte.
 */
const p = (d: string) => `<path d="${d}"/>`;

export const home = p('M3 10.5 12 3l9 7.5') + p('M5 9v11a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9');
export const wallet =
  p(
    'M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1',
  ) + p('M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4');
export const list = p('M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01');
export const target = [9, 5, 1].map((r) => `<circle cx="12" cy="12" r="${r}"/>`).join('');
export const plus = p('M5 12h14M12 5v14');
export const back = p('M19 12H5') + p('m12 19-7-7 7-7');
