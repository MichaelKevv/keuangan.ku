import { describe, expect, it } from 'vitest';
import type { Debt, DebtPayment } from '@tl/shared';
import { walletBalance } from './balance';
import { debtMoves } from './debtmoves';

const A = 'dompet-a';
const B = 'dompet-b';
const debt = (id: string, d: Partial<Debt>): Debt => ({
  id,
  person: 'Arjuna',
  direction: 'borrow',
  amount: 150_000,
  note: '',
  occurredAt: 1,
  walletId: A,
  updatedAt: 1,
  deletedAt: null,
  ...d,
});
const pay = (id: string, debtId: string, p: Partial<DebtPayment>): DebtPayment => ({
  id,
  debtId,
  amount: 50_000,
  note: '',
  paidAt: 2,
  walletId: A,
  updatedAt: 1,
  deletedAt: null,
  ...p,
});
const saldo = (id: string, debts: Debt[], payments: DebtPayment[] = []) =>
  walletBalance({ id, openingBalance: 1_000_000 }, [], debtMoves(debts, payments));

describe('debtMoves', () => {
  it('meminjam menambah saldo, membayar menguranginya', () => {
    const d = debt('1', {});
    expect(saldo(A, [d])).toBe(1_150_000);
    expect(saldo(A, [d], [pay('p', '1', {})])).toBe(1_100_000);
  });
  it('meminjamkan mengurangi saldo, menerima pelunasan menambahnya', () => {
    const d = debt('1', { direction: 'lend' });
    expect(saldo(A, [d])).toBe(850_000);
    expect(saldo(A, [d], [pay('p', '1', { amount: 150_000 })])).toBe(1_000_000);
  });
  it('dibayar lewat dompet lain hanya mengubah dompet itu', () => {
    const d = debt('1', {});
    const p = [pay('p', '1', { walletId: B })];
    expect(saldo(A, [d], p)).toBe(1_150_000);
    expect(saldo(B, [d], p)).toBe(950_000);
  });
  it('tanpa dompet, catatan lama, dan yang terhapus tidak mengubah saldo', () => {
    const list = [
      debt('1', { walletId: null }),
      debt('2', { walletId: undefined }),
      debt('3', { deletedAt: 5 }),
    ];
    expect(debtMoves(list, [pay('p', '3', {})])).toEqual([]);
  });
  it('satu pembayaran yang dibagi ke dua pinjaman tampil sekali dengan jumlah utuh', () => {
    const list = [debt('1', {}), debt('2', { occurredAt: 2 })];
    const moves = debtMoves(list, [pay('p', '1', {}), pay('q', '2', { amount: 20_000 })]);
    expect(moves.map((m) => [m.debt.title, m.debt.delta])).toEqual([
      ['Bayar utang ke Arjuna', -70_000],
      ['Pinjam dari Arjuna', 150_000],
      ['Pinjam dari Arjuna', 150_000],
    ]);
  });
  it('berjenis transfer, jadi tidak terhitung pemasukan atau pengeluaran', () => {
    expect(debtMoves([debt('1', {})], [])[0]!.kind).toBe('transfer');
  });
});
