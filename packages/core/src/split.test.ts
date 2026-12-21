import { describe, expect, it } from 'vitest';
import { splitBill, splitByShares, splitEqual } from './split';

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

describe('splitEqual', () => {
  it('membagi rata dan membagikan sisa satu-satu', () => {
    expect(splitEqual(100_000, 4)).toEqual([25_000, 25_000, 25_000, 25_000]);
    expect(splitEqual(100_000, 3)).toEqual([33_334, 33_333, 33_333]);
    expect(splitEqual(10, 3)).toEqual([4, 3, 3]);
  });
  it('jumlah selalu sama dengan total (sifat acak)', () => {
    for (let i = 0; i < 500; i++) {
      const total = 1 + Math.floor(Math.random() * 10_000_000);
      const n = 1 + Math.floor(Math.random() * 12);
      const parts = splitEqual(total, n);
      expect(sum(parts)).toBe(total);
      expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
    }
  });
  it('menolak masukan tidak valid', () => {
    expect(() => splitEqual(0, 2)).toThrow();
    expect(() => splitEqual(1.5, 2)).toThrow();
    expect(() => splitEqual(100, 0)).toThrow();
  });
});

describe('splitByShares', () => {
  it('sebanding bobot', () => {
    expect(splitByShares(100_000, [2, 1, 1])).toEqual([50_000, 25_000, 25_000]);
  });
  it('sisa memakai sisa terbesar, seri menurut urutan', () => {
    expect(splitByShares(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(splitByShares(10, [1, 2])).toEqual([3, 7]);
  });
  it('bobot 0 tidak pernah mendapat sisa', () => {
    expect(splitByShares(100, [0, 1, 1])).toEqual([0, 50, 50]);
    expect(splitByShares(101, [0, 1, 1])).toEqual([0, 51, 50]);
  });
  it('jumlah selalu sama dengan total (sifat acak) dan aman untuk angka besar', () => {
    for (let i = 0; i < 500; i++) {
      const total = 1 + Math.floor(Math.random() * 1e9);
      const shares = Array.from({ length: 1 + Math.floor(Math.random() * 8) }, () =>
        Math.floor(Math.random() * 5),
      );
      if (sum(shares) === 0) continue;
      expect(sum(splitByShares(total, shares))).toBe(total);
    }
    expect(sum(splitByShares(Number.MAX_SAFE_INTEGER, [1, 1, 1]))).toBe(Number.MAX_SAFE_INTEGER);
  });
  it('menolak bobot tidak valid', () => {
    expect(() => splitByShares(100, [])).toThrow();
    expect(() => splitByShares(100, [0, 0])).toThrow();
    expect(() => splitByShares(100, [-1, 2])).toThrow();
  });
});

describe('splitBill', () => {
  it('bagian saya + piutang teman = total', () => {
    const r = splitBill(250_000, [1, 1, 1]);
    expect(r.mine + sum(r.others)).toBe(250_000);
    expect(r.others).toHaveLength(2);
    expect(r.mine).toBe(83_334);
  });
});
