import { describe, expect, it } from 'vitest';
import { debtBalance, debtTotals, goalProgress } from './ledger';

const debt = (
  id: string,
  amount: number,
  direction: 'lend' | 'borrow',
  deletedAt: number | null = null,
) => ({
  id,
  amount,
  direction,
  deletedAt,
});
const pay = (debtId: string, amount: number, deletedAt: number | null = null) => ({
  debtId,
  amount,
  deletedAt,
});

describe('debtBalance', () => {
  it('menjumlah pembayaran milik utang itu saja, mengabaikan yang terhapus', () => {
    const d = debt('a', 100_000, 'lend');
    const r = debtBalance(d, [
      pay('a', 30_000),
      pay('a', 20_000),
      pay('a', 99, 1),
      pay('b', 50_000),
    ]);
    expect(r).toEqual({ paid: 50_000, remaining: 50_000, settled: false });
  });
  it('lunas saat total bayar >= pokok; kelebihan tidak membuat sisa negatif', () => {
    const d = debt('a', 100_000, 'borrow');
    expect(debtBalance(d, [pay('a', 100_000)])).toMatchObject({ remaining: 0, settled: true });
    expect(debtBalance(d, [pay('a', 150_000)])).toMatchObject({ remaining: 0, settled: true });
  });
  it('tanpa pembayaran: sisa = pokok', () => {
    expect(debtBalance(debt('a', 5, 'lend'), [])).toEqual({
      paid: 0,
      remaining: 5,
      settled: false,
    });
  });
});

describe('debtTotals', () => {
  it('memisah piutang dan utang, memakai sisa, mengabaikan yang lunas/terhapus', () => {
    const debts = [
      debt('1', 100_000, 'lend'),
      debt('2', 50_000, 'borrow'),
      debt('3', 70_000, 'lend'), // lunas
      debt('4', 999, 'borrow', 5), // terhapus
    ];
    const payments = [pay('1', 40_000), pay('3', 70_000), pay('4', 1)];
    expect(debtTotals(debts, payments)).toEqual({ receivable: 60_000, payable: 50_000 });
  });
  it('kosong = nol', () => {
    expect(debtTotals([], [])).toEqual({ receivable: 0, payable: 0 });
  });
});

describe('goalProgress', () => {
  const goal = { id: 'g', targetAmount: 1_000_000 };
  const dep = (amount: number, goalId = 'g', deletedAt: number | null = null) => ({
    goalId,
    amount,
    deletedAt,
  });
  it('setoran dikurangi penarikan; milik tujuan lain dan yang terhapus diabaikan', () => {
    const r = goalProgress(goal, [dep(300_000), dep(-100_000), dep(999, 'x'), dep(500, 'g', 1)]);
    expect(r).toEqual({ saved: 200_000, remaining: 800_000, ratio: 0.2, done: false });
  });
  it('tidak pernah negatif; tercapai saat >= target; rasio dibatasi 1', () => {
    expect(goalProgress(goal, [dep(-5)]).saved).toBe(0);
    const done = goalProgress(goal, [dep(1_500_000)]);
    expect(done).toMatchObject({ done: true, ratio: 1, remaining: 0, saved: 1_500_000 });
  });
});
