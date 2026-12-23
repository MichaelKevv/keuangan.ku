import { t as _ } from '@tl/core';
import { goalProgress, uuidv7 } from '@tl/core';
import { goalDepositSchema, goalSchema, type Goal, type GoalDeposit } from '@tl/shared';
import { db } from './db';
import { assertWithinLimit } from './plan';

export async function addGoal(input: Pick<Goal, 'name' | 'targetAmount'> & { icon?: string }) {
  assertWithinLimit('goals', await db.goals.filter((g) => g.deletedAt === null).count());
  const now = Date.now();
  const goal = goalSchema.parse({
    id: uuidv7(now),
    name: input.name,
    icon: input.icon ?? '🎯',
    targetAmount: input.targetAmount,
    updatedAt: now,
    deletedAt: null,
  });
  await db.goals.add(goal);
  return goal;
}

export async function updateGoal(
  id: string,
  patch: Partial<Pick<Goal, 'name' | 'icon' | 'targetAmount'>>,
): Promise<Goal> {
  const existing = await db.goals.get(id);
  if (!existing || existing.deletedAt !== null) throw new Error(_('Tujuan tidak ditemukan'));
  const next = goalSchema.parse({
    ...existing,
    ...patch,
    updatedAt: Math.max(Date.now(), existing.updatedAt + 1),
  });
  await db.goals.put(next);
  return next;
}

/** Setoran (positif) atau penarikan (negatif). Penarikan tidak boleh melebihi yang terkumpul. */
export async function addGoalDeposit(
  goalId: string,
  amount: number,
  note = '',
  at = Date.now(),
): Promise<GoalDeposit> {
  return db.transaction('rw', db.goals, db.goalDeposits, async () => {
    const goal = await db.goals.get(goalId);
    if (!goal || goal.deletedAt !== null) throw new Error(_('Tujuan tidak ditemukan'));
    const deposits = await db.goalDeposits.where('goalId').equals(goalId).toArray();
    const { saved } = goalProgress(goal, deposits);
    if (Number.isSafeInteger(amount) && saved + amount < 0) {
      throw new Error(_('Penarikan melebihi dana yang terkumpul'));
    }
    const now = Date.now();
    const deposit = goalDepositSchema.parse({
      id: uuidv7(now),
      goalId,
      amount,
      note: note.trim(),
      at,
      updatedAt: now,
      deletedAt: null,
    });
    await db.goalDeposits.add(deposit);
    return deposit;
  });
}

export async function deleteGoalDeposit(id: string): Promise<void> {
  const now = Date.now();
  await db.goalDeposits.update(id, { deletedAt: now, updatedAt: now });
}

export async function deleteGoal(id: string): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.goals, db.goalDeposits, async () => {
    await db.goals.update(id, { deletedAt: now, updatedAt: now });
    await db.goalDeposits
      .where('goalId')
      .equals(id)
      .filter((d) => d.deletedAt === null)
      .modify({ deletedAt: now, updatedAt: now });
  });
}
