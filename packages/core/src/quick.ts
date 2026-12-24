import { nameOf } from './i18n';
import { learnCategory, type PastEntry } from './learn';
import { parseAmount } from './money';

/**
 * Input teks cepat: "bensin 20rb bca", "gaji 5jt", "transfer 100rb bca ke tunai".
 * Murni dan di perangkat: tidak ada teks yang dikirim ke mana pun, tanpa AI. Pencocokan memakai
 * nama dompet/kategori milik pengguna (juga nama bawaan yang diterjemahkan) + kamus kata kunci
 * Indonesia dan Inggris untuk kategori bawaan; keduanya selalu aktif karena orang biasa mencampur.
 */

export interface QuickWallet {
  id: string;
  name: string;
}
export interface QuickCategory {
  id: string;
  name: string;
  kind: 'income' | 'expense';
}

export interface QuickEntry {
  amount: number;
  kind: 'income' | 'expense' | 'transfer';
  /** null = tidak disebut di teks (UI memakai dompet pilihan pengguna) */
  walletId: string | null;
  toWalletId: string | null;
  /** null = tidak ada yang cocok */
  categoryId: string | null;
  /** sisa teks setelah nominal dan nama dompet dibuang */
  note: string;
}

const SUFFIXES = new Set(['rb', 'ribu', 'k', 'jt', 'juta']);
const INCOME_WORDS = new Set([
  'gaji',
  'bonus',
  'thr',
  'terima',
  'diterima',
  'pemasukan',
  'untung',
  'omzet',
  'jualan',
  'cashback',
  'bunga',
  'dividen',
  'salary',
  'paycheck',
  'income',
  'received',
  'refund',
  'dividend',
  'dapat',
  'dapet',
  'dikasih',
  'komisi',
  'honor',
  'upah',
  'freelance',
  'jual',
  'terjual',
  'commission',
  'wage',
  'wages',
  'sold',
  'earned',
]);
/** Biasanya diterima, tetapi bisa juga diberikan ("uang saku anak"): kalah dari GIVING_WORDS. */
const INCOME_PHRASES = [
  'uang saku',
  'uang jajan',
  'uang bulanan',
  'uang masuk',
  'uang kembali',
  'kiriman',
  'pocket money',
  'allowance',
].map((p) => p.split(' '));
const GIVING_WORDS = new Set([
  'anak',
  'adik',
  'adek',
  'keponakan',
  'untuk',
  'buat',
  'kasih',
  'ngasih',
  'beri',
  'bayar',
  'beli',
  'for',
  'give',
  'gave',
  'pay',
  'kids',
]);
const TRANSFER_WORDS = new Set(['transfer', 'tf', 'pindah', 'pindahkan', 'move']);
const FROM_WORDS = new Set(['dari', 'from']);
const TO_WORDS = new Set(['ke', 'to']);

/** Kata kunci per nama kategori bawaan. Kategori buatan pengguna dicocokkan lewat namanya. */
const KEYWORDS: Record<string, string[]> = {
  'makan & minum': [
    'makan',
    'minum',
    'kopi',
    'bakso',
    'nasi',
    'sarapan',
    'lunch',
    'ayam',
    'warung',
    'jajan',
    'snack',
    'gofood',
    'grabfood',
    'mie',
    'es',
    'teh',
    'resto',
    'cafe',
    'food',
    'coffee',
    'breakfast',
    'dinner',
    'restaurant',
  ],
  transport: [
    'bensin',
    'parkir',
    'tol',
    'ojek',
    'gojek',
    'grab',
    'angkot',
    'krl',
    'busway',
    'bus',
    'kereta',
    'taksi',
    'tambal',
    'pertamax',
    'pertalite',
    'fuel',
    'petrol',
    'parking',
    'toll',
    'taxi',
    'train',
  ],
  belanja: [
    'belanja',
    'beli',
    'shopee',
    'tokopedia',
    'indomaret',
    'alfamart',
    'baju',
    'lazada',
    'shopping',
    'groceries',
    'buy',
    'clothes',
  ],
  tagihan: [
    'listrik',
    'pln',
    'pdam',
    'cicilan',
    'kredivo',
    'kos',
    'sewa',
    'bpjs',
    'tagihan',
    'electricity',
    'rent',
    'bill',
    'bills',
    'installment',
  ],
  'pulsa & internet': [
    'pulsa',
    'paket data',
    'internet',
    'wifi',
    'indihome',
    'kuota',
    'phone credit',
    'data plan',
  ],
  kesehatan: [
    'obat',
    'dokter',
    'apotek',
    'klinik',
    'vitamin',
    'medicine',
    'doctor',
    'pharmacy',
    'clinic',
  ],
  hiburan: [
    'nonton',
    'bioskop',
    'netflix',
    'game',
    'spotify',
    'konser',
    'movie',
    'cinema',
    'concert',
  ],
  pendidikan: [
    'sekolah',
    'kuliah',
    'buku',
    'kursus',
    'spp',
    'school',
    'tuition',
    'book',
    'books',
    'course',
  ],
  'zakat & donasi': ['zakat', 'infaq', 'sedekah', 'donasi', 'amal', 'donation', 'charity'],
  gaji: ['gaji', 'salary', 'paycheck'],
  bonus: ['bonus', 'thr'],
  usaha: ['jualan', 'omzet', 'usaha'],
};

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}.,&]/gu, '');
const words = (s: string) => s.trim().split(/\s+/).map(norm).filter(Boolean);
/** Nama tersimpan dan nama tampilannya ("Tunai" dan "Cash"): keduanya boleh diketik pengguna. */
const aliases = (x: { id: string; name: string }) => [...new Set([x.name, nameOf(x)])].map(words);

/** Posisi awal urutan kata `seq` di `tokens` pada indeks yang belum terpakai, atau -1. */
function findSeq(tokens: string[], used: boolean[], seq: string[]): number {
  if (seq.length === 0) return -1;
  for (let i = 0; i + seq.length <= tokens.length; i++) {
    if (seq.every((w, j) => tokens[i + j] === w && !used[i + j])) return i;
  }
  return -1;
}

interface AmountHit {
  index: number;
  length: number;
  value: number;
  strong: boolean;
}

function findAmount(tokens: string[]): AmountHit | null {
  const hits: AmountHit[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (!/\d/.test(t)) continue;
    const next = tokens[i + 1];
    // "20 rb" / "1,5 jt" ditulis terpisah
    if (next && SUFFIXES.has(next)) {
      const v = parseAmount(t + next);
      if (v !== null) {
        hits.push({ index: i, length: 2, value: v, strong: true });
        continue;
      }
    }
    const v = parseAmount(t);
    if (v !== null) {
      const strong = /[a-z]/.test(t) || t.startsWith('rp') || v >= 1000;
      hits.push({ index: i, length: 1, value: v, strong });
    }
  }
  // Angka kecil tanpa sufiks ("2 galon") hanya dipakai bila tidak ada kandidat lain.
  return hits.find((h) => h.strong) ?? hits[hits.length - 1] ?? null;
}

export function parseQuickEntry(
  text: string,
  wallets: readonly QuickWallet[],
  categories: readonly QuickCategory[],
  /** Jenis yang dipilih pengguna sendiri: mengalahkan tebakan dari kata. */
  forced?: 'income' | 'expense',
  /** Riwayat pengguna (terbaru dulu): pilihannya sendiri mengalahkan kamus kata kunci. */
  past: readonly PastEntry[] = [],
): QuickEntry | null {
  const raw = text.trim().split(/\s+/);
  const tokens = raw.map(norm);
  if (tokens.every((t) => t === '')) return null;
  const used = tokens.map((t) => t === '');

  const amt = findAmount(tokens);
  if (!amt) return null;
  for (let k = 0; k < amt.length; k++) used[amt.index + k] = true;

  // Dompet: nama terpanjang dulu agar "Tabungan BCA" menang atas "BCA".
  const byLength = wallets
    .flatMap((wallet) => aliases(wallet).map((seq) => ({ wallet, seq })))
    .sort((a, b) => b.seq.length - a.seq.length);
  const found: { wallet: QuickWallet; at: number; len: number }[] = [];
  const probe = [...used];
  for (const { wallet, seq } of byLength) {
    if (found.some((f) => f.wallet === wallet)) continue;
    const at = findSeq(tokens, probe, seq);
    if (at >= 0) {
      found.push({ wallet, at, len: seq.length });
      for (let k = 0; k < seq.length; k++) probe[at + k] = true;
    }
  }
  found.sort((a, b) => a.at - b.at);

  const isTransfer = !forced && tokens.some((t) => TRANSFER_WORDS.has(t)) && found.length >= 2;
  let walletId: string | null = null;
  let toWalletId: string | null = null;
  const consume = (f: { at: number; len: number }) => {
    for (let k = 0; k < f.len; k++) used[f.at + k] = true;
  };
  if (isTransfer) {
    let [from, to] = [found[0]!, found[1]!];
    // "dari X ke Y" ditulis terbalik: "ke Y dari X"
    if (TO_WORDS.has(tokens[from.at - 1]!) && FROM_WORDS.has(tokens[to.at - 1]!)) {
      [from, to] = [to, from];
    }
    walletId = from.wallet.id;
    toWalletId = to.wallet.id;
    consume(from);
    consume(to);
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]!;
      if (TRANSFER_WORDS.has(t) || FROM_WORDS.has(t) || TO_WORDS.has(t)) used[i] = true;
    }
  } else if (found[0]) {
    walletId = found[0].wallet.id;
    consume(found[0]);
  }

  let kind: QuickEntry['kind'] = 'expense';
  let categoryId: string | null = null;
  /** Nama kategorinya ditulis sendiri oleh pengguna. */
  let named = false;
  if (isTransfer) {
    kind = 'transfer';
  } else {
    const incomePhrase =
      INCOME_PHRASES.some((p) => findSeq(tokens, used, p) >= 0) &&
      !tokens.some((t) => GIVING_WORDS.has(t));
    const incomeWord =
      forced === 'income' || (!forced && (incomePhrase || tokens.some((t) => INCOME_WORDS.has(t))));
    // "uang jajan" memuat kata kunci Makan & Minum: frasa pemasukan tidak boleh jatuh ke pengeluaran.
    const order: ('income' | 'expense')[] = forced
      ? [forced]
      : incomePhrase
        ? ['income']
        : incomeWord
          ? ['income', 'expense']
          : ['expense', 'income'];
    outer: for (const k of order) {
      const pool = categories.filter((c) => c.kind === k);
      // 1) nama kategori persis (milik pengguna, termasuk yang dibuat sendiri)
      for (const c of pool) {
        if (aliases(c).some((seq) => findSeq(tokens, used, seq) >= 0)) {
          kind = k;
          categoryId = c.id;
          named = true;
          break outer;
        }
      }
      // 2) kamus kata kunci untuk kategori bawaan
      for (const c of pool) {
        const kws = KEYWORDS[c.name.toLowerCase()] ?? [];
        if (kws.some((kw) => findSeq(tokens, used, words(kw)) >= 0)) {
          kind = k;
          categoryId = c.id;
          break outer;
        }
      }
    }
    if (categoryId === null && incomeWord) kind = 'income';
  }

  const note = raw
    .filter((_, i) => !used[i])
    .join(' ')
    .trim();
  if (!isTransfer && !named && past.length) {
    const kindOf = new Map(categories.map((c) => [c.id, c.kind]));
    const hit = learnCategory(note, past, (id) => kindOf.has(id));
    // Satu kata yang mirip tidak boleh mengubah pengeluaran jadi pemasukan; catatan yang sama boleh.
    if (hit && (forced ? hit.kind === forced : hit.exact || hit.kind === kind)) {
      kind = hit.kind;
      categoryId = hit.categoryId;
    }
  }
  return { amount: amt.value, kind, walletId, toWalletId, categoryId, note };
}
