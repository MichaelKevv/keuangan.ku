import { CURRENCIES } from './currency';
import { BASE_CURRENCY, parseMoneyInput } from './money';
import { WIB_OFFSET_MINUTES } from './time';

/** Pembaca CSV murni + pengurai berkas ekspor transaksi (kebalikan dari transactionsToCsv). */

export const MAX_IMPORT_ROWS = 20_000;
export const MAX_IMPORT_CHARS = 5_000_000;

/**
 * Tebak pemisah kolom dari baris pertama: Excel berbahasa Indonesia menyimpan CSV dengan titik koma.
 */
export type Delimiter = ',' | ';' | '\t';
export function detectDelimiter(text: string): Delimiter {
  const nl = text.search(/\r|\n/);
  const line = nl < 0 ? text : text.slice(0, nl);
  const count = (ch: string) => line.split(ch).length - 1;
  const best = ([',', ';', '\t'] as const).reduce<Delimiter>(
    (a, b) => (count(b) > count(a) ? b : a),
    ',',
  );
  return count(best) > 0 ? best : ',';
}

/** Parser CSV (RFC 4180): kutip ganda, "" sebagai kutip, pemisah/baris baru dalam kutip, BOM, CRLF/LF. */
export function parseCsv(text: string, delimiter: Delimiter = ','): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let started = false; // ada isi di baris ini (membedakan baris kosong)
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') {
      quoted = true;
      started = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
      started = true;
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      if (started || cell !== '') {
        row.push(cell);
        rows.push(row);
      }
      row = [];
      cell = '';
      started = false;
    } else {
      cell += ch;
      started = true;
    }
  }
  if (started || cell !== '') {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export interface ImportRow {
  occurredAt: number;
  kind: 'income' | 'expense' | 'transfer';
  amount: number;
  wallet: string;
  toWallet: string;
  category: string;
  note: string;
  /** Mata uang dompet (kolom "Mata uang" ekspor); tidak ada = Rupiah. */
  currency?: string;
}

export interface ImportParse {
  rows: ImportRow[];
  /** Pesan per baris yang dilewati (nomor baris mengikuti berkas, header = baris 1). */
  errors: string[];
}

const HEADER = [
  'Tanggal (WIB)',
  'Jenis',
  'Nominal (Rp)',
  'Dompet',
  'Dompet tujuan',
  'Kategori',
  'Catatan',
];
const KINDS: Record<string, ImportRow['kind']> = {
  pemasukan: 'income',
  pengeluaran: 'expense',
  transfer: 'transfer',
};

/** Kebalikan csvText: awalan ' yang ditambahkan pada sel mirip rumus dibuang lagi. */
const unguard = (v: string) => (/^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v);

function parseWib(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  const ms = Date.UTC(y, mo - 1, d, h, mi) - WIB_OFFSET_MINUTES * 60_000;
  // Tolak tanggal yang "meluap" (31 Februari, jam 25).
  const back = new Date(ms + WIB_OFFSET_MINUTES * 60_000);
  if (back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || back.getUTCHours() !== h) {
    return null;
  }
  return ms;
}

/** Mengurai CSV hasil ekspor aplikasi ini. Baris yang tidak valid dilewati dengan pesan jelas. */
export function parseTransactionCsv(text: string): ImportParse {
  if (text.length > MAX_IMPORT_CHARS) {
    return { rows: [], errors: ['Berkas terlalu besar untuk diimpor.'] };
  }
  const table = parseCsv(text);
  const header = table[0]?.map((h) => h.trim());
  if (!header || HEADER.some((h, i) => header[i] !== h)) {
    return {
      rows: [],
      errors: [`Format tidak dikenali. Kolom harus: ${HEADER.join(', ')}.`],
    };
  }
  if (table.length - 1 > MAX_IMPORT_ROWS) {
    return { rows: [], errors: [`Terlalu banyak baris (maksimal ${MAX_IMPORT_ROWS}).`] };
  }
  const rows: ImportRow[] = [];
  const errors: string[] = [];
  for (let i = 1; i < table.length; i++) {
    const c = table[i]!;
    const at = i + 1;
    const occurredAt = parseWib(c[0] ?? '');
    const kind = KINDS[(c[1] ?? '').trim().toLowerCase()];
    const amountText = (c[2] ?? '').trim();
    // Kolom 8 (sejak ekspor multi-mata uang): non-Rupiah ditulis dengan titik desimal ("12.50").
    const currency = (c[7] ?? '').trim().toUpperCase() || BASE_CURRENCY;
    const amount =
      currency === BASE_CURRENCY
        ? /^\d{1,15}$/.test(amountText)
          ? Number(amountText)
          : NaN
        : (parseMoneyInput(amountText, currency) ?? NaN);
    const wallet = unguard((c[3] ?? '').trim());
    const toWallet = unguard((c[4] ?? '').trim());
    if (!CURRENCIES[currency]) errors.push(`Baris ${at}: mata uang tidak dikenal`);
    else if (occurredAt === null) errors.push(`Baris ${at}: tanggal tidak valid`);
    else if (!kind) errors.push(`Baris ${at}: jenis tidak dikenal`);
    else if (!Number.isSafeInteger(amount) || amount <= 0)
      errors.push(`Baris ${at}: nominal tidak valid`);
    else if (!wallet) errors.push(`Baris ${at}: dompet kosong`);
    else if (kind === 'transfer' && (!toWallet || toWallet === wallet)) {
      errors.push(`Baris ${at}: transfer butuh dompet tujuan yang berbeda`);
    } else {
      rows.push({
        occurredAt,
        kind,
        amount,
        wallet,
        toWallet: kind === 'transfer' ? toWallet : '',
        category: kind === 'transfer' ? '' : unguard((c[5] ?? '').trim()),
        note: unguard(c[6] ?? '').slice(0, 500),
        ...(currency === BASE_CURRENCY ? {} : { currency }),
      });
    }
  }
  return { rows, errors };
}
