import { minorDigits } from './money';

/**
 * Titik ribuan otomatis saat mengetik nominal: "50000" -> "50.000".
 *
 * Titik juga dipakai pengguna sebagai desimal ("1.5jt"), jadi titik yang KITA sisipkan harus dibedakan
 * dari yang diketik: `auto` = semua titik di `text` berasal dari kita. Begitu huruf ditambahkan
 * ("1.500" + "rb"), titik otomatis dibuang lagi, karena parseAmount membaca "1.500rb" sebagai 1,5 ribu.
 */
export interface AmountText {
  text: string;
  auto: boolean;
}

const strip = (s: string) => s.replaceAll('.', '');
const group = (s: string) =>
  strip(s)
    .replace(/^0+(?=\d)/, '')
    .replace(/\B(?=(\d{3})+$)/g, '.');
const isGrouped = (s: string) => /^\d{1,3}(\.\d{3})*$/.test(s);

/** Bagian yang baru diketik/ditempel: beda antara dua teks di luar awalan dan akhiran yang sama. */
function inserted(prev: string, next: string): string {
  let a = 0;
  while (a < prev.length && a < next.length && prev[a] === next[a]) a++;
  let z = 0;
  while (
    z < prev.length - a &&
    z < next.length - a &&
    prev[prev.length - 1 - z] === next[next.length - 1 - z]
  )
    z++;
  return next.slice(a, next.length - z);
}

/** Teks kolom setelah satu ketikan, hapus, atau tempel. Selain digit dan titik dibiarkan apa adanya. */
export function typeAmount(prev: AmountText, next: string): AmountText {
  if (!next.includes('.')) return { text: /^\d+$/.test(next) ? group(next) : next, auto: true };
  if (inserted(prev.text, next).includes('.')) return { text: next, auto: false };
  if (/^[\d.]+$/.test(next) && isGrouped(prev.text)) return { text: group(next), auto: prev.auto };
  return prev.auto ? { text: strip(next), auto: true } : { text: next, auto: false };
}

/** Keadaan awal dari teks yang diisi program (nilai lama, hasil keypad): titik ribuan dianggap milik kita. */
export const amountTextOf = (text: string): AmountText => ({
  text,
  auto: text.split(/[+\-−]/).every((term) => term === '' || isGrouped(term)),
});

/** Satu tombol keypad pada suku terakhir ekspresi ("1.500+2" + "000" -> "1.500+2.000"); null = hapus. */
export function pressDigits(expr: string, digits: string | null): string {
  const at = Math.max(expr.lastIndexOf('+'), expr.lastIndexOf('-')) + 1;
  const term = expr.slice(at);
  if (digits === null && term === '') return expr.slice(0, -1);
  const next = digits === null ? term.slice(0, -1) : term + digits;
  return expr.slice(0, at) + typeAmount(amountTextOf(term), next).text;
}

/** Posisi kursor setelah titik berubah: jumlah karakter selain titik di kirinya tetap sama. */
export function caretAfter(before: string, caret: number, after: string): number {
  let left = strip(before.slice(0, caret)).length;
  let i = 0;
  while (i < after.length && left > 0) if (after[i++] !== '.') left--;
  return i;
}

/** Mata uang yang nominalnya diberi titik ribuan saat diketik: hanya yang tanpa desimal. */
export const groupsWhileTyping = (currency: string): boolean => minorDigits(currency) === 0;
