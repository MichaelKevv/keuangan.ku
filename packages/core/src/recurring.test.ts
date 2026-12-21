import { describe, expect, it } from 'vitest';
import { recurringSchema, transactionSchema } from '@tl/shared';
import { uuidv7 } from './id';
import {
  autoMonths,
  billsForMonth,
  dueDate,
  dueDay,
  occurrenceId,
  occurrenceTime,
} from './recurring';

const at = (iso: string) => Date.parse(iso);
const sched = (over: Record<string, unknown> = {}) => ({
  id: uuidv7(),
  dayOfMonth: 25,
  startMonth: '2026-10',
  autoPost: true,
  archived: false,
  deletedAt: null,
  ...over,
});

describe('tanggal jatuh tempo', () => {
  it('bulan pendek memakai hari terakhir', () => {
    expect(dueDay('2026-02', 31)).toBe(28);
    expect(dueDay('2028-02', 31)).toBe(29);
    expect(dueDay('2026-04', 31)).toBe(30);
    expect(dueDay('2026-12', 31)).toBe(31);
    expect(dueDate('2026-02', 30)).toBe('2026-02-28');
  });
  it('waktu transaksi = tengah hari WIB', () => {
    expect(occurrenceTime('2026-12', 5)).toBe(at('2026-12-05T12:00:00+07:00'));
  });
});

describe('occurrenceId', () => {
  const rid = uuidv7();
  it('deterministik, beda per bulan, beda per jadwal, tetap UUID valid', () => {
    expect(occurrenceId(rid, '2026-12')).toBe(occurrenceId(rid, '2026-12'));
    expect(occurrenceId(rid, '2026-12')).not.toBe(occurrenceId(rid, '2026-11'));
    expect(occurrenceId(rid, '2026-12')).not.toBe(occurrenceId(uuidv7(), '2026-12'));
    expect(occurrenceId(rid, '2026-12')).not.toBe(rid);
    const tx = {
      id: occurrenceId(rid, '2026-12'),
      kind: 'expense',
      amount: 1,
      currency: 'IDR',
      walletId: uuidv7(),
      toWalletId: null,
      categoryId: null,
      note: '',
      occurredAt: 1,
      updatedAt: 1,
      deletedAt: null,
    };
    expect(transactionSchema.safeParse(tx).success).toBe(true);
  });
  it('input tidak valid ditolak', () => {
    expect(() => occurrenceId('bukan-uuid', '2026-12')).toThrow(RangeError);
    expect(() => occurrenceId(rid, '2026-1')).toThrow(RangeError);
  });
});

describe('skema recurring', () => {
  it('valid dan menolak tanggal di luar 1..31 / nominal nol', () => {
    const base = {
      id: uuidv7(),
      name: 'Kos',
      kind: 'expense',
      amount: 800_000,
      walletId: uuidv7(),
      categoryId: null,
      note: '',
      dayOfMonth: 5,
      startMonth: '2026-12',
      autoPost: false,
      archived: false,
      updatedAt: 1,
      deletedAt: null,
    };
    expect(recurringSchema.safeParse(base).success).toBe(true);
    expect(recurringSchema.safeParse({ ...base, dayOfMonth: 0 }).success).toBe(false);
    expect(recurringSchema.safeParse({ ...base, dayOfMonth: 32 }).success).toBe(false);
    expect(recurringSchema.safeParse({ ...base, amount: 0 }).success).toBe(false);
    expect(recurringSchema.safeParse({ ...base, startMonth: '2026-13' }).success).toBe(false);
  });
});

describe('autoMonths', () => {
  it('dari startMonth sampai bulan ini, hanya yang sudah jatuh tempo', () => {
    const s = sched({ startMonth: '2026-10', dayOfMonth: 25 });
    expect(autoMonths(s, at('2026-12-26T08:00:00+07:00'))).toEqual([
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    // tanggal 25 Des pukul 12:00 belum tiba pada 25 Des 09:00
    expect(autoMonths(s, at('2026-12-25T09:00:00+07:00'))).toEqual(['2026-10', '2026-11']);
    expect(autoMonths(s, at('2026-12-25T12:00:00+07:00'))).toEqual([
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
  });
  it('mulai di masa depan = kosong', () => {
    expect(autoMonths(sched({ startMonth: '2027-01' }), at('2026-12-26T08:00:00+07:00'))).toEqual(
      [],
    );
  });
  it('dibatasi maxBack bulan ke belakang', () => {
    const r = autoMonths(
      sched({ startMonth: '2020-01', dayOfMonth: 1 }),
      at('2026-12-26T08:00:00+07:00'),
      3,
    );
    expect(r).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
  });
  it('bukan autoPost, diarsipkan, atau terhapus = kosong', () => {
    const now = at('2026-12-26T08:00:00+07:00');
    expect(autoMonths(sched({ autoPost: false }), now)).toEqual([]);
    expect(autoMonths(sched({ archived: true }), now)).toEqual([]);
    expect(autoMonths(sched({ deletedAt: 5 }), now)).toEqual([]);
  });
  it('tanggal 31 di bulan Februari jatuh tempo 28', () => {
    const s = sched({ startMonth: '2026-02', dayOfMonth: 31 });
    expect(autoMonths(s, at('2026-02-28T13:00:00+07:00'))).toEqual(['2026-02']);
    expect(autoMonths(s, at('2026-02-27T13:00:00+07:00'))).toEqual([]);
  });
});

describe('billsForMonth', () => {
  const kos = sched({ autoPost: false, dayOfMonth: 5, startMonth: '2026-11' });
  const kredit = sched({ autoPost: false, dayOfMonth: 1, startMonth: '2026-11' });
  const gaji = sched({ autoPost: true });
  const now = at('2026-12-03T10:00:00+07:00');

  it('hanya tagihan (bukan autoPost), urut tanggal, dengan status', () => {
    const txs = [{ id: occurrenceId(kredit.id, '2026-12'), deletedAt: null }];
    const bills = billsForMonth([kos, kredit, gaji], txs, '2026-12', now);
    expect(
      bills.map((b) => [b.item.id === kredit.id ? 'kredit' : 'kos', b.dueDate, b.paid, b.overdue]),
    ).toEqual([
      ['kredit', '2026-12-01', true, false],
      ['kos', '2026-12-05', false, false],
    ]);
  });
  it('lewat jatuh tempo dan belum bayar = overdue; hari jatuh tempo itu sendiri belum', () => {
    expect(billsForMonth([kredit], [], '2026-12', now)[0]!.overdue).toBe(true);
    expect(billsForMonth([kos], [], '2026-12', at('2026-12-05T23:00:00+07:00'))[0]!.overdue).toBe(
      false,
    );
    expect(billsForMonth([kos], [], '2026-12', at('2026-12-06T00:30:00+07:00'))[0]!.overdue).toBe(
      true,
    );
  });
  it('pembayaran yang dihapus = belum bayar; bulan sebelum startMonth tidak muncul', () => {
    const txs = [{ id: occurrenceId(kos.id, '2026-12'), deletedAt: 1 }];
    expect(billsForMonth([kos], txs, '2026-12', now)[0]!.paid).toBe(false);
    expect(billsForMonth([kos], [], '2026-10', now)).toEqual([]);
  });
  it('tagihan diarsipkan atau terhapus disembunyikan', () => {
    expect(
      billsForMonth(
        [
          { ...kos, archived: true },
          { ...kredit, deletedAt: 1 },
        ],
        [],
        '2026-12',
        now,
      ),
    ).toEqual([]);
  });
});
