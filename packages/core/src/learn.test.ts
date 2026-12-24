import { describe, expect, it } from 'vitest';
import { learnCategory, type PastEntry } from './learn';
import { parseQuickEntry } from './quick';

const tx = (note: string, categoryId: string, kind: PastEntry['kind'] = 'expense'): PastEntry => ({
  note,
  categoryId,
  kind,
});
const all = () => true;

describe('learnCategory', () => {
  it('catatan yang sama: pilihan terakhir pengguna menang', () => {
    const past = [tx('Kopi Kenangan', 'hiburan'), tx('kopi kenangan', 'makan')];
    expect(learnCategory('kopi kenangan', past, all)).toMatchObject({
      categoryId: 'hiburan',
      exact: true,
    });
  });
  it('satu kata baru dipercaya setelah dua kali dan mayoritas', () => {
    expect(learnCategory('kopi susu', [tx('kopi pagi', 'jajan')], all)).toBeNull();
    const past = [tx('kopi pagi', 'jajan'), tx('kopi sore', 'jajan')];
    expect(learnCategory('kopi susu', past, all)).toMatchObject({
      categoryId: 'jajan',
      exact: false,
    });
    const mixed = [...past, tx('kopi bubuk', 'belanja'), tx('kopi sachet', 'belanja')];
    expect(learnCategory('kopi susu', mixed, all)).toBeNull();
  });
  it('kategori yang sudah dihapus dan kata umum tidak dipakai', () => {
    expect(learnCategory('kopi', [tx('kopi', 'x')], () => false)).toBeNull();
    expect(learnCategory('beli untuk', [tx('beli untuk', 'x')], all)).toBeNull();
  });
  it('catatan auto-catat dikenali dari nama tokonya', () => {
    const past = [tx('GoPay: KOPI KENANGAN (otomatis)', 'hiburan')];
    expect(learnCategory('kopi kenangan', past, all)?.categoryId).toBe('hiburan');
  });
});

describe('catat cepat memakai riwayat', () => {
  const cats = [
    { id: 'makan', name: 'Makan & Minum', kind: 'expense' as const },
    { id: 'hiburan', name: 'Hiburan', kind: 'expense' as const },
    { id: 'usaha', name: 'Usaha', kind: 'income' as const },
  ];
  const parse = (text: string, past: PastEntry[], forced?: 'income' | 'expense') =>
    parseQuickEntry(text, [], cats, forced, past);

  it('koreksi pengguna mengalahkan kamus kata kunci', () => {
    expect(parse('kopi 20rb', [])?.categoryId).toBe('makan');
    expect(parse('kopi 20rb', [tx('kopi', 'hiburan')])?.categoryId).toBe('hiburan');
  });
  it('nama kategori yang ditulis sendiri mengalahkan riwayat', () => {
    expect(parse('kopi hiburan 20rb', [tx('kopi hiburan', 'makan')])?.categoryId).toBe('hiburan');
  });
  it('catatan yang sama boleh mengubah jenis, kecuali jenisnya dipilih sendiri', () => {
    const past = [tx('warung', 'usaha', 'income')];
    expect(parse('warung 500rb', past)).toMatchObject({ kind: 'income', categoryId: 'usaha' });
    expect(parse('warung 500rb', past, 'expense')?.kind).toBe('expense');
  });
});
