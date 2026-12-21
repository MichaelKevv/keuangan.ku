import { describe, expect, it } from 'vitest';
import {
  budgetProgress,
  categoryBreakdown,
  dailyTotals,
  dayIndexInPeriod,
  daysLeftInPeriod,
  monthCompare,
  monthFeed,
  monthRange,
  monthSummary,
  periodDays,
  periodOf,
  periodRange,
  safeToSpend,
} from './index';

const at = (iso: string) => Date.parse(iso);

describe('periodRange / periodOf', () => {
  it('startDay=1 identik dengan bulan kalender', () => {
    for (const m of ['2026-02', '2026-12', '2028-02']) {
      expect(periodRange(m, 1)).toEqual(monthRange(m));
    }
    expect(periodOf(at('2026-12-31T23:59:00+07:00'), 1)).toBe('2026-12');
  });

  it('startDay=25: periode "2026-12" = 25 Nov .. 24 Des', () => {
    const r = periodRange('2026-12', 25);
    expect(r.start).toBe(at('2026-11-25T00:00:00+07:00'));
    expect(r.end).toBe(at('2026-12-25T00:00:00+07:00'));
    expect(periodDays('2026-12', 25)).toBe(30);
  });

  it('periode Januari melewati pergantian tahun', () => {
    const r = periodRange('2027-01', 25);
    expect(r.start).toBe(at('2026-12-25T00:00:00+07:00'));
    expect(r.end).toBe(at('2027-01-25T00:00:00+07:00'));
  });

  it('batas: sehari sebelum awal = periode ini, hari awal = periode berikutnya', () => {
    expect(periodOf(at('2026-12-24T23:59:59+07:00'), 25)).toBe('2026-12');
    expect(periodOf(at('2026-12-25T00:00:00+07:00'), 25)).toBe('2027-01');
    expect(periodOf(at('2026-12-31T12:00:00+07:00'), 25)).toBe('2027-01');
    expect(periodOf(at('2026-01-03T12:00:00+07:00'), 25)).toBe('2026-01');
  });

  it('periodOf konsisten dengan periodRange untuk semua hari dalam setahun lebih', () => {
    for (const d of [1, 2, 15, 25, 28]) {
      for (let day = 0; day < 400; day++) {
        const ms = at('2026-01-01T10:00:00+07:00') + day * 86_400_000;
        const { start, end } = periodRange(periodOf(ms, d), d);
        expect(ms >= start && ms < end).toBe(true);
      }
    }
  });

  it('periode berurutan tanpa celah atau tumpang tindih', () => {
    expect(periodRange('2026-11', 15).end).toBe(periodRange('2026-12', 15).start);
  });

  it('startDay tidak valid ditolak', () => {
    for (const bad of [0, 29, -1, 1.5, NaN]) {
      expect(() => periodRange('2026-12', bad)).toThrow(RangeError);
    }
  });
});

describe('hari dalam periode', () => {
  it('indeks hari dan sisa hari', () => {
    expect(dayIndexInPeriod(at('2026-11-25T08:00:00+07:00'), '2026-12', 25)).toBe(0);
    expect(dayIndexInPeriod(at('2026-12-24T23:00:00+07:00'), '2026-12', 25)).toBe(29);
    // 20 Des, periode berakhir 25 Des (eksklusif): 20,21,22,23,24 = 5 hari
    expect(daysLeftInPeriod(at('2026-12-20T09:00:00+07:00'), 25)).toBe(5);
    expect(daysLeftInPeriod(at('2026-12-24T23:00:00+07:00'), 25)).toBe(1);
    // default sama dengan perilaku lama: 21 Des -> 11 hari (21..31)
    expect(daysLeftInPeriod(at('2026-12-21T09:00:00+07:00'))).toBe(11);
  });
});

describe('fungsi laporan memakai startDay', () => {
  const e = (amount: number, iso: string) => ({
    kind: 'expense' as const,
    amount,
    walletId: 'w',
    toWalletId: null,
    categoryId: null,
    occurredAt: at(iso),
    deletedAt: null,
  });
  const txs = [
    e(100, '2026-11-24T10:00:00+07:00'), // periode Nov (25 Okt..24 Nov)
    e(200, '2026-11-25T10:00:00+07:00'), // periode Des (25 Nov..24 Des)
    e(300, '2026-12-24T10:00:00+07:00'), // periode Des
    e(400, '2026-12-25T10:00:00+07:00'), // periode Jan
  ];

  it('monthSummary / monthFeed / categoryBreakdown / budgetProgress', () => {
    expect(monthSummary(txs, '2026-12', 25).expense).toBe(500);
    expect(monthSummary(txs, '2026-12').expense).toBe(700); // kalender Des: 24 Des + 25 Des
    expect(monthFeed(txs, '2026-12', 'all', 25).map((t) => t.amount)).toEqual([300, 200]);
    expect(categoryBreakdown(txs, '2026-12', 'expense', 25)[0]!.total).toBe(500);
    const b = budgetProgress(
      [{ id: 'b', categoryId: null, month: '2026-12', limit: 1000, updatedAt: 1, deletedAt: null }],
      txs,
      '2026-12',
      25,
    );
    expect(b.total!.spent).toBe(500);
  });

  it('dailyTotals: panjang = hari periode, indeks dari awal periode', () => {
    const d = dailyTotals(txs, '2026-12', 'expense', 25);
    expect(d).toHaveLength(30);
    expect(d[0]).toBe(200); // 25 Nov
    expect(d[29]).toBe(300); // 24 Des
    expect(d.reduce((a, b) => a + b, 0)).toBe(500);
  });

  it('monthCompare dengan periode gajian', () => {
    const now = at('2026-12-10T12:00:00+07:00'); // hari ke-16 periode "2026-12" (25 Nov = hari 1)
    const r = monthCompare(txs, '2026-12', 'expense', now, 25);
    expect(r.throughDay).toBe(16);
    expect(r.currentTotal).toBe(200);
    // periode Nov (25 Okt..24 Nov): satu-satunya transaksi ada di hari ke-31, belum tercapai di hari ke-16
    expect(r.previousSameDay).toBe(0);
    expect(r.diff).toBe(200);
  });

  it('safeToSpend memakai sisa hari periode', () => {
    const s = safeToSpend(1000, 0, at('2026-12-20T09:00:00+07:00'), 25);
    expect(s.daysLeft).toBe(5);
    expect(s.perDay).toBe(200);
  });
});
