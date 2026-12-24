import type { Budget, Category, Transaction, Wallet } from '@tl/shared';
import { dayIndexInPeriod, periodDays, periodOf, periodRange } from './period';
import { plainAmount } from './currency';
import { BASE_CURRENCY, isBaseCurrency, minorDigits } from './money';
import { WIB_OFFSET_MINUTES } from './time';

type Tx = Pick<Transaction, 'kind' | 'amount' | 'categoryId' | 'deletedAt' | 'occurredAt'> & {
  currency?: string;
};
type Kind = 'income' | 'expense';

/** Geser bulan "YYYY-MM" sebanyak `delta` bulan (boleh negatif). */
export function shiftMonth(month: string, delta: number): string {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) throw new RangeError(`Format bulan tidak valid: ${month}`);
  const idx = Number(m[1]) * 12 + (Number(m[2]) - 1) + delta;
  const year = Math.floor(idx / 12);
  return `${year}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

export function daysInMonth(month: string): number {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) throw new RangeError(`Format bulan tidak valid: ${month}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
}

/** Dalam periode dan bermata uang dasar (laporan/anggaran hanya Rupiah, tanpa konversi kurs). */
function inMonth(t: Tx, start: number, end: number): boolean {
  return t.deletedAt === null && t.occurredAt >= start && t.occurredAt < end && isBaseCurrency(t);
}

export interface CategoryShare {
  /** null = tanpa kategori */
  categoryId: string | null;
  total: number;
  /** 0..1 dari total jenis tersebut pada bulan itu */
  share: number;
}

/** Rincian per kategori untuk satu bulan, terbesar dulu. Transfer tidak dihitung. */
export function categoryBreakdown(
  txs: readonly Tx[],
  month: string,
  kind: Kind,
  startDay = 1,
): CategoryShare[] {
  const { start, end } = periodRange(month, startDay);
  const totals = new Map<string | null, number>();
  let grand = 0;
  for (const t of txs) {
    if (t.kind !== kind || !inMonth(t, start, end)) continue;
    totals.set(t.categoryId, (totals.get(t.categoryId) ?? 0) + t.amount);
    grand += t.amount;
  }
  return [...totals.entries()]
    .map(([categoryId, total]) => ({ categoryId, total, share: grand === 0 ? 0 : total / grand }))
    .sort((a, b) => b.total - a.total);
}

/** Total per hari (indeks 0 = tanggal 1) untuk satu bulan, zona WIB. */
export function dailyTotals(txs: readonly Tx[], month: string, kind: Kind, startDay = 1): number[] {
  const { start, end } = periodRange(month, startDay);
  const days = new Array<number>(periodDays(month, startDay)).fill(0);
  for (const t of txs) {
    if (t.kind !== kind || !inMonth(t, start, end)) continue;
    const i = dayIndexInPeriod(t.occurredAt, month, startDay);
    days[i] = (days[i] ?? 0) + t.amount;
  }
  return days;
}

const cumulative = (days: readonly number[]): number[] => {
  let sum = 0;
  return days.map((v) => (sum += v));
};

export interface MonthCompare {
  /** Kumulatif bulan ini per hari, sampai `throughDay` (hari ini untuk bulan berjalan). */
  current: number[];
  /** Kumulatif bulan sebelumnya, sebulan penuh. */
  previous: number[];
  /** 0 = bulan depan (belum ada data), selain itu 1..jumlah hari. */
  throughDay: number;
  currentTotal: number;
  /** Total bulan sebelumnya sampai hari yang sama (apel dengan apel). */
  previousSameDay: number;
  /** currentTotal - previousSameDay (positif = lebih banyak dari bulan lalu). */
  diff: number;
}

/** Perbandingan kumulatif bulan ini vs bulan sebelumnya sampai hari yang sama. */
export function monthCompare(
  txs: readonly Tx[],
  month: string,
  kind: Kind,
  nowMs: number,
  startDay = 1,
): MonthCompare {
  const nowPeriod = periodOf(nowMs, startDay);
  const len = periodDays(month, startDay);
  const today = dayIndexInPeriod(nowMs, month, startDay) + 1;
  const throughDay = month === nowPeriod ? today : month < nowPeriod ? len : 0;
  const current = cumulative(dailyTotals(txs, month, kind, startDay)).slice(0, throughDay);
  const previous = cumulative(dailyTotals(txs, shiftMonth(month, -1), kind, startDay));
  const currentTotal = current[current.length - 1] ?? 0;
  const previousSameDay =
    throughDay === 0 ? 0 : (previous[Math.min(throughDay, previous.length) - 1] ?? 0);
  return {
    current,
    previous,
    throughDay,
    currentTotal,
    previousSameDay,
    diff: currentTotal - previousSameDay,
  };
}

export interface BudgetProgress {
  budgetId: string;
  /** null = anggaran total bulanan */
  categoryId: string | null;
  limit: number;
  spent: number;
  remaining: number;
  /** spent/limit; Infinity bila limit 0 dan ada pengeluaran, 0 bila keduanya 0 */
  ratio: number;
  over: boolean;
}

/**
 * Kemajuan anggaran sebuah bulan. Bila ada dua anggaran untuk bulan+kategori yang sama (mis. dibuat
 * di dua perangkat lalu disinkronkan), yang `updatedAt`-nya terbaru dipakai.
 */
export function budgetProgress(
  budgets: readonly Pick<
    Budget,
    'id' | 'categoryId' | 'month' | 'limit' | 'updatedAt' | 'deletedAt'
  >[],
  txs: readonly Tx[],
  month: string,
  startDay = 1,
  /** Induk sebuah kategori (lihat rollup): belanja subkategori ikut memakai anggaran induknya. */
  up: (id: string | null) => string | null = (id) => id,
): { total: BudgetProgress | null; byCategory: BudgetProgress[] } {
  const { start, end } = periodRange(month, startDay);
  const spentBy = new Map<string | null, number>();
  let spentAll = 0;
  for (const t of txs) {
    if (t.kind !== 'expense' || !inMonth(t, start, end)) continue;
    for (const id of new Set([t.categoryId, up(t.categoryId)])) {
      spentBy.set(id, (spentBy.get(id) ?? 0) + t.amount);
    }
    spentAll += t.amount;
  }

  const latest = new Map<string | null, (typeof budgets)[number]>();
  for (const b of budgets) {
    if (b.month !== month || b.deletedAt !== null) continue;
    const cur = latest.get(b.categoryId);
    if (!cur || b.updatedAt > cur.updatedAt) latest.set(b.categoryId, b);
  }

  const make = (b: (typeof budgets)[number], spent: number): BudgetProgress => ({
    budgetId: b.id,
    categoryId: b.categoryId,
    limit: b.limit,
    spent,
    remaining: b.limit - spent,
    ratio: b.limit === 0 ? (spent === 0 ? 0 : Infinity) : spent / b.limit,
    over: spent > b.limit,
  });

  const totalBudget = latest.get(null);
  const byCategory = [...latest.values()]
    .filter((b) => b.categoryId !== null)
    .map((b) => make(b, spentBy.get(b.categoryId) ?? 0))
    .sort((a, b) => b.ratio - a.ratio);
  return { total: totalBudget ? make(totalBudget, spentAll) : null, byCategory };
}

// ---------------------------------------------------------------- CSV

/** Sel teks aman: cegah injeksi rumus spreadsheet (=,+,-,@) dan escape koma/kutip/baris baru. */
export function csvText(value: string): string {
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
}

const wib = (ms: number) =>
  new Date(ms + WIB_OFFSET_MINUTES * 60_000).toISOString().slice(0, 16).replace('T', ' ');

type ExportTx = Pick<
  Transaction,
  'kind' | 'amount' | 'walletId' | 'toWalletId' | 'categoryId' | 'note' | 'occurredAt' | 'deletedAt'
> & { currency?: string };

const KIND_LABEL: Record<Transaction['kind'], string> = {
  income: 'Pemasukan',
  expense: 'Pengeluaran',
  transfer: 'Transfer',
};

/** CSV semua transaksi aktif (urut waktu), siap dibuka di Excel (BOM UTF-8, CRLF, waktu WIB). */
export function transactionsToCsv(
  txs: readonly ExportTx[],
  wallets: readonly Pick<Wallet, 'id' | 'name'>[],
  categories: readonly Pick<Category, 'id' | 'name'>[],
): string {
  const w = new Map(wallets.map((x) => [x.id, x.name]));
  const c = new Map(categories.map((x) => [x.id, x.name]));
  const header = [
    'Tanggal (WIB)',
    'Jenis',
    'Nominal (Rp)',
    'Dompet',
    'Dompet tujuan',
    'Kategori',
    'Catatan',
    'Mata uang',
  ];
  const lines = [header.join(',')];
  const active = txs
    .filter((x) => x.deletedAt === null)
    .sort((a, b) => a.occurredAt - b.occurredAt);
  for (const t of active) {
    // Tanggal, jenis, dan nominal dibuat sendiri (aman); sisanya teks pengguna -> csvText.
    lines.push(
      [
        wib(t.occurredAt),
        KIND_LABEL[t.kind],
        plainAmount(t.amount, t.currency),
        csvText(w.get(t.walletId) ?? ''),
        csvText(t.toWalletId ? (w.get(t.toWalletId) ?? '') : ''),
        csvText(t.categoryId ? (c.get(t.categoryId) ?? '') : ''),
        csvText(t.note),
        t.currency ?? BASE_CURRENCY,
      ].join(','),
    );
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}

/** Baris transaksi (untuk XLSX): angka tetap angka, teks apa adanya (XLSX tidak menafsirkan rumus). */
export function transactionRows(
  txs: readonly ExportTx[],
  wallets: readonly Pick<Wallet, 'id' | 'name'>[],
  categories: readonly Pick<Category, 'id' | 'name'>[],
): (string | number)[][] {
  const w = new Map(wallets.map((x) => [x.id, x.name]));
  const c = new Map(categories.map((x) => [x.id, x.name]));
  const rows: (string | number)[][] = [
    [
      'Tanggal (WIB)',
      'Jenis',
      'Nominal (Rp)',
      'Dompet',
      'Dompet tujuan',
      'Kategori',
      'Catatan',
      'Mata uang',
    ],
  ];
  for (const t of txs
    .filter((x) => x.deletedAt === null)
    .sort((a, b) => a.occurredAt - b.occurredAt)) {
    rows.push([
      wib(t.occurredAt),
      KIND_LABEL[t.kind],
      // Non-Rupiah dalam satuan utama (12.5 USD), agar terbaca benar di spreadsheet.
      isBaseCurrency(t) ? t.amount : t.amount / 10 ** minorDigits(t.currency!),
      w.get(t.walletId) ?? '',
      t.toWalletId ? (w.get(t.toWalletId) ?? '') : '',
      t.categoryId ? (c.get(t.categoryId) ?? '') : '',
      t.note,
      t.currency ?? BASE_CURRENCY,
    ]);
  }
  return rows;
}
