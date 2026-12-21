/**
 * Membaca hasil OCR struk (teks mentah) menjadi total, tanggal, dan nama toko. OCR-nya sendiri
 * dijalankan di perangkat (ML Kit di Android); modul ini hanya menafsirkan teksnya. Hasilnya SARAN
 * yang harus dikonfirmasi pengguna, bukan data final.
 */
import { extractAmount } from './notifparse';

export interface ReceiptGuess {
  merchant: string;
  /** Integer rupiah, null bila tidak yakin. */
  total: number | null;
  /** "YYYY-MM-DD" (tanggal kalender di struk), null bila tidak terbaca. */
  date: string | null;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  mei: 5,
  may: 5,
  jun: 6,
  jul: 7,
  agu: 8,
  agt: 8,
  aug: 8,
  sep: 9,
  okt: 10,
  oct: 10,
  nov: 11,
  des: 12,
  dec: 12,
};

const pad = (n: number) => String(n).padStart(2, '0');
const valid = (y: number, m: number, d: number) => {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
};

export function extractDate(text: string): string | null {
  let m = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/.exec(text);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    if (valid(y, mo, d)) return `${y}-${pad(mo)}-${pad(d)}`;
  }
  m = /\b(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{4})\b/.exec(text);
  if (m) {
    const mo = MONTHS[m[2]!.toLowerCase()];
    if (mo && valid(Number(m[3]), mo, Number(m[1]))) {
      return `${m[3]}-${pad(mo)}-${pad(Number(m[1]))}`;
    }
  }
  return null;
}

const TOTAL_LINE = /\b(grand\s*total|total\s*(?:bayar|belanja|tagihan)?|jumlah|tagihan)\b/i;
const NOT_TOTAL = /\b(sub\s*-?\s*total|kembali|kembalian|tunai|cash|ppn|pajak|diskon)\b/i;

export function parseReceipt(raw: string): ReceiptGuess {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const merchant = lines.find((l) => /[A-Za-z]{3}/.test(l) && !/\d{2}[/.-]\d{2}/.test(l)) ?? '';

  let total: number | null = null;
  for (const l of lines) {
    if (TOTAL_LINE.test(l) && !NOT_TOTAL.test(l)) {
      const a = extractAmount(l) ?? bareAmount(l);
      if (a !== null) total = a; // struk biasanya menaruh total terakhir di bagian bawah
    }
  }
  if (total === null) {
    const all = lines.map((l) => extractAmount(l)).filter((a): a is number => a !== null);
    if (all.length) total = Math.max(...all);
  }
  return { merchant: merchant.slice(0, 60), total, date: extractDate(raw) };
}

/** Angka tanpa "Rp" di baris total (struk sering menulis "TOTAL   45.000"). */
function bareAmount(line: string): number | null {
  const m = /(\d{1,3}(?:\.\d{3})+|\d{4,})(?:,\d{1,2})?\s*$/.exec(line);
  if (!m) return null;
  const n = Number(m[1]!.replaceAll('.', ''));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
