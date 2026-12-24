import { describe, expect, it } from 'vitest';
import { categoryTree, groupShares, rollup } from './categories';
import { budgetProgress, categoryBreakdown } from './report';

const cat = (id: string, parentId: string | null = null, over = {}) => ({
  id,
  kind: 'expense' as const,
  parentId,
  deletedAt: null as number | null,
  ...over,
});
const at = Date.parse('2026-12-10T05:00:00Z');
const tx = (categoryId: string | null, amount: number) => ({
  kind: 'expense' as const,
  amount,
  categoryId,
  deletedAt: null,
  occurredAt: at,
});

describe('subkategori', () => {
  const cats = [cat('kopi', 'makan'), cat('makan'), cat('bensin', 'hilang'), cat('resto', 'makan')];

  it('pohon: induk lalu anaknya; induk yang tidak ada = kategori utama', () => {
    expect(categoryTree(cats).map((t) => `${t.sub ? '-' : ''}${t.item.id}`)).toEqual([
      'makan',
      '-kopi',
      '-resto',
      'bensin',
    ]);
  });
  it('induk terhapus, beda jenis, atau bertingkat dua diabaikan', () => {
    expect(rollup([cat('a', 'b'), cat('b', null, { deletedAt: 1 })])('a')).toBe('a');
    expect(rollup([cat('a', 'b'), cat('b', null, { kind: 'income' })])('a')).toBe('a');
    expect(rollup([cat('a', 'b'), cat('b', 'c'), cat('c')])('a')).toBe('a');
    // Dua perangkat bisa saling menjadikan induk: jangan sampai keduanya hilang dari daftar.
    expect(categoryTree([cat('a', 'b'), cat('b', 'a')])).toHaveLength(2);
  });
  it('laporan digabung ke induk dengan rinciannya', () => {
    const rows = categoryBreakdown(
      [tx('kopi', 30), tx('makan', 50), tx('bensin', 60), tx(null, 10)],
      '2026-12',
      'expense',
    );
    const g = groupShares(rows, rollup(cats));
    expect(g.map((x) => [x.categoryId, x.total, x.children.length])).toEqual([
      ['makan', 80, 2],
      ['bensin', 60, 0],
      [null, 10, 0],
    ]);
    expect(g.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1);
  });
  it('anggaran induk menghitung subkategori sekali, total tidak berlipat', () => {
    const b = (id: string, categoryId: string | null) => ({
      id,
      categoryId,
      month: '2026-12',
      limit: 100,
      updatedAt: 1,
      deletedAt: null,
    });
    const p = budgetProgress(
      [b('1', 'makan'), b('2', 'kopi'), b('3', null)],
      [tx('kopi', 30), tx('makan', 50)],
      '2026-12',
      1,
      rollup(cats),
    );
    const spent = Object.fromEntries(p.byCategory.map((x) => [x.categoryId, x.spent]));
    expect(spent).toEqual({ makan: 80, kopi: 30 });
    expect(p.total?.spent).toBe(80);
  });
});
