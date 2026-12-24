/**
 * Membaca hasil OCR struk (teks mentah) menjadi total, tanggal, dan nama toko. OCR-nya sendiri
 * dijalankan di perangkat (ML Kit di Android); modul ini hanya menafsirkan teksnya. Hasilnya SARAN
 * yang harus dikonfirmasi pengguna, bukan data final.
 */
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

/** Satu baris teks hasil OCR beserta letaknya di foto (piksel). */
export interface OcrLine {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Kemiringan tulisan dalam derajat, searah jarum jam. */
  angle?: number;
}

/**
 * OCR membaca per blok, jadi "TOTAL" dan "45.000" di kolom kanan terpisah. Satukan kembali yang
 * sejajar menjadi satu baris, dari kiri ke kanan. Foto yang miring diluruskan dulu: di struk selebar
 * layar, miring 1,5 derajat saja sudah menggeser harga ke baris sebelahnya.
 */
export function receiptText(lines: readonly OcrLine[]): string {
  const rows: OcrLine[][] = [];
  const angles = lines.map((l) => l.angle ?? 0).sort((a, b) => a - b);
  const slope = Math.tan(((angles[angles.length >> 1] ?? 0) * Math.PI) / 180);
  const middle = (l: OcrLine) => (l.top + l.bottom) / 2 - ((l.left + l.right) / 2) * slope;
  for (const l of [...lines].sort((a, b) => middle(a) - middle(b))) {
    const row = rows.at(-1);
    const ref = row?.[0];
    const height = ref ? Math.min(ref.bottom - ref.top, l.bottom - l.top) : 0;
    if (row && ref && Math.abs(middle(l) - middle(ref)) < height / 2) row.push(l);
    else rows.push([l]);
  }
  return rows
    .map((r) =>
      r
        .sort((a, b) => a.left - b.left)
        .map((l) => l.text)
        .join(' '),
    )
    .join('\n');
}

export function parseReceipt(raw: string): ReceiptGuess {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const merchant = lines.find((l) => /[A-Za-z]{3}/.test(l) && !/\d{2}[/.-]\d{2}/.test(l)) ?? '';

  let total: number | null = null;
  for (const l of lines) {
    // Struk biasanya menaruh total terakhir di bagian bawah.
    if (TOTAL_LINE.test(l) && !NOT_TOTAL.test(l)) total = lineAmount(l) ?? total;
  }
  if (total === null) {
    const all = lines
      .filter((l) => !NOT_TOTAL.test(l) && /\b(rp|idr)/i.test(l))
      .map(lineAmount)
      .filter((a): a is number => a !== null);
    if (all.length) total = Math.max(...all);
  }
  return { merchant: merchant.slice(0, 60), total, date: extractDate(raw) };
}

/**
 * Nominal di ujung baris: "Rp 45.000", "TOTAL 45.000,00", dan "45,000" (banyak kasir minimarket
 * memakai koma sebagai pemisah ribuan).
 */
function lineAmount(line: string): number | null {
  // Huruf yang mirip angka di ujung nominal: "27.50O" -> "27.500".
  line = line.replace(/\d[\dOoIl.,]*$/, (s) => s.replace(/[Oo]/g, '0').replace(/[Il]/g, '1'));
  const m = /(\d{1,3}(?:[.,]\s?\d{3})+|\d{4,})(?:[.,]\d{1,2})?[\s,.-]*$/.exec(line);
  if (!m) return null;
  const n = Number(m[1]!.replace(/\D/g, ''));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
