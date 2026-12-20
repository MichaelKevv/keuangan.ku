/**
 * Uang = integer satuan terkecil (Rupiah tidak punya desimal). Tidak pernah float.
 * Format hanya untuk tampilan.
 */

export function formatRupiah(amount: number): string {
  if (!Number.isSafeInteger(amount)) throw new RangeError('amount harus integer aman');
  const sign = amount < 0 ? '-' : '';
  const digits = Math.abs(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}Rp ${digits}`;
}

const SUFFIX: Record<string, number> = {
  rb: 1_000,
  ribu: 1_000,
  k: 1_000,
  jt: 1_000_000,
  juta: 1_000_000,
};

/**
 * Parse input cepat dari keypad/teks menjadi integer Rupiah. Mengembalikan null bila tidak valid.
 *   "15000" | "15.000" -> 15000      "15rb" | "15k" -> 15000
 *   "1,5jt" | "1.5jt" -> 1500000     "2juta" -> 2000000
 * Tanpa sufiks, titik hanya boleh sebagai pemisah ribuan ("1.250.000").
 */
export function parseAmount(input: string): number | null {
  const s = input
    .trim()
    .toLowerCase()
    .replace(/^rp\.?\s*/, '')
    .replace(/\s+/g, '');
  if (s === '') return null;

  let result: number | null = null;

  if (/^\d+$/.test(s) || /^\d{1,3}(\.\d{3})+$/.test(s)) {
    result = Number(s.replaceAll('.', ''));
  } else {
    const m = /^(\d+)(?:[.,](\d{1,3}))?(rb|ribu|k|jt|juta)$/.exec(s);
    if (!m) return null;
    const [, whole, frac = '', suffix = ''] = m;
    const mult = SUFFIX[suffix];
    if (mult === undefined) return null;
    // frac diskalakan ke 3 digit lalu dikali (mult/1000): selalu integer, tanpa float.
    result = Number(whole) * mult + Number(frac.padEnd(3, '0')) * (mult / 1000);
  }

  return Number.isSafeInteger(result) && result > 0 ? result : null;
}
