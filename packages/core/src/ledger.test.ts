import { describe, expect, it } from 'vitest';
import {
  allocatePayment,
  debtBalance,
  debtTotals,
  goalProgress,
  groupDebts,
  personKey,
} from './ledger';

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

describe('utang per orang', () => {
  const d = (id: string, person: string, amount: number, at: number, direction = 'lend') => ({
    id,
    person,
    direction: direction as 'lend' | 'borrow',
    amount,
    note: '',
    occurredAt: at,
    deletedAt: null as number | null,
  });
  const p = (id: string, debtId: string, amount: number, at: number) => ({
    id,
    debtId,
    amount,
    note: '',
    paidAt: at,
    deletedAt: null as number | null,
  });

  it('personKey mengabaikan huruf besar/kecil dan spasi', () => {
    expect(personKey('  Faruq ')).toBe(personKey('faruq'));
    expect(personKey('Budi  Santoso')).toBe('budi santoso');
  });

  it('nama sama digabung per arah, dengan riwayat terbaru dulu', () => {
    const debts = [
      d('a', 'Faruq', 500_000, 1),
      d('b', 'faruq ', 1_000_000, 2),
      d('c', 'Faruq', 200_000, 3, 'borrow'),
      d('x', 'Faruq', 9, 4),
    ];
    debts[3]!.deletedAt = 5;
    const groups = groupDebts(debts, [p('p1', 'a', 300_000, 10)]);
    expect(groups).toHaveLength(2);
    const lend = groups.find((g) => g.direction === 'lend')!;
    expect(lend).toMatchObject({ person: 'faruq', total: 1_500_000, paid: 300_000 });
    expect(lend.remaining).toBe(1_200_000);
    expect(lend.events.map((e) => [e.type, e.id])).toEqual([
      ['payment', 'p1'],
      ['loan', 'b'],
      ['loan', 'a'],
    ]);
    expect(groups.find((g) => g.direction === 'borrow')!.remaining).toBe(200_000);
  });

  it('satu pembayaran yang dibagi ke beberapa pinjaman tampil sebagai satu baris riwayat', () => {
    const g = groupDebts(
      [d('a', 'F', 500, 1), d('b', 'F', 1000, 2)],
      [p('p1', 'a', 500, 9), p('p2', 'b', 200, 9), p('p3', 'b', 100, 12)],
    )[0]!;
    const pays = g.events.filter((e) => e.type === 'payment');
    expect(pays.map((e) => [e.amount, e.ids])).toEqual([
      [100, ['p3']],
      [700, ['p1', 'p2']],
    ]);
  });

  it('lunas semua ditaruh di belakang', () => {
    const groups = groupDebts(
      [d('a', 'Ani', 100, 1), d('b', 'Budi', 100, 2)],
      [p('p', 'b', 100, 3)],
    );
    expect(groups.map((g) => [g.person, g.settled])).toEqual([
      ['Ani', false],
      ['Budi', true],
    ]);
  });

  it('allocatePayment melunasi pinjaman tertua dulu', () => {
    const debts = [d('baru', 'F', 1_000_000, 2), d('lama', 'F', 500_000, 1)];
    expect(allocatePayment(debts, [], 700_000)).toEqual([
      { debtId: 'lama', amount: 500_000 },
      { debtId: 'baru', amount: 200_000 },
    ]);
    expect(allocatePayment(debts, [p('q', 'lama', 500_000, 3)], 100)).toEqual([
      { debtId: 'baru', amount: 100 },
    ]);
    expect(() => allocatePayment(debts, [], 1_500_001)).toThrow(/melebihi/);
    expect(() => allocatePayment(debts, [], 0)).toThrow(RangeError);
  });
});
