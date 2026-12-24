/**
 * Ikon garis satu warna, bentuk diadaptasi dari Lucide (lisensi ISC). Satu ekspor per ikon agar
 * bundler hanya memasukkan ikon yang dipakai halaman (impor `* as icons` tetap bisa di-tree-shake).
 * Isinya konstanta statis; Icon.svelte merendernya dengan {@html}, tidak pernah dari input pengguna.
 */
const p = (d: string) => `<path d="${d}"/>`;
export * from './icons-nav';

const circle = (cx: number, cy: number, r: number) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;

export const chart =
  p('M21 12c.55 0 1-.45.95-1A10 10 0 0 0 13 2.05c-.55-.05-1 .4-1 .95v8a1 1 0 0 0 1 1z') +
  p('M21.2 15.9A10 10 0 1 1 8 2.83');
export const user =
  p('M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2') + '<circle cx="12" cy="7" r="4"/>';
export const repeat =
  p('m17 2 4 4-4 4') +
  p('M3 11v-1a4 4 0 0 1 4-4h14') +
  p('m7 22-4-4 4-4') +
  p('M21 13v1a4 4 0 0 1-4 4H3');
export const piggy =
  p(
    'M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.2 3.2 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1z',
  ) +
  p('M16 10h.01') +
  p('M2 8v1a2 2 0 0 0 2 2h1');
export const people =
  p('M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2') +
  circle(9, 7, 4) +
  p('M22 21v-2a4 4 0 0 0-3-3.87') +
  p('M16 3.13a4 4 0 0 1 0 7.75');
export const tag =
  p(
    'M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z',
  ) + circle(7.5, 7.5, 1);
export const left = p('m15 18-6-6 6-6');
export const right = p('m9 18 6-6-6-6');
export const x = p('M18 6 6 18M6 6l12 12');
export const trash =
  p('M3 6h18') +
  p('M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6') +
  p('M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2');
export const pencil = p(
  'M21.2 6.8a1 1 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8l-1.3 4.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5z',
);
export const transfer = p('M8 3 4 7l4 4') + p('M4 7h16') + p('m16 21 4-4-4-4') + p('M20 17H4');
export const download =
  p('M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4') + p('m7 10 5 5 5-5') + p('M12 15V3');
export const camera =
  p('M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z') +
  circle(12, 13, 3);
export const mic =
  '<rect x="9" y="2" width="6" height="13" rx="3"/>' + p('M19 10v2a7 7 0 0 1-14 0v-2M12 19v3');
export const archive =
  '<rect x="2" y="3" width="20" height="5" rx="1"/>' +
  p('M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8') +
  p('M10 12h4');

export const backspace =
  p('M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Z') + p('m18 9-6 6m0-6 6 6');
export const calendar =
  `<rect x="3" y="4" width="18" height="18" rx="2"/>` + p('M16 2v4M8 2v4M3 10h18');
export const search = circle(11, 11, 8) + p('m21 21-4.3-4.3');
export const keyboard =
  `<rect x="2" y="4" width="20" height="16" rx="2"/>` +
  p('M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10');
