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

/** Mata uang dasar: semua ringkasan, anggaran, dan laporan dihitung dalam mata uang ini saja. */
export const BASE_CURRENCY = 'IDR';

/** Sengaja tidak membaca CURRENCIES: tabel label tidak ikut terbawa ke JS awal Beranda. */
const ZERO_DECIMAL = new Set(['IDR', 'JPY', 'KRW']);
export const minorDigits = (currency: string): number => (ZERO_DECIMAL.has(currency) ? 0 : 2);

/** Transaksi/dompet dalam mata uang dasar? (data lama tanpa mata uang dianggap Rupiah) */
export const isBaseCurrency = (x: { currency?: string }): boolean =>
  x.currency === undefined || x.currency === BASE_CURRENCY;

/** Format nominal satuan terkecil: Rupiah "Rp 1.250.000", lainnya "USD 1.234,50" (gaya Indonesia). */
export function formatMoney(amount: number, currency: string = BASE_CURRENCY): string {
  if (currency === BASE_CURRENCY) return formatRupiah(amount);
  if (!Number.isSafeInteger(amount)) throw new RangeError('amount harus integer aman');
  const d = minorDigits(currency);
  const abs = Math.abs(amount);
  const scale = 10 ** d;
  const whole = Math.floor(abs / scale)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const frac = d > 0 ? ',' + String(abs % scale).padStart(d, '0') : '';
  return `${amount < 0 ? '-' : ''}${currency} ${whole}${frac}`;
}

/**
 * Nominal ketikan pengguna -> integer satuan terkecil. Rupiah memakai parseAmount ("15rb", "1,5jt");
 * mata uang lain menerima desimal: "12.50" / "12,50" -> 1250 sen; "1.234,5" -> 123450.
 * Pemisah terakhir yang diikuti 1..digits angka dianggap desimal, selainnya pemisah ribuan.
 */
export function parseMoneyInput(input: string, currency: string = BASE_CURRENCY): number | null {
  if (currency === BASE_CURRENCY) return parseAmount(input);
  const d = minorDigits(currency);
  const s = input
    .trim()
    .replace(/^[a-z]{3}\s*|^[$€£¥]\s*/i, '')
    .replace(/\s+/g, '');
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  const tail = last >= 0 ? s.slice(last + 1) : '';
  const isDecimal = last >= 0 && tail.length >= 1 && tail.length <= d;
  const wholeText = (isDecimal ? s.slice(0, last) : s).replace(/[.,]/g, '');
  if (!/^\d+$/.test(wholeText)) return null;
  const frac = isDecimal ? tail.padEnd(d, '0') : ''.padEnd(d, '0');
  const result = Number(wholeText) * 10 ** d + (d > 0 ? Number(frac) : 0);
  return Number.isSafeInteger(result) && result > 0 ? result : null;
}
