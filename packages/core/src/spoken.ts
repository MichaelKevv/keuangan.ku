/**
 * Ucapan -> teks yang dimengerti catat cepat: "bensin dua puluh ribu" -> "bensin 20000". Pengenal suara
 * kadang menulis angka sebagai kata, kadang sebagai digit ("1 juta 500 ribu"); keduanya disatukan.
 */
const UNITS: Record<string, number> = Object.fromEntries(
  [
    'nol satu dua tiga empat lima enam tujuh delapan sembilan sepuluh sebelas',
    'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen',
  ].flatMap((s) => s.split(' ').map((w, i) => [w, i])),
);
const TENS: Record<string, number> = Object.fromEntries(
  'twenty thirty forty fifty sixty seventy eighty ninety'
    .split(' ')
    .map((w, i) => [w, 20 + i * 10]),
);
const SCALES: Record<string, number> = {
  ribu: 1e3,
  rb: 1e3,
  thousand: 1e3,
  juta: 1e6,
  jt: 1e6,
  million: 1e6,
};
const WHOLE: Record<string, [number, number]> = {
  seribu: [1, 1e3],
  sejuta: [1, 1e6],
};

function digits(w: string): number | null {
  if (/^\d{1,3}(\.\d{3})+$/.test(w)) return Number(w.replaceAll('.', ''));
  if (/^\d+([.,]\d{1,2})?$/.test(w)) return Number(w.replace(',', '.'));
  return null;
}

/** Baca satu bilangan mulai indeks `i`; null bila bukan bilangan bersatuan ratus/ribu/juta. */
function readNumber(
  words: readonly string[],
  start: number,
): { value: number; end: number } | null {
  let total = 0;
  /** Bagian yang belum dikali ribu/juta, dan satuan terakhirnya. */
  let part: number | null = null;
  let unit: number | null = null;
  let scaled = false;
  let i = start;
  for (; i < words.length; i++) {
    const w = words[i]!;
    const num = UNITS[w] ?? TENS[w] ?? digits(w);
    if (w in WHOLE) {
      const [n, scale] = WHOLE[w]!;
      if (unit !== null) break;
      total += n * scale;
      part = null;
      scaled = true;
    } else if (w in SCALES) {
      if (part === null && unit === null) break;
      total += ((part ?? 0) + (unit ?? 0)) * SCALES[w]!;
      part = unit = null;
      scaled = true;
    } else if (w === 'seratus') {
      if (unit !== null) break;
      part = (part ?? 0) + 100;
      scaled = true;
    } else if ((w === 'ratus' || w === 'hundred') && unit !== null) {
      part = (part ?? 0) + unit * 100;
      unit = null;
      scaled = true;
    } else if (w === 'puluh' && unit !== null) {
      part = (part ?? 0) + unit * 10;
      unit = null;
    } else if (w === 'belas' && unit !== null) {
      part = (part ?? 0) + unit + 10;
      unit = null;
    } else if (w === 'setengah' && (unit !== null || part !== null)) {
      unit = (unit ?? 0) + 0.5;
    } else if (num !== null && num !== undefined) {
      if (unit !== null && !(unit >= 20 && unit % 10 === 0 && num < 10)) break; // bilangan baru
      unit = (unit ?? 0) + num;
    } else break;
  }
  const value = Math.round(total + (part ?? 0) + (unit ?? 0));
  return scaled && value > 0 ? { value, end: i } : null;
}

export function spokenToQuick(text: string): string {
  const raw = text
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/\brp\.?\s*(?=\d)/gi, '')
    .replace(/\s+(rupiah|perak)\b/gi, '')
    .split(/\s+/);
  const words = raw.map((w) => w.toLowerCase().replace(/[,!?]+$/, ''));
  const out: string[] = [];
  for (let i = 0; i < words.length;) {
    const n = readNumber(words, i);
    if (n) {
      out.push(String(n.value));
      i = n.end;
    } else out.push(raw[i++]!);
  }
  return out.join(' ');
}
