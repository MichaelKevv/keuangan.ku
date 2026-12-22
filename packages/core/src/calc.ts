import { BASE_CURRENCY, parseMoneyInput } from './money';

/**
 * Ekspresi keypad kalkulator ("15000+2500-500") -> integer satuan terkecil.
 * Tiap suku diurai `parseMoneyInput` (jadi "15rb+2,5rb" juga sah). Hanya + dan −,
 * tanpa kurung/kali: cukup untuk "total belanja" dan aman dari presisi float.
 * Hasil ≤ 0 atau suku tidak sah -> null.
 */
export function evalMoneyExpr(input: string, currency: string = BASE_CURRENCY): number | null {
  const s = input.replace(/\s+/g, '').replace(/−/g, '-');
  if (s === '') return null;
  const parts = s.split(/(?=[+-])/);
  let total = 0;
  for (const [i, part] of parts.entries()) {
    const neg = part.startsWith('-');
    const body = part.replace(/^[+-]/, '');
    if (body === '') {
      // Operator di akhir ("15000+") diabaikan agar pratinjau tetap tampil saat mengetik.
      if (i === parts.length - 1 && i > 0) continue;
      return null;
    }
    const v = parseMoneyInput(body, currency);
    if (v === null) return null;
    total += neg ? -v : v;
  }
  return Number.isSafeInteger(total) && total > 0 ? total : null;
}

/** True bila ekspresi memuat operator di antara angka (perlu tampilkan baris hasil). */
export const hasOperator = (input: string): boolean => /\d\s*[+\-−]\s*\d/.test(input);

/** Rupiah ringkas untuk sel sempit (kalender): 950, 12rb, 1,2jt, 3,4M. Dibulatkan ke bawah. */
export function compactRupiah(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '−' : '';
  // Hitung dalam persepuluhan unit (bilangan bulat) agar tidak ada galat float.
  const dec = (size: number, unit: string) => {
    const tenths = Math.floor(abs / (size / 10));
    const frac = tenths % 10;
    return `${sign}${Math.floor(tenths / 10)}${frac ? `,${frac}` : ''}${unit}`;
  };
  if (abs >= 1_000_000_000) return dec(1_000_000_000, 'M');
  if (abs >= 1_000_000) return dec(1_000_000, 'jt');
  if (abs >= 1_000) return `${sign}${Math.floor(abs / 1_000)}rb`;
  return `${sign}${abs}`;
}
