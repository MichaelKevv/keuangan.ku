/**
 * Mencari total di teks struk hasil OCR. Struk asli jarang terbaca sempurna ("T0TAL", "118.D00",
 * "54 ,000"), jadi labelnya dicocokkan longgar dan angkanya diperiksa silang: tunai dikurangi kembalian
 * harus sama dengan total. Bila tidak ada yang meyakinkan hasilnya null, bukan tebakan.
 * Contoh nyata di receipt.test.ts.
 */
type Label = 'grand' | 'total' | 'sub' | 'cash' | 'change' | 'card' | 'extra' | 'discount' | null;

interface Row {
  label: Label;
  /** Nominal paling kanan; null bila tidak ada. */
  amount: number | null;
  /** Baris yang isinya hanya nominal: pasangannya mungkin label di baris sebelah. */
  bare: boolean;
  /** "Total item 3", "Total qty": jumlah barang, bukan uang. */
  count: boolean;
}

// Huruf yang sering tertukar dengan angka, ke dua arah.
const TO_DIGIT: Record<string, string> = { O: '0', D: '0', Q: '0', I: '1', L: '1', S: '5', B: '8' };
const TO_LETTER: Record<string, string> = { 0: 'O', 1: 'I', 5: 'S', 8: 'B' };

/** Beda paling banyak satu huruf (ganti, hilang, atau lebih)? */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (s: string, from: number) => s.slice(from);
  return (
    rest(a, i + 1) === rest(b, i + 1) ||
    rest(a, i + 1) === rest(b, i) ||
    rest(a, i) === rest(b, i + 1)
  );
}

const wordsOf = (line: string): string[] =>
  line
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((w) => /[A-Z]/.test(w))
    .map((w) => w.replace(/[0158]/g, (d) => TO_LETTER[d]!));

function labelOf(words: readonly string[]): Label {
  const has = (...list: string[]) => words.some((w) => list.some((x) => near(w, x)));
  const exact = (...list: string[]) => words.some((w) => list.includes(w));
  const at = words.findIndex(
    (w) =>
      near(w, 'TOTAL') ||
      w.startsWith('TOTAL') ||
      /^[TIL].TA[LI]$/.test(w) ||
      (w === 'TL' && words.length === 1),
  );
  if (has('SUBTOTAL') || (at > 0 && /^SU.?$/.test(words[at - 1]!)) || exact('NET')) return 'sub';
  if (has('GRANDTOTAL') || (at > 0 && has('GRAND'))) return 'grand';
  // Sebelum kembalian: CHARGE hanya beda satu huruf dari CHANGE.
  if (has('SERVICE', 'PAJAK') || exact('CHARGE', 'TAX', 'PPN', 'PB', 'PBI')) return 'extra';
  if (words.some((w) => w.startsWith('KEMBA')) || has('KEMBALI', 'CHANGE') || exact('CG'))
    return 'change';
  if (words.some((w) => w.startsWith('GIFT'))) return 'discount';
  if (has('DISKON', 'DISCOUNT', 'POTONGAN', 'VOUCHER', 'COUPON', 'KUPON') || exact('DISC'))
    return 'discount';
  if (at >= 0) return 'total';
  if (
    words.some((w) => w.length > 4 && (near(w, 'TUNAI') || near(w, 'TENDERED'))) ||
    /^CASH.?$/.test(words[0] ?? '') ||
    exact('CASH', 'CASB', 'CASI', 'PAY', 'BAYAR')
  )
    return 'cash';
  if (has('DEBIT', 'KREDIT', 'CREDIT', 'GOPAY') || exact('EDC', 'QRIS', 'OVO', 'DANA', 'CARD')) {
    return 'card';
  }
  return has('TAGIHAN', 'JUMLAH') || exact('DUE') ? 'total' : null;
}

/** Semua nominal di satu baris, dari kiri ke kanan. */
export function amountsIn(line: string): number[] {
  const text = line
    .replace(/\b(rp\.?\s*)[il|](?=\d)/gi, '$11')
    .replace(/\b(?:rp|idr)\.?\s*/gi, ' ')
    .replace(/[„;](?=\s?\d{3})/g, ',')
    // "TOTAL 281 435": pemisahnya hilang.
    .replace(/([a-z]\W*\s\d{2,3}) (\d{3})$/i, '$1.$2')
    // "25. 000", "54 ,000": spasi di sekitar pemisah ribuan.
    .replace(/(\d)\s?([.,])\s?(?=[\dODQILSB]{3}(?![A-Z\d]))/gi, '$1$2');
  const out: number[] = [];
  const token =
    /(?<![A-Z\d.,])([\dODQILSB]{1,3}(?:[.,][\dODQILSB]{3})+|\d{4,8})(?:[.,]\d{2})?(?![A-Z\d]|[.,]\d|\s?%)/gi;
  for (const [, raw] of text.matchAll(token)) {
    const digits = raw!.toUpperCase().replace(/[A-Z]/g, (c) => TO_DIGIT[c]!);
    // Lebih banyak huruf daripada angka = kata, bukan nominal.
    if ((raw!.match(/\d/g)?.length ?? 0) * 2 < digits.replace(/\D/g, '').length) continue;
    const n = Number(digits.replace(/\D/g, ''));
    if (Number.isSafeInteger(n) && n > 0) out.push(n);
  }
  return out;
}

/** Cocokkah `n` dengan nominal yang hanya terbaca sebagian di ujung baris: "60.0" (60.000), "17,9?9"? */
function fitsPartly(line: string, n: number): boolean {
  const part = line.match(/(?:^|[^\d.,])(\d{1,3}[.,][\d?.,]*)\s*$/)?.[1]?.replace(/,/g, '.');
  if (!part || part.length < 4) return false;
  const full = String(n).replace(/\B(?=(\d{3})+$)/g, '.');
  return [...part].every((c, i) => c === full[i] || (c === '?' && /\d/.test(full[i] ?? '')));
}

function readRow(line: string): Row {
  const words = wordsOf(line);
  const amounts = amountsIn(line);
  let label = labelOf(words);
  // "Club Card -9,545": potongan harga, bukan pembayaran.
  if (/(?:^|\s)-\s?\d[\d.,]*\s*$/.test(line) && (label === null || label === 'card'))
    label = 'discount';
  const zero = label === 'change' && /(?:^|[\s:.])0(?:[.,]0+)?\s*$/.test(line);
  return {
    label,
    amount: amounts.at(-1) ?? (zero ? 0 : null),
    bare: amounts.length > 0 && !/[a-z]{3}/i.test(line),
    count: words.some((w) => /^(ITE.S?|QTY|PCS|DISKON|DISC)$/.test(w)),
  };
}

export function findTotal(lines: readonly string[]): number | null {
  // "Cash 50.000 Change 9.000" dalam satu baris dibaca sebagai dua baris.
  lines = lines.flatMap((l) => l.split(/(?<=\d{3}\s+)(?=(?:change|kembali))/i));
  const rows = lines.map(readRow);
  // Label dan nominalnya sering jatuh di dua baris: pasangkan dengan baris berikutnya yang hanya nominal.
  rows.forEach((r, i) => {
    const next = rows[i + 1];
    if (!r.label || r.count || r.amount !== null || !next?.bare || next.label) return;
    if (/\d{2}/.test(lines[i]!)) return;
    r.amount = next.amount;
    next.bare = false;
  });
  const seen = (n: number) => rows.filter((r) => r.amount === n && !r.label).length;
  const labelled = (label: Label) =>
    rows.findLast((r) => r.label === label && r.amount !== null)?.amount ?? null;
  /** Total yang nominalnya tercetak di atas labelnya. */
  const above = () => {
    const i = rows.findLastIndex((r) => r.label === 'total' && !r.count);
    const prev = rows[i - 1];
    return i > 0 && !/\d/.test(lines[i]!) && prev?.bare && !prev.label ? prev.amount : null;
  };

  const total = labelled('grand') ?? labelled('total') ?? above();
  const cash = labelled('cash');
  const change = labelled('change');
  const paid = cash !== null && change !== null && cash > change ? cash - change : null;
  const sub = labelled('sub');
  const extras = rows.reduce((n, r) => n + (r.label === 'extra' ? (r.amount ?? 0) : 0), 0);
  /** Subtotal + pajak + layanan; "TOTAL" pada sebagian struk masih sebelum pajak. */
  const sums = extras ? [sub, total].flatMap((n) => (n === null ? [] : [n + extras])) : [];

  // Dua hitungan yang sepakat lebih dipercaya daripada satu angka berlabel.
  if (paid !== null && (paid === total || sums.includes(paid))) return paid;
  if (total !== null && sub !== null && total === sub + extras) return total;
  if (total !== null) {
    if (seen(total)) return total;
    if (paid !== null && seen(paid)) return paid;
    // Total di atas uang tunai = salah satunya salah baca, kecuali sisanya dibayar kupon atau kartu.
    const split = rows.some((r) => r.label === 'discount' || r.label === 'card');
    return cash !== null && total > cash && !split ? null : total;
  }
  // Selisih yang ganjil dan tidak tertulis di mana pun berarti salah satu angkanya salah baca.
  if (paid !== null && paid % 100 === 0) return paid;
  const sum = sums.find((n) => seen(n) || n % 100 === 0);
  if (sum !== undefined) return sum;

  const card = labelled('card');
  // Total yang tercetak samar diterima bila angka lain di struk melengkapinya.
  const rest = [...sums, cash, card].filter((n) => n !== null);
  const faint = rest.find((n) =>
    rows.some((r, i) => /^(total|grand)$/.test(r.label ?? '') && fitsPartly(lines[i]!, n)),
  );
  if (faint !== undefined) return faint;
  if (card !== null) return card;
  // Tanpa pajak, layanan, atau diskon, subtotal = total.
  if (sub !== null) {
    return rows.some((r) => /^(extra|discount)$/.test(r.label ?? '') && r.amount) ? null : sub;
  }
  // Tanpa label sama sekali (mis. tangkapan layar pembayaran): nominal terbesar yang bertanda Rp.
  const marked = lines
    .filter((l, i) => /\b(rp|idr)/i.test(l) && rows[i]!.label === null)
    .flatMap(amountsIn);
  if (marked.length) return Math.max(...marked);
  // Ada label total tetapi nominalnya tidak terbaca: lebih baik kosong daripada menebak.
  if (rows.some((r) => r.label === 'total' && !r.count)) return null;
  // Tanpa label dan tanpa Rp: nominal terbesar, hanya bila tertulis lebih dari sekali.
  const twice = rows.flatMap((r) => (r.amount && seen(r.amount) > 1 ? [r.amount] : []));
  return twice.length ? Math.max(...twice) : null;
}
