import { t } from './i18n';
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

/** Kunci pencocokan nama orang: tanpa beda huruf besar/kecil dan spasi berlebih. */
export const personKey = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase();

type DebtRow = Pick<
  Debt,
  'id' | 'person' | 'direction' | 'amount' | 'note' | 'occurredAt' | 'deletedAt' | 'walletId'
>;
type PaymentRow = Pick<
  DebtPayment,
  'id' | 'debtId' | 'amount' | 'note' | 'paidAt' | 'deletedAt' | 'walletId'
>;

export interface LedgerEvent {
  type: 'loan' | 'payment';
  id: string;
  debtId: string;
  /**
   * Semua baris pembentuknya. Satu pembayaran yang dibagi ke beberapa pinjaman (allocatePayment)
   * tercatat sebagai beberapa baris dengan waktu sama; di riwayat ditampilkan sebagai satu.
   */
  ids: string[];
  at: number;
  amount: number;
  note: string;
  /** null = tidak lewat dompet; undefined = catatan lama yang belum ditanya. */
  walletId: string | null | undefined;
}

/** Semua catatan satu orang untuk satu arah (piutang/utang), digabung. */
export interface PersonLedger {
  key: string;
  /** Nama tampilan: dari catatan terbaru. */
  person: string;
  direction: Debt['direction'];
  total: number;
  paid: number;
  remaining: number;
  settled: boolean;
  /** Pinjaman tertua dulu (urutan pelunasan). */
  debts: DebtRow[];
  /** Riwayat terbaru dulu. */
  events: LedgerEvent[];
  lastAt: number;
}

/** Gabungkan catatan per (orang, arah) beserta riwayat pinjaman & pembayarannya. */
export function groupDebts(
  debts: readonly DebtRow[],
  payments: readonly PaymentRow[],
): PersonLedger[] {
  const live = payments.filter((p) => p.deletedAt === null);
  const groups = new Map<string, PersonLedger>();
  for (const d of [...debts]
    .filter((x) => x.deletedAt === null)
    .sort((a, b) => a.occurredAt - b.occurredAt)) {
    const key = `${d.direction}|${personKey(d.person)}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, person: d.person.trim(), direction: d.direction, total: 0, paid: 0, remaining: 0,
        settled: true, debts: [], events: [], lastAt: 0 }; // prettier-ignore
      groups.set(key, g);
    }
    const bal = debtBalance(d, live);
    g.person = d.person.trim();
    g.debts.push(d);
    g.total += d.amount;
    g.paid += Math.min(bal.paid, d.amount);
    g.remaining += bal.remaining;
    g.events.push({
      type: 'loan',
      id: d.id,
      debtId: d.id,
      ids: [d.id],
      at: d.occurredAt,
      amount: d.amount,
      note: d.note,
      walletId: d.walletId,
    });
    for (const p of live) {
      if (p.debtId !== d.id) continue;
      const same = g.events.find(
        (e) =>
          e.type === 'payment' &&
          e.at === p.paidAt &&
          e.note === p.note &&
          e.walletId === p.walletId,
      );
      if (same) {
        same.amount += p.amount;
        same.ids.push(p.id);
        continue;
      }
      g.events.push({
        type: 'payment',
        id: p.id,
        debtId: d.id,
        ids: [p.id],
        at: p.paidAt,
        amount: p.amount,
        note: p.note,
        walletId: p.walletId,
      });
    }
  }
  for (const g of groups.values()) {
    g.settled = g.remaining === 0;
    g.events.sort((a, b) => b.at - a.at || (a.type === 'payment' ? -1 : 1));
    g.lastAt = g.events[0]?.at ?? 0;
  }
  return [...groups.values()].sort(
    (a, b) => Number(a.settled) - Number(b.settled) || b.lastAt - a.lastAt,
  );
}

/**
 * Bagi satu pembayaran ke pinjaman-pinjaman seseorang, tertua dulu. Ditolak (RangeError) bila nominal
 * tidak valid atau melebihi total sisa.
 */
export function allocatePayment(
  debts: readonly Pick<Debt, 'id' | 'amount' | 'occurredAt'>[],
  payments: readonly PaymentLike[],
  amount: number,
): { debtId: string; amount: number }[] {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new RangeError('Nominal tidak valid');
  const out: { debtId: string; amount: number }[] = [];
  let left = amount;
  for (const d of [...debts].sort((a, b) => a.occurredAt - b.occurredAt)) {
    if (left === 0) break;
    const { remaining } = debtBalance(d, payments);
    const part = Math.min(remaining, left);
    if (part > 0) {
      out.push({ debtId: d.id, amount: part });
      left -= part;
    }
  }
  if (left > 0) throw new RangeError(t('Pembayaran melebihi sisa yang harus dibayar'));
  return out;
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
