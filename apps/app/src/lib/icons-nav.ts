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
export const chart =
  p('M21 12c.55 0 1-.45.95-1A10 10 0 0 0 13 2.05c-.55-.05-1 .4-1 .95v8a1 1 0 0 0 1 1z') +
  p('M21.2 15.9A10 10 0 1 1 8 2.83');
export const user =
  p('M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2') + '<circle cx="12" cy="7" r="4"/>';
export const plus = p('M5 12h14M12 5v14');
export const back = p('M19 12H5') + p('m12 19-7-7 7-7');
