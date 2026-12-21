import type { Debt, DebtPayment, Goal, GoalDeposit } from '@tl/shared';

/** Logika murni utang-piutang dan tujuan tabungan. Sisa/terkumpul DIHITUNG dari baris-barisnya. */

type DebtLike = Pick<Debt, 'id' | 'amount' | 'direction' | 'deletedAt'>;
type PaymentLike = Pick<DebtPayment, 'debtId' | 'amount' | 'deletedAt'>;

export interface DebtBalance {
  paid: number;
  remaining: number;
  settled: boolean;
}

/** Kelebihan bayar tidak membuat sisa negatif. */
export function debtBalance(
  debt: Pick<Debt, 'id' | 'amount'>,
  payments: readonly PaymentLike[],
): DebtBalance {
  let paid = 0;
  for (const p of payments) if (p.deletedAt === null && p.debtId === debt.id) paid += p.amount;
  const remaining = Math.max(0, debt.amount - paid);
  return { paid, remaining, settled: remaining === 0 };
}

export interface DebtTotals {
  /** Total sisa piutang (orang lain berutang ke saya). */
  receivable: number;
  /** Total sisa utang (saya berutang ke orang lain). */
  payable: number;
}

/** Jumlah sisa yang belum lunas per arah; catatan terhapus tidak dihitung. */
export function debtTotals(
  debts: readonly DebtLike[],
  payments: readonly PaymentLike[],
): DebtTotals {
  const totals: DebtTotals = { receivable: 0, payable: 0 };
  for (const d of debts) {
    if (d.deletedAt !== null) continue;
    const { remaining } = debtBalance(d, payments);
    if (d.direction === 'lend') totals.receivable += remaining;
    else totals.payable += remaining;
  }
  return totals;
}

export interface GoalProgress {
  /** Terkumpul (setoran - penarikan), tidak pernah di bawah 0. */
  saved: number;
  remaining: number;
  /** 0..1 (dibatasi 1 saat melebihi target). */
  ratio: number;
  done: boolean;
}

export function goalProgress(
  goal: Pick<Goal, 'id' | 'targetAmount'>,
  deposits: readonly Pick<GoalDeposit, 'goalId' | 'amount' | 'deletedAt'>[],
): GoalProgress {
  let sum = 0;
  for (const d of deposits) if (d.deletedAt === null && d.goalId === goal.id) sum += d.amount;
  const saved = Math.max(0, sum);
  return {
    saved,
    remaining: Math.max(0, goal.targetAmount - saved),
    ratio: Math.min(1, saved / goal.targetAmount),
    done: saved >= goal.targetAmount,
  };
}
