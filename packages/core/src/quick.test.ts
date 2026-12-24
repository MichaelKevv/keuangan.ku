import { afterEach, describe, expect, it } from 'vitest';
import { SEED_ID_PREFIX, setDictionary } from './i18n';
import { parseQuickEntry } from './quick';

const wallets = [
  { id: 'w-tunai', name: 'Tunai' },
  { id: 'w-bca', name: 'BCA' },
  { id: 'w-tbca', name: 'Tabungan BCA' },
  { id: 'w-gopay', name: 'GoPay' },
];
const categories = [
  { id: 'c-makan', name: 'Makan & Minum', kind: 'expense' as const },
  { id: 'c-trans', name: 'Transport', kind: 'expense' as const },
  { id: 'c-belanja', name: 'Belanja', kind: 'expense' as const },
  { id: 'c-pulsa', name: 'Pulsa & Internet', kind: 'expense' as const },
  { id: 'c-tagihan', name: 'Tagihan', kind: 'expense' as const },
  { id: 'c-arisan', name: 'Arisan', kind: 'expense' as const },
  { id: 'c-lain-e', name: 'Lainnya', kind: 'expense' as const },
  { id: 'c-gaji', name: 'Gaji', kind: 'income' as const },
  { id: 'c-bonus', name: 'Bonus', kind: 'income' as const },
  { id: 'c-lain-i', name: 'Lainnya', kind: 'income' as const },
];
const parse = (t: string) => parseQuickEntry(t, wallets, categories);

describe('parseQuickEntry', () => {
  it('contoh utama: kategori dari kata kunci, dompet dari nama, sisa jadi catatan', () => {
    expect(parse('bensin 20rb bca')).toEqual({
      amount: 20_000,
      kind: 'expense',
      walletId: 'w-bca',
      toWalletId: null,
      categoryId: 'c-trans',
      note: 'bensin',
    });
  });

  it('urutan bebas dan huruf besar/kecil tidak berpengaruh', () => {
    const r = parse('BCA Parkir 2.000');
    expect(r).toMatchObject({
      amount: 2000,
      walletId: 'w-bca',
      categoryId: 'c-trans',
      note: 'Parkir',
    });
  });

  it('nominal: rb/ribu/k/jt/juta, pecahan, "Rp", dan sufiks terpisah', () => {
    expect(parse('kopi 15k')!.amount).toBe(15_000);
    expect(parse('kopi 1,5jt')!.amount).toBe(1_500_000);
    expect(parse('kopi Rp20.000')!.amount).toBe(20_000);
    expect(parse('kopi 20 rb')!.amount).toBe(20_000);
    expect(parse('kopi 2 juta')!.amount).toBe(2_000_000);
  });

  it('angka kecil tanpa sufiks bukan nominal bila ada nominal lain', () => {
    const r = parse('beli 2 galon 40rb');
    expect(r).toMatchObject({ amount: 40_000, categoryId: 'c-belanja', note: 'beli 2 galon' });
  });

  it('angka kecil sendirian tetap dipakai sebagai nominal', () => {
    expect(parse('permen 500')!.amount).toBe(500);
    expect(parse('permen 5')!.amount).toBe(5);
  });

  it('tanpa nominal atau teks kosong = null', () => {
    expect(parse('bensin')).toBeNull();
    expect(parse('   ')).toBeNull();
    expect(parse('')).toBeNull();
    expect(parse('0 rb')).toBeNull();
  });

  it('nama dompet multi-kata menang atas yang lebih pendek', () => {
    expect(parse('nabung 500rb tabungan bca')!.walletId).toBe('w-tbca');
    expect(parse('nabung 500rb bca')!.walletId).toBe('w-bca');
  });

  it('dompet tidak disebut = null (UI memakai pilihan pengguna)', () => {
    expect(parse('makan siang 25rb')).toMatchObject({ walletId: null, categoryId: 'c-makan' });
  });

  it('kata kunci multi-kata dan kategori buatan pengguna lewat namanya', () => {
    expect(parse('paket data 50rb')!.categoryId).toBe('c-pulsa');
    expect(parse('arisan rt 100rb')).toMatchObject({ categoryId: 'c-arisan', kind: 'expense' });
  });

  it('pemasukan: kata penanda mengubah jenis dan kategori', () => {
    expect(parse('gaji 5jt bca')).toMatchObject({
      kind: 'income',
      categoryId: 'c-gaji',
      walletId: 'w-bca',
      amount: 5_000_000,
    });
    expect(parse('thr 1jt')).toMatchObject({ kind: 'income', categoryId: 'c-bonus' });
  });

  it('uang saku/jajan/kiriman = pemasukan, kecuali jelas diberikan ke orang lain', () => {
    const kind = (t: string, f?: 'income' | 'expense') =>
      parseQuickEntry(t, wallets, categories, f)?.kind;
    expect(kind('Uang saku 50k bca')).toBe('income');
    expect(kind('uang jajan 20rb')).toBe('income');
    expect(kind('kiriman ibu 500rb')).toBe('income');
    expect(kind('dapat dari teman 50rb')).toBe('income');
    expect(kind('jual hp 1,5jt')).toBe('income');
    expect(kind('uang saku anak 50k')).toBe('expense');
    expect(kind('kasih uang saku 50k')).toBe('expense');
    expect(kind('jajan 20rb')).toBe('expense');
  });

  it('jenis yang dipilih pengguna mengalahkan tebakan, kategorinya ikut jenis itu', () => {
    const e = parseQuickEntry('bensin 20rb bca', wallets, categories, 'income')!;
    expect(e.kind).toBe('income');
    expect(categories.find((c) => c.id === e.categoryId)?.kind ?? 'income').toBe('income');
    expect(parseQuickEntry('gaji 5jt', wallets, categories, 'expense')?.kind).toBe('expense');
  });

  it('kata penanda pemasukan tanpa kategori cocok tetap pemasukan', () => {
    expect(parse('cashback 10rb')).toMatchObject({ kind: 'income', categoryId: null });
  });

  it('tidak ada yang cocok: pengeluaran tanpa kategori, seluruh teks jadi catatan', () => {
    expect(parse('xyz 10rb')).toMatchObject({ kind: 'expense', categoryId: null, note: 'xyz' });
  });

  it('transfer: dua dompet + kata transfer', () => {
    expect(parse('transfer 100rb bca ke tunai')).toEqual({
      amount: 100_000,
      kind: 'transfer',
      walletId: 'w-bca',
      toWalletId: 'w-tunai',
      categoryId: null,
      note: '',
    });
    expect(parse('tf 50rb dari tunai ke gopay')).toMatchObject({
      walletId: 'w-tunai',
      toWalletId: 'w-gopay',
    });
  });

  it('transfer ditulis terbalik: "ke Y dari X"', () => {
    expect(parse('transfer 100rb ke gopay dari bca')).toMatchObject({
      walletId: 'w-bca',
      toWalletId: 'w-gopay',
    });
  });

  it('kata "transfer" dengan hanya satu dompet = pengeluaran biasa', () => {
    const r = parse('transfer 100rb bca');
    expect(r).toMatchObject({ kind: 'expense', walletId: 'w-bca' });
    expect(r!.note).toBe('transfer');
  });

  it('nominal tidak dianggap bagian nama dompet/kategori', () => {
    expect(parse('bca 20rb')).toMatchObject({ amount: 20_000, walletId: 'w-bca', note: '' });
  });

  it('tidak crash pada karakter aneh', () => {
    expect(parse('!!! 20rb ???')).toMatchObject({ amount: 20_000 });
    expect(parse('😀 20rb')).toMatchObject({ amount: 20_000 });
  });
});

describe('parseQuickEntry bahasa Inggris', () => {
  afterEach(() => setDictionary('id', null));

  it('kata kunci Inggris berlaku di semua bahasa', () => {
    expect(parse('coffee 20k bca')).toMatchObject({ categoryId: 'c-makan', walletId: 'w-bca' });
    expect(parse('fuel 50k')).toMatchObject({ categoryId: 'c-trans', kind: 'expense' });
    expect(parse('salary 5000k')).toMatchObject({ categoryId: 'c-gaji', kind: 'income' });
    expect(parse('refund 10k')).toMatchObject({ categoryId: null, kind: 'income' });
  });

  it('transfer: from/to, termasuk urutan terbalik', () => {
    const want = { kind: 'transfer', walletId: 'w-bca', toWalletId: 'w-gopay', note: '' };
    expect(parse('transfer 100k from bca to gopay')).toMatchObject(want);
    expect(parse('move 100k to gopay from bca')).toMatchObject(want);
  });

  it('nama bawaan bisa diketik dalam bahasa tampilan maupun aslinya', () => {
    const cash = { id: `${SEED_ID_PREFIX}000000000000`, name: 'Tunai' };
    const other = {
      id: `${SEED_ID_PREFIX}000100000006`,
      name: 'Hiburan',
      kind: 'expense' as const,
    };
    const run = (t: string) => parseQuickEntry(t, [cash, wallets[1]!], [other]);
    expect(run('xyz 10k cash')!.walletId).toBeNull(); // bahasa Indonesia: "Cash" bukan nama dompet
    setDictionary('en', { 'seed|Tunai': 'Cash', 'seed|Hiburan': 'Entertainment' });
    expect(run('entertainment 10k cash')).toMatchObject({
      walletId: cash.id,
      categoryId: other.id,
    });
    expect(run('hiburan 10k tunai')).toMatchObject({ walletId: cash.id, categoryId: other.id });
    // Dua sebutan untuk dompet yang sama bukan transfer.
    expect(run('transfer 10k cash tunai')!.kind).toBe('expense');
  });
});
