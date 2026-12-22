import { MAX_IMPORT_ROWS, type ImportParse, type ImportRow } from './csvimport';
import { WIB_OFFSET_MINUTES } from './time';

/**
 * Impor tabel dengan kolom bebas (CSV/Excel dari aplikasi lain atau spreadsheet buatan sendiri):
 * pengguna memetakan kolom, lalu setiap baris diubah menjadi ImportRow. Murni, tanpa I/O.
 */

export interface ColumnMap {
  date: number | null;
  /** Satu kolom nominal (boleh bertanda: negatif = pengeluaran). */
  amount: number | null;
  /** Atau dua kolom terpisah: pemasukan dan pengeluaran. */
  income: number | null;
  expense: number | null;
  /** Kolom jenis ("Pemasukan", "Expense", "Debit", …). */
  kind: number | null;
  category: number | null;
  wallet: number | null;
  toWallet: number | null;
  note: number | null;
}

export interface MapOptions {
  /** Urutan tanggal untuk format 01/02/2026: dmy (Indonesia) atau mdy (AS). */
  dateOrder: 'dmy' | 'mdy';
  /** Arti nominal positif bila tidak ada kolom jenis. */
  positiveAs: 'expense' | 'income';
  /** Nama dompet bila kolom dompet tidak dipetakan atau kosong. */
  defaultWallet: string;
}

export const EMPTY_MAP: ColumnMap = {
  date: null,
  amount: null,
  income: null,
  expense: null,
  kind: null,
  category: null,
  wallet: null,
  toWallet: null,
  note: null,
};

const RULES: [keyof ColumnMap, RegExp][] = [
  ['toWallet', /(dompet tujuan|tujuan|ke dompet|to account|to wallet)/],
  ['kind', /^(jenis|tipe|type|kind|in\/out)$|income ?\/ ?expense|pemasukan ?\/ ?pengeluaran/],
  ['date', /(tanggal|tgl|date|waktu|time)/],
  ['income', /^(pemasukan|income|masuk|kredit|credit|cr)\b/],
  ['expense', /^(pengeluaran|expense|keluar|debit|debet|dr)\b/],
  ['amount', /(nominal|jumlah|amount|nilai|total|harga|^rp|\(rp\))/],
  ['category', /^(kategori|category)/],
  ['wallet', /(dompet|akun|account|wallet|rekening|sumber)/],
  ['note', /(catatan|keterangan|note|memo|deskripsi|description|uraian)/],
];

/** Tebak pemetaan dari baris judul; tiap kolom dipakai paling banyak untuk satu isian. */
export function guessMapping(header: readonly string[]): ColumnMap {
  const map: ColumnMap = { ...EMPTY_MAP };
  const used = new Set<number>();
  const names = header.map((h) => h.trim().toLowerCase());
  for (const [field, re] of RULES) {
    const i = names.findIndex((n, idx) => !used.has(idx) && n !== '' && re.test(n));
    if (i >= 0) {
      map[field] = i;
      used.add(i);
    }
  }
  // Dua kolom pemasukan/pengeluaran tanpa satu kolom nominal: pakai keduanya.
  if (map.amount !== null && map.income !== null && map.expense === null) map.income = null;
  return map;
}

/**
 * Nominal dari teks bebas: "Rp 1.250.000", "-50,000", "1,250,000.00", "(75.000)", "12000-".
 * Hasil integer Rupiah bertanda (dibulatkan); null bila bukan angka.
 */
export function parseMoney(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const negative = /^-|^\(.*\)$|-$/.test(s.replace(/\s/g, '').replace(/^rp\.?/i, ''));
  let num = s.replace(/[^\d.,]/g, '');
  if (!/\d/.test(num)) return null;
  const dot = num.lastIndexOf('.');
  const comma = num.lastIndexOf(',');
  let decimal: '.' | ',' | null = null;
  if (dot >= 0 && comma >= 0) decimal = dot > comma ? '.' : ',';
  else if (dot >= 0 || comma >= 0) {
    const sep = dot >= 0 ? '.' : ',';
    const parts = num.split(sep);
    // Satu pemisah dengan 3 digit sesudahnya = ribuan (1.250); selain itu desimal (12,5).
    decimal = parts.length === 2 && parts[1]!.length !== 3 ? sep : null;
  }
  const thousands = decimal === '.' ? ',' : decimal === ',' ? '.' : /[.,]/g;
  num = num.replaceAll(thousands, '');
  if (decimal) num = num.replace(decimal, '.');
  const value = Math.round(Number(num));
  if (!Number.isSafeInteger(value)) return null;
  return negative ? -value : value;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7,
  agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12,
}; // prettier-ignore

const OFFSET_MS = WIB_OFFSET_MINUTES * 60_000;

function wib(y: number, mo: number, d: number, h = 12, mi = 0, s = 0): number | null {
  if (y < 1970 || y > 2200) return null;
  const local = Date.UTC(y, mo - 1, d, h, mi, s);
  const back = new Date(local);
  if (back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || h > 23 || mi > 59) return null;
  return local - OFFSET_MS;
}

/**
 * Tanggal dari teks bebas, ditafsirkan sebagai waktu WIB; tanpa jam = 12:00 WIB.
 * Mendukung: 2026-12-22[ 10:30], 22/12/2026, 22-12-26, 22 Des 2026, ISO dengan zona, dan angka seri
 * Excel (45000 = hari sejak 1899-12-30, pecahan = jam).
 */
export function parseDateWib(raw: string, order: 'dmy' | 'mdy' = 'dmy'): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial < 25_569 || serial > 120_000) return null; // 1970..2228
    const days = Math.floor(serial);
    const frac = serial - days;
    const ms = Date.UTC(1899, 11, 30) + days * 86_400_000;
    const time = frac > 0 ? Math.round(frac * 86_400) * 1000 : 12 * 3_600_000;
    return ms + time - OFFSET_MS;
  }
  if (/\d[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(s)) {
    const ms = Date.parse(s.replace(' ', 'T'));
    return Number.isFinite(ms) ? ms : null;
  }
  const time = s.match(/(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*$/);
  const [h, mi, sec] = time ? [Number(time[1]), Number(time[2]), Number(time[3] ?? 0)] : [12, 0, 0];
  const datePart = time ? s.slice(0, time.index).trim().replace(/[T,]$/, '').trim() : s;
  let m = datePart.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return wib(Number(m[1]), Number(m[2]), Number(m[3]), h, mi, sec);
  m = datePart.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    const y = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const [d, mo] = order === 'dmy' ? [a, b] : [b, a];
    return wib(y, mo, d, h, mi, sec);
  }
  m = datePart.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})$/i);
  if (m && MONTHS[m[2]!.toLowerCase()]) {
    return wib(Number(m[3]), MONTHS[m[2]!.toLowerCase()]!, Number(m[1]), h, mi, sec);
  }
  m = datePart.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/i);
  if (m && MONTHS[m[1]!.toLowerCase()]) {
    return wib(Number(m[3]), MONTHS[m[1]!.toLowerCase()]!, Number(m[2]), h, mi, sec);
  }
  return null;
}

const KIND_WORDS: [RegExp, ImportRow['kind']][] = [
  [/^(transfer|tf|pindah|transfer\s?(in|out|masuk|keluar)?)$/, 'transfer'],
  [/^(pemasukan|masuk|income|in|kredit|credit|cr|\+|pendapatan|inc)$/, 'income'],
  [/^(pengeluaran|keluar|expense|expenses|out|debit|debet|db|dr|-|belanja|exp)$/, 'expense'],
];

export function parseKind(raw: string): ImportRow['kind'] | null {
  const s = raw.trim().toLowerCase();
  return KIND_WORDS.find(([re]) => re.test(s))?.[1] ?? null;
}

/** Sel terpangkas; awalan ' pelindung rumus (dari ekspor CSV kita) dibuang lagi. */
const cell = (row: readonly string[], i: number | null) => {
  const v = i === null ? '' : (row[i] ?? '').trim();
  return /^'[=+\-@]/.test(v) ? v.slice(1) : v;
};

/** Ubah tabel (baris pertama = judul) menjadi baris impor sesuai pemetaan. */
export function mapTableRows(
  table: readonly (readonly string[])[],
  map: ColumnMap,
  opts: MapOptions,
): ImportParse {
  if (map.date === null) return { rows: [], errors: ['Pilih kolom tanggal.'] };
  const twoColumns = map.income !== null || map.expense !== null;
  if (map.amount === null && !twoColumns) {
    return { rows: [], errors: ['Pilih kolom nominal (atau kolom pemasukan/pengeluaran).'] };
  }
  if (table.length - 1 > MAX_IMPORT_ROWS) {
    return { rows: [], errors: [`Terlalu banyak baris (maksimal ${MAX_IMPORT_ROWS}).`] };
  }
  const rows: ImportRow[] = [];
  const errors: string[] = [];
  for (let i = 1; i < table.length; i++) {
    const r = table[i]!;
    const at = i + 1;
    if (r.every((c) => c.trim() === '')) continue;
    const occurredAt = parseDateWib(cell(r, map.date), opts.dateOrder);
    if (occurredAt === null) {
      errors.push(`Baris ${at}: tanggal tidak dikenali ("${cell(r, map.date).slice(0, 20)}")`);
      continue;
    }
    let kind: ImportRow['kind'] | null = null;
    let amount: number | null = null;
    if (map.amount !== null) {
      const v = parseMoney(cell(r, map.amount));
      if (v !== null && v !== 0) {
        amount = Math.abs(v);
        kind = v < 0 ? 'expense' : opts.positiveAs;
      }
    } else {
      const inc = parseMoney(cell(r, map.income)) ?? 0;
      const exp = parseMoney(cell(r, map.expense)) ?? 0;
      if (exp !== 0) [kind, amount] = ['expense', Math.abs(exp)];
      else if (inc !== 0) [kind, amount] = ['income', Math.abs(inc)];
    }
    if (amount === null || kind === null) {
      errors.push(`Baris ${at}: nominal kosong atau tidak valid`);
      continue;
    }
    if (map.kind !== null && cell(r, map.kind) !== '') {
      const k = parseKind(cell(r, map.kind));
      if (!k) {
        errors.push(`Baris ${at}: jenis "${cell(r, map.kind).slice(0, 20)}" tidak dikenali`);
        continue;
      }
      kind = k;
    }
    const wallet = (cell(r, map.wallet) || opts.defaultWallet.trim()).slice(0, 60);
    if (!wallet) {
      errors.push(`Baris ${at}: dompet kosong`);
      continue;
    }
    const toWallet = cell(r, map.toWallet).slice(0, 60);
    if (kind === 'transfer' && (!toWallet || toWallet.toLowerCase() === wallet.toLowerCase())) {
      errors.push(`Baris ${at}: transfer butuh dompet tujuan yang berbeda`);
      continue;
    }
    rows.push({
      occurredAt,
      kind,
      amount,
      wallet,
      toWallet: kind === 'transfer' ? toWallet : '',
      category: kind === 'transfer' ? '' : cell(r, map.category).slice(0, 60),
      note: cell(r, map.note).slice(0, 500),
    });
  }
  return { rows, errors };
}
