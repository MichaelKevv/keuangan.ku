/**
 * Parser notifikasi bank/e-wallet (dijalankan DI PERANGKAT; teks notifikasi tidak pernah dikirim ke
 * server). Prinsip: lebih baik melewatkan notifikasi daripada mencatat data yang salah. Bila arah
 * (masuk/keluar) atau nominal tidak jelas, hasilnya null dan pengguna mencatat manual.
 *
 * CATATAN: pola kata di bawah ditulis dari format umum yang diketahui, BELUM diverifikasi terhadap
 * notifikasi asli tiap aplikasi (format bisa berubah). Tambahkan contoh nyata ke notifparse.test.ts
 * sebelum mengandalkannya.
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

const INCOME = [
  'transfer masuk',
  'dana masuk',
  'uang masuk',
  'menerima',
  'diterima',
  'telah masuk',
  'kredit',
  'isi saldo berhasil',
];
const EXPENSE = [
  'transfer keluar',
  'transfer berhasil',
  'pembayaran berhasil',
  'berhasil membayar',
  'pembayaran ke',
  'pembelian',
  'tarik tunai',
  'debit',
  'kirim uang',
  'telah dikirim',
  'bayar',
];
const IGNORE = ['otp', 'kode verifikasi', 'kode rahasia', 'promo', 'voucher', 'diskon', 'cashback'];

/** "Rp1.250.000", "Rp 1.250.000,00", "IDR 50.000" -> integer rupiah; null bila tidak ada. */
export function extractAmount(text: string): number | null {
  const m = /(?:rp|idr)\.?\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?/i.exec(text);
  if (!m) return null;
  const n = Number(m[1]!.replaceAll('.', ''));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const has = (hay: string, words: string[]) => words.some((w) => hay.includes(w));

function counterpartyOf(text: string): string {
  const m =
    /\b(?:ke|di|dari|kepada)\s+([A-Za-z0-9][A-Za-z0-9 .&'-]{1,40}?)(?=[.,;\n]|\s+(?:sebesar|senilai|pada|tgl|tanggal|dengan|rp|idr)\b|$)/i.exec(
      text,
    );
  return m ? m[1]!.trim() : '';
}

export function parseNotification(n: NotificationInput): ParsedNotification | null {
  const source = KNOWN_SOURCES[n.packageName];
  if (!source) return null;
  const text = `${n.title}. ${n.text}`.replace(/\s+/g, ' ').trim();
  const low = text.toLowerCase();
  if (has(low, IGNORE)) return null;
  const amount = extractAmount(text);
  if (amount === null) return null;

  const inc = has(low, INCOME);
  const exp = has(low, EXPENSE);
  if (inc === exp) return null; // tidak ada petunjuk, atau saling bertentangan
  const kind = inc ? 'income' : 'expense';
  return {
    kind,
    amount,
    source,
    counterparty: counterpartyOf(text),
    fingerprint: `${source}|${kind}|${amount}|${counterpartyOf(text).toLowerCase()}`,
  };
}
