import { t as _ } from '@tl/core';
import { allocatePayment, debtBalance, personKey, uuidv7 } from '@tl/core';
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
    if (!debt || debt.deletedAt !== null) throw new Error(_('Catatan utang tidak ditemukan'));
    const payments = await db.debtPayments.where('debtId').equals(debtId).toArray();
    const { remaining } = debtBalance(debt, payments);
    if (Number.isSafeInteger(amount) && amount > remaining) {
      throw new Error(_('Pembayaran melebihi sisa yang harus dibayar'));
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

/**
 * Pembayaran untuk SEMUA catatan seseorang (satu arah): dibagi ke pinjaman tertua dulu, dicatat sebagai
 * satu baris pembayaran per pinjaman. Ditolak bila melebihi total sisa.
 */
export async function addPersonPayment(
  person: string,
  direction: Debt['direction'],
  amount: number,
  note = '',
  paidAt = Date.now(),
): Promise<DebtPayment[]> {
  return db.transaction('rw', db.debts, db.debtPayments, async () => {
    const key = personKey(person);
    const debts = await db.debts
      .filter(
        (d) => d.deletedAt === null && d.direction === direction && personKey(d.person) === key,
      )
      .toArray();
    if (debts.length === 0) throw new Error(_('Catatan utang tidak ditemukan'));
    const ids = new Set(debts.map((d) => d.id));
    const payments = await db.debtPayments.filter((p) => ids.has(p.debtId)).toArray();
    let parts;
    try {
      parts = allocatePayment(debts, payments, amount);
    } catch (e) {
      throw new Error((e as Error).message);
    }
    const now = Date.now();
    const rows = parts.map((part, i) =>
      debtPaymentSchema.parse({
        id: uuidv7(now + i),
        debtId: part.debtId,
        amount: part.amount,
        note: note.trim(),
        paidAt,
        updatedAt: now,
        deletedAt: null,
      }),
    );
    await db.debtPayments.bulkAdd(rows);
    return rows;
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
