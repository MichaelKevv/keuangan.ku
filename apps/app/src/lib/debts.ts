import { debtBalance, uuidv7 } from '@tl/core';
import { debtPaymentSchema, debtSchema, type Debt, type DebtPayment } from '@tl/shared';
import { db } from './db';

type DebtInput = Pick<Debt, 'person' | 'direction' | 'amount'> &
  Partial<Pick<Debt, 'note' | 'occurredAt'>>;

export async function addDebt(input: DebtInput): Promise<Debt> {
  const now = Date.now();
  const debt = debtSchema.parse({
    id: uuidv7(now),
    person: input.person,
    direction: input.direction,
    amount: input.amount,
    note: (input.note ?? '').trim(),
    occurredAt: input.occurredAt ?? now,
    updatedAt: now,
    deletedAt: null,
  });
  await db.debts.add(debt);
  return debt;
}

/** Catat pembayaran/cicilan. Ditolak bila melebihi sisa, supaya total tidak melampaui pokok. */
export async function addDebtPayment(
  debtId: string,
  amount: number,
  note = '',
  paidAt = Date.now(),
): Promise<DebtPayment> {
  return db.transaction('rw', db.debts, db.debtPayments, async () => {
    const debt = await db.debts.get(debtId);
    if (!debt || debt.deletedAt !== null) throw new Error('Catatan utang tidak ditemukan');
    const payments = await db.debtPayments.where('debtId').equals(debtId).toArray();
    const { remaining } = debtBalance(debt, payments);
    if (Number.isSafeInteger(amount) && amount > remaining) {
      throw new Error('Pembayaran melebihi sisa yang harus dibayar');
    }
    const now = Date.now();
    const payment = debtPaymentSchema.parse({
      id: uuidv7(now),
      debtId,
      amount,
      note: note.trim(),
      paidAt,
      updatedAt: now,
      deletedAt: null,
    });
    await db.debtPayments.add(payment);
    return payment;
  });
}

export async function deleteDebtPayment(id: string): Promise<void> {
  const now = Date.now();
  await db.debtPayments.update(id, { deletedAt: now, updatedAt: now });
}

/** Hapus catatan utang beserta seluruh pembayarannya (soft delete agar ikut tersinkron). */
export async function deleteDebt(id: string): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.debts, db.debtPayments, async () => {
    await db.debts.update(id, { deletedAt: now, updatedAt: now });
    await db.debtPayments
      .where('debtId')
      .equals(id)
      .filter((p) => p.deletedAt === null)
      .modify({ deletedAt: now, updatedAt: now });
  });
}
