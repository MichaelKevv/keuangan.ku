import { describe, expect, it } from 'vitest';
import { budgetId, nextStamp } from './lww';

describe('nextStamp', () => {
  it('memakai jam, kecuali versi lama sudah lebih maju', () => {
    expect(nextStamp(10, 100)).toBe(100);
    expect(nextStamp(100, 100)).toBe(101);
    expect(nextStamp(500, 100)).toBe(501);
  });
});

describe('budgetId', () => {
  const cat = (n: number) => `01900000-0000-7000-8000-00010000000${n}`;
  it('tetap per bulan dan kategori, berbeda antar bulan, kategori, dan total', () => {
    const ids = [
      budgetId('2026-12', null),
      budgetId('2027-01', null),
      budgetId('2026-12', cat(1)),
      budgetId('2026-12', cat(2)),
      budgetId('2027-01', cat(1)),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    expect(budgetId('2026-12', cat(1))).toBe(ids[2]);
    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    expect(() => budgetId('2026-1', null)).toThrow(RangeError);
  });
});
