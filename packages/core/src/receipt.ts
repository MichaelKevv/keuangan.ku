import { findTotal } from './receipttotal';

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

const medianOf = (list: readonly number[]): number =>
  [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;

/**
 * Arah tulisan di foto, dalam derajat. Diambil dari baris yang panjang: untuk potongan pendek ("5.000")
 * ML Kit sering melapor 0 walaupun fotonya miring. Foto yang terputar 90 atau 180 derajat (HP dipegang
 * datar di atas meja) dikenali dari arah terbanyak.
 */
function tiltOf(lines: readonly OcrLine[]): number {
  const long = lines.filter((l) => l.angle && l.text.length > 4);
  if (!long.length) return 0;
  const quarter = (l: OcrLine) => (((Math.round(l.angle! / 90) % 4) + 4) % 4) * 90;
  const votes = new Map<number, number>();
  for (const l of lines) {
    const q = l.angle === undefined ? 0 : quarter(l);
    votes.set(q, (votes.get(q) ?? 0) + l.text.length);
  }
  const base = [...votes].sort((a, b) => b[1] - a[1])[0]![0];
  const rest = long.filter((l) => quarter(l) === base);
  return base + medianOf(rest.map((l) => ((l.angle! - base + 540) % 360) - 180));
}

interface Placed {
  text: string;
  x: number;
  y: number;
  height: number;
}

function rotate(lines: readonly OcrLine[], degrees: number): Placed[] {
  const tilt = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  const sideways = Math.abs(sin) > Math.abs(cos);
  return lines.map((l) => {
    const [cx, cy] = [(l.left + l.right) / 2, (l.top + l.bottom) / 2];
    return {
      text: l.text,
      x: cx * cos + cy * sin,
      y: cy * cos - cx * sin,
      height: sideways ? l.right - l.left : l.bottom - l.top,
    };
  });
}

/** Seberapa pas nominal di kanan sejajar dengan tulisan di kirinya. */
function fit(placed: readonly Placed[]): number {
  const words = placed.filter((l) => /[a-z]{3}/i.test(l.text));
  let score = 0;
  for (const n of placed) {
    if (/[a-z]{3}/i.test(n.text) || !/\d{2}/.test(n.text)) continue;
    let best = 0;
    for (const w of words) {
      if (w.x >= n.x) continue;
      best = Math.max(best, 1 - Math.abs(w.y - n.y) / (Math.min(w.height, n.height) / 2));
    }
    score += best;
  }
  return score;
}

/**
 * Foto diluruskan. Struk yang melengkung atau difoto serong miringnya tidak sama di setiap baris, jadi
 * di sekitar arah tulisan dicari kemiringan yang paling mensejajarkan tulisan dengan nominalnya.
 */
function straighten(lines: readonly OcrLine[]): Placed[] {
  const tilt = tiltOf(lines);
  let best = rotate(lines, tilt);
  let top = fit(best) * 1.05;
  for (let step = 1; step <= 12; step++) {
    for (const d of [step / 4, -step / 4]) {
      const next = rotate(lines, tilt + d);
      const score = fit(next);
      if (score > top) [best, top] = [next, score];
    }
  }
  return best;
}

/**
 * OCR membaca per blok, jadi "TOTAL" dan "45.000" di kolom kanan terpisah. Satukan kembali yang
 * sejajar menjadi satu baris, dari kiri ke kanan. Foto yang miring diluruskan dulu: di struk selebar
 * layar, miring 1,5 derajat saja sudah menggeser harga ke baris sebelahnya.
 */
export function receiptText(lines: readonly OcrLine[]): string {
  const placed = straighten(lines);
  const rows: Placed[][] = [];
  for (const l of placed.sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1);
    const ref = row?.[0];
    if (row && ref && l.y - ref.y < Math.min(ref.height, l.height) / 2) row.push(l);
    else rows.push([l]);
  }
  return rows
    .map((r) =>
      r
        .sort((a, b) => a.x - b.x)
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

  return { merchant: merchant.slice(0, 60), total: findTotal(lines), date: extractDate(raw) };
}
