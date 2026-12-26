import { BASE_CURRENCY, formatRupiah, minorDigits, parseMoneyInput } from './money';

// Modul terpisah dari money.ts agar tabel label dan format ekspor hanya dimuat oleh halaman
// yang memakainya (Dompet, impor/ekspor), bukan ikut JS awal Beranda.

/** Mata uang yang bisa dipilih untuk dompet; `digits` = jumlah desimal satuan terkecil (ISO 4217). */
export const CURRENCIES: Readonly<Record<string, { label: string; digits: number }>> = {
  IDR: { label: 'Rupiah (IDR)', digits: 0 },
  USD: { label: 'Dolar AS (USD)', digits: 2 },
  SGD: { label: 'Dolar Singapura (SGD)', digits: 2 },
  MYR: { label: 'Ringgit Malaysia (MYR)', digits: 2 },
  EUR: { label: 'Euro (EUR)', digits: 2 },
  JPY: { label: 'Yen Jepang (JPY)', digits: 0 },
  SAR: { label: 'Riyal Saudi (SAR)', digits: 2 },
  AUD: { label: 'Dolar Australia (AUD)', digits: 2 },
  CNY: { label: 'Yuan Tiongkok (CNY)', digits: 2 },
  KRW: { label: 'Won Korea (KRW)', digits: 0 },
  THB: { label: 'Baht Thailand (THB)', digits: 2 },
  GBP: { label: 'Pound Inggris (GBP)', digits: 2 },
  HKD: { label: 'Dolar Hong Kong (HKD)', digits: 2 },
};

/** Nominal untuk ekspor (mudah dibaca mesin): Rupiah "1250000", lainnya titik desimal "12.50". */
export function plainAmount(amount: number, currency: string = BASE_CURRENCY): string {
  const d = currency === BASE_CURRENCY ? 0 : minorDigits(currency);
  if (d === 0) return String(amount);
  const abs = Math.abs(amount);
  const scale = 10 ** d;
  return `${amount < 0 ? '-' : ''}${Math.floor(abs / scale)}.${String(abs % scale).padStart(d, '0')}`;
}

/** Nominal untuk mengisi kolom ubah: Rupiah "1.250.000", mata uang berdesimal "12.50". */
export const editableAmount = (amount: number, currency: string = BASE_CURRENCY): string =>
  minorDigits(currency) === 0
    ? formatRupiah(amount).replace('Rp ', '')
    : plainAmount(amount, currency);

/** Saldo dompet yang diketik: seperti `parseMoneyInput`, tetapi boleh 0 dan boleh minus. */
export function parseBalance(input: string, currency: string = BASE_CURRENCY): number | null {
  const text = input.trim();
  const minus = /^[-−]/.test(text);
  const body = text.replace(/^[-−]\s*/, '');
  if (/^0+(?:[.,]0+)?$/.test(body)) return 0;
  const n = parseMoneyInput(body, currency);
  return n !== null && minus ? -n : n;
}
