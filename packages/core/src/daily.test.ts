import type { Recurring, Transaction } from '@tl/shared';
import { describe, expect, it } from 'vitest';
import { afterSpending, dailyAllowance, occurrenceId, upcomingBills, uuidv7 } from './index';

const at = (iso: string) => Date.parse(`${iso}+07:00`);
const now = at('2026-12-24T10:00:00'); // 8 hari tersisa bila periode = bulan kalender
const W = uuidv7();
const idr = () => 'IDR';

const tx = (amount: number, iso: string, extra: Partial<Transaction> = {}): Transaction => ({
  id: uuidv7(),
  kind: 'expense',
  amount,
  currency: 'IDR',
  walletId: W,
  toWalletId: null,
  categoryId: null,
  note: '',
  occurredAt: at(iso),
  updatedAt: 0,
  deletedAt: null,
  ...extra,
});
const bill = (amount: number, dayOfMonth: number, extra: Partial<Recurring> = {}): Recurring => ({
  id: uuidv7(),
  name: 'Tagihan',
  kind: 'expense',
  amount,
  walletId: W,
  toWalletId: null,
  categoryId: null,
  note: '',
  dayOfMonth,
  startMonth: '2026-01',
  autoPost: false,
  everyMonths: 1,
  archived: false,
  updatedAt: 0,
  deletedAt: null,
  freq: 'monthly',
  everyWeeks: 1,
  startDate: null,
  ...extra,
});

describe('dailyAllowance', () => {
  const before = tx(2_189_100, '2026-12-10T09:00:00');
  const today = tx(62_000, '2026-12-24T08:00:00');

  it('belanja hari ini memotong jatah hari ini sepenuhnya, tagihan disisihkan', () => {
    const bills = [bill(200_000, 26), bill(350_000, 28)];
    expect(dailyAllowance(4_000_000, [before, today], bills, idr, now)).toEqual({
      allowance: 157_612,
      spentToday: 62_000,
      left: 95_612,
      tomorrow: 171_271,
      remaining: 1_198_900,
      reserved: 550_000,
      spent: 2_251_100,
      daysLeft: 8,
    });
  });

  it('membayar tagihan hari ini tidak mengubah jatah', () => {
    const b = bill(200_000, 26);
    const paid = tx(200_000, '2026-12-24T09:00:00', { id: occurrenceId(b.id, '2026-12') });
    const unpaid = dailyAllowance(4_000_000, [before, today], [b], idr, now);
    const after = dailyAllowance(4_000_000, [before, today, paid], [b], idr, now);
    expect(after).toMatchObject({ left: unpaid.left, tomorrow: unpaid.tomorrow, reserved: 0 });
    // Jadwal dihapus setelah dibayar: pembayarannya tetap dikenali.
    const gone = dailyAllowance(
      4_000_000,
      [before, today, paid],
      [{ ...b, deletedAt: 1 }],
      idr,
      now,
    );
    expect(gone.left).toBe(unpaid.left);
  });

  it('mengenali pembayaran jadwal mingguan', () => {
    const w = bill(50_000, 24, { freq: 'weekly', startDate: '2026-12-24' });
    const paid = tx(50_000, '2026-12-24T09:00:00', { id: occurrenceId(w.id, '2026-12-24') });
    const r = dailyAllowance(4_000_000, [paid], [w], idr, now);
    expect(r).toMatchObject({ spentToday: 0, reserved: 50_000 }); // sisa kejadian 31 Des
  });

  it('jatah hari ini terlewati, tetapi anggaran masih ada', () => {
    const r = dailyAllowance(800_000, [tx(150_000, '2026-12-24T08:00:00')], [], idr, now);
    expect(r).toMatchObject({ allowance: 100_000, left: -50_000, remaining: 650_000 });
    expect(r.tomorrow).toBe(Math.floor(650_000 / 7));
  });

  it('anggaran habis: jatah 0, tidak pernah negatif', () => {
    const r = dailyAllowance(1_000_000, [before], [], idr, now);
    expect(r).toMatchObject({ allowance: 0, left: 0, tomorrow: 0, remaining: -1_189_100 });
  });

  it('hari terakhir periode: tidak ada jatah besok', () => {
    const r = dailyAllowance(100_000, [], [], idr, at('2026-12-31T23:00:00'));
    expect(r).toMatchObject({ daysLeft: 1, allowance: 100_000, tomorrow: null });
  });

  it('memakai awal bulan yang diatur pengguna', () => {
    const r = dailyAllowance(1_000, [], [], idr, at('2026-12-20T09:00:00'), 25);
    expect(r).toMatchObject({ daysLeft: 5, allowance: 200 });
  });

  it('hanya Rupiah: transaksi dan tagihan mata uang lain diabaikan', () => {
    const usd = tx(5_000, '2026-12-24T08:00:00', { currency: 'USD' });
    const r = dailyAllowance(800_000, [usd], [bill(999, 26)], () => 'USD', now);
    expect(r).toMatchObject({ spentToday: 0, reserved: 0, allowance: 100_000 });
  });
});

describe('afterSpending', () => {
  it.each([20_000, 120_000, 5_000_000])('sama dengan hasil setelah %i benar-benar dicatat', (n) => {
    const txs = [tx(2_189_100, '2026-12-10T09:00:00'), tx(62_000, '2026-12-24T08:00:00')];
    const bills = [bill(200_000, 26), bill(350_000, 28)];
    const preview = afterSpending(dailyAllowance(4_000_000, txs, bills, idr, now), n);
    const real = dailyAllowance(4_000_000, [...txs, tx(n, '2026-12-24T10:00:00')], bills, idr, now);
    expect(preview).toEqual(real);
  });

  it('hari terakhir periode: tetap tanpa jatah besok', () => {
    const d = dailyAllowance(100_000, [], [], idr, at('2026-12-31T09:00:00'));
    expect(afterSpending(d, 150_000)).toMatchObject({ left: -50_000, tomorrow: null });
  });
});

describe('upcomingBills', () => {
  const days = (items: Recurring[], txs: Transaction[] = [], sd = 1, t = now) =>
    upcomingBills(items, txs, t, sd).map((b) => [b.dueDate, b.daysUntil]);

  it('urut tanggal, termasuk terlambat dan jatuh tempo hari ini', () => {
    expect(days([bill(1, 28), bill(1, 20), bill(1, 24)])).toEqual([
      ['2026-12-20', -4],
      ['2026-12-24', 0],
      ['2026-12-28', 4],
    ]);
  });

  it('melewatkan yang lunas, diarsipkan, dihapus, pemasukan, dan transfer', () => {
    const paid = bill(1, 26);
    expect(
      days(
        [
          paid,
          bill(1, 26, { archived: true }),
          bill(1, 26, { deletedAt: 1 }),
          bill(1, 26, { kind: 'income' }),
          bill(1, 26, { kind: 'transfer' }),
        ],
        [tx(1, '2026-12-24T01:00:00', { id: occurrenceId(paid.id, '2026-12') })],
      ),
    ).toEqual([]);
  });

  it('jadwal otomatis hanya yang belum lewat', () => {
    expect(days([bill(1, 20, { autoPost: true }), bill(1, 27, { autoPost: true })])).toEqual([
      ['2026-12-27', 3],
    ]);
  });

  it('periode mulai tanggal 25 melewati dua bulan kalender', () => {
    // Periode 25 Des .. 24 Jan
    expect(days([bill(1, 28), bill(1, 5), bill(1, 24)], [], 25, at('2026-12-26T09:00:00'))).toEqual(
      [
        ['2026-12-28', 2],
        ['2027-01-05', 10],
        ['2027-01-24', 29],
      ],
    );
  });
});
