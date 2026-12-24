/**
 * Parser notifikasi bank/e-wallet (dijalankan DI PERANGKAT; teks notifikasi tidak pernah dikirim ke
 * server). Prinsip: lebih baik melewatkan notifikasi daripada mencatat data yang salah. Bila arah
 * (masuk/keluar) atau nominal tidak jelas, hasilnya null dan pengguna mencatat manual.
 *
 * Pola OVO, DANA, GoPay, ShopeePay, dan BRI diuji dengan contoh notifikasi asli yang dibagikan publik
 * (lihat notifparse.test.ts); BCA dan Mandiri masih dari format umum yang diketahui. Format bisa berubah:
 * tambahkan contoh nyata ke tesnya.
 */

export interface NotificationInput {
  /** Nama paket Android pengirim, mis. "com.bca". */
  packageName: string;
  title: string;
  text: string;
}

export interface ParsedNotification {
  kind: 'income' | 'expense';
  amount: number;
  /** Nama sumber (BCA, GoPay, ...) untuk mencocokkan dompet pengguna. */
  source: string;
  /** Pihak lawan transaksi bila terbaca. */
  counterparty: string;
  /**
   * Isi saldo e-wallet: uang pindah antar dompet sendiri, bukan pemasukan/pengeluaran. Dicatat sebagai
   * transfer bila dompet lawannya (`counterparty`) dikenali.
   */
  topUp: boolean;
  /** Kunci dedupe: notifikasi yang sama sering muncul dua kali. */
  fingerprint: string;
}

/** Paket yang dikenali -> nama sumber. Hanya notifikasi dari paket ini yang diproses. */
export const KNOWN_SOURCES: Record<string, string> = {
  'com.bca': 'BCA',
  'id.co.bca.mybca': 'BCA',
  'id.bmri.livin': 'Mandiri',
  'com.bankmandiri.mandirionline': 'Mandiri',
  'id.co.bri.brimo': 'BRI',
  'com.gojek.app': 'GoPay',
  'com.gojek.gopay': 'GoPay',
  'ovo.id': 'OVO',
  'id.dana': 'DANA',
  'com.shopee.id': 'ShopeePay',
};

/** Isi saldo dilihat dari bank = uang keluar, dari e-wallet = uang masuk. */
const BANKS = new Set(['BCA', 'Mandiri', 'BRI']);
const TOP_UP = /\b(top[ -]?up|isi saldo|ditambahkan ke (saldo )?(shopeepay|gopay|ovo|dana))\b/;
/** "telah dipotong … untuk biaya top up": pengeluaran, bukan isi saldo. */
const FEE = /\bdipotong\b.*\bbiaya\b/;

const INCOME = [
  /\b(transfer|dana|uang) masuk\b/,
  /\b(menerima|diterima|telah masuk|kredit)\b/,
  // "Budi mengirimkan dana sebesar …" (bukan "Kamu mengirim …")
  /^(?!.*\b(kamu|anda)\b.*\bmengirim).*\bmengirim(kan)?\b/,
];
const EXPENSE = [
  /\btransfer keluar\b/,
  /\btransfer\b[^.]*(\.\d+[^.]*)*\bberhasil\b/,
  /\b(kamu|anda)\b.*\bmengirim(kan)?\b/,
  /\b(pembayaran|pembelian|tarik tunai|debit|kirim uang|telah dikirim|bayar|membayar|terkirim|dipotong)\b/,
];
const IGNORE = ['otp', 'kode verifikasi', 'kode rahasia', 'promo', 'voucher', 'diskon', 'cashback'];

/** "Rp1.250.000", "Rp 1.250.000,00", "IDR 50.000" -> integer rupiah; null bila tidak ada. */
export function extractAmount(text: string): number | null {
  const m = /(?:rp|idr)\.?\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?/i.exec(text);
  if (!m) return null;
  const n = Number(m[1]!.replaceAll('.', ''));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const any = (hay: string, patterns: RegExp[]) => patterns.some((p) => p.test(hay));

function counterpartyOf(text: string): string {
  const m =
    /\b(?:ke|di|dari|kepada|untuk|melalui)\s+([A-Za-z0-9][A-Za-z0-9 .&'-]{1,40}?)(?=[.,;\n]|\s+(?:sebesar|senilai|pada|tgl|tanggal|dengan|berhasil|telah|rp|idr)\b|$)/i.exec(
      text,
    );
  return m ? m[1]!.trim() : '';
}

/** Lawan isi saldo: bank asal (dari sisi e-wallet) atau e-wallet tujuan (dari sisi bank). */
function topUpParty(text: string, fromBank: boolean): string {
  const m = fromBank
    ? /\b(?:top[ -]?up|isi saldo)\s+(?:saldo\s+|ke\s+)?([A-Za-z]+)/i.exec(text)
    : /\b(?:dari|melalui|via)\s+([A-Za-z][A-Za-z -]{1,40}?)(?=[.,;]|\s+(?:telah|berhasil|sebesar)\b|$)/i.exec(
        text,
      );
  return m ? m[1]!.trim() : '';
}

export function parseNotification(n: NotificationInput): ParsedNotification | null {
  const source = KNOWN_SOURCES[n.packageName];
  if (!source) return null;
  const text = `${n.title}. ${n.text}`.replace(/\s+/g, ' ').trim();
  const low = text.toLowerCase();
  if (IGNORE.some((w) => low.includes(w)) || /\b(gagal|dibatalkan)\b/.test(low)) return null;
  const amount = extractAmount(text);
  if (amount === null) return null;

  const bank = BANKS.has(source);
  const fee = FEE.test(low);
  const topUp = !fee && TOP_UP.test(low);
  let kind: ParsedNotification['kind'];
  if (topUp) kind = bank ? 'expense' : 'income';
  else {
    const inc = !fee && any(low, INCOME);
    const exp = any(low, EXPENSE);
    // "Pembayaran diterima" memuat dua petunjuk; penerimaannya yang menentukan.
    const received = /\bpembayaran (telah )?(diterima|masuk)\b/.test(low);
    if (inc === exp && !received) return null; // tidak ada petunjuk, atau saling bertentangan
    kind = inc ? 'income' : 'expense';
  }
  const counterparty = topUp ? topUpParty(text, bank) : fee ? '' : counterpartyOf(n.text);
  return {
    kind,
    amount,
    source,
    counterparty,
    topUp,
    fingerprint: `${source}|${kind}|${amount}|${counterparty.toLowerCase()}`,
  };
}
