import type { Category } from '@tl/shared';
import type { CategoryShare } from './report';

/** Subkategori: satu tingkat saja ("Makan & Minum" > "Kopi"), jenisnya sama dengan induknya. */
type Cat = Pick<Category, 'id' | 'kind' | 'deletedAt'> & { parentId?: string | null };

/** Fungsi id -> id induk (atau dirinya sendiri). Induk yang hilang/terhapus diabaikan. */
export function rollup(categories: readonly Cat[]): (id: string | null) => string | null {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return (id) => {
    const c = id ? byId.get(id) : undefined;
    const p = c?.parentId ? byId.get(c.parentId) : undefined;
    return p && p.deletedAt === null && p.kind === c!.kind && !p.parentId ? p.id : id;
  };
}

/** Urutan tampil: tiap induk diikuti subkategorinya. Urutan asal di dalam kelompok dipertahankan. */
export function categoryTree<T extends Cat>(categories: readonly T[]): { item: T; sub: boolean }[] {
  const up = rollup(categories);
  return categories
    .filter((c) => up(c.id) === c.id)
    .flatMap((c) => [
      { item: c, sub: false },
      ...categories
        .filter((s) => s.id !== c.id && up(s.id) === c.id)
        .map((s) => ({ item: s, sub: true })),
    ]);
}

export interface CategoryGroup extends CategoryShare {
  /** Rincian per subkategori; kosong bila kategori ini tidak dipecah pada bulan itu. */
  children: CategoryShare[];
}

/** Gabungkan rincian per kategori ke induknya, terbesar dulu. */
export function groupShares(
  rows: readonly CategoryShare[],
  up: (id: string | null) => string | null,
): CategoryGroup[] {
  const groups = new Map<string | null, CategoryGroup>();
  for (const r of rows) {
    const id = up(r.categoryId);
    const g = groups.get(id) ?? { categoryId: id, total: 0, share: 0, children: [] };
    g.total += r.total;
    g.share += r.share;
    g.children.push(r);
    groups.set(id, g);
  }
  return [...groups.values()]
    .map((g) =>
      g.children.every((c) => c.categoryId === g.categoryId) ? { ...g, children: [] } : g,
    )
    .sort((a, b) => b.total - a.total);
}
