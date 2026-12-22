import { describe, expect, it } from 'vitest';
import { recurringSchema, transactionSchema } from '@tl/shared';
import { uuidv7 } from './id';
import {
  autoMonths,
  autoOccurrences,
  billsForMonth,
  dueDate,
  dueDay,
  isDueMonth,
  occurrenceId,
  occurrenceTime,
  weeklyDates,
} from './recurring';

const at = (iso: string) => Date.parse(iso);
const sched = (over: Record<string, unknown> = {}) => ({
  id: uuidv7(),
  everyMonths: 1 as 1 | 3 | 6 | 12,
  dayOfMonth: 25,
  startMonth: '2026-10',
  autoPost: true,
  archived: false,
  deletedAt: null,
  ...over,
});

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
    expect(recurringSchema.safeParse(base).success).toBe(true);
    expect(recurringSchema.safeParse({ ...base, dayOfMonth: 0 }).success).toBe(false);
    expect(recurringSchema.safeParse({ ...base, dayOfMonth: 32 }).success).toBe(false);
    expect(recurringSchema.safeParse({ ...base, amount: 0 }).success).toBe(false);
    expect(recurringSchema.safeParse({ ...base, startMonth: '2026-13' }).success).toBe(false);
  });
});

describe('selang bulan (kuartalan, tahunan)', () => {
  it('isDueMonth menghitung dari startMonth', () => {
    const q = { startMonth: '2026-01', everyMonths: 3 as const };
    expect(isDueMonth(q, '2026-01')).toBe(true);
    expect(isDueMonth(q, '2026-02')).toBe(false);
    expect(isDueMonth(q, '2026-04')).toBe(true);
    expect(isDueMonth(q, '2025-10')).toBe(false); // sebelum mulai
    const y = { startMonth: '2025-06', everyMonths: 12 as const };
    expect(isDueMonth(y, '2026-06')).toBe(true);
    expect(isDueMonth(y, '2026-07')).toBe(false);
  });
  it('autoMonths & tagihan hanya pada bulan yang jatuh tempo', () => {
    const s = sched({ startMonth: '2026-01', everyMonths: 6, dayOfMonth: 10 });
    expect(autoMonths(s, at('2026-12-26T08:00:00+07:00'))).toEqual(['2026-01', '2026-07']);
    const bill = sched({ startMonth: '2026-01', everyMonths: 12, autoPost: false });
    expect(billsForMonth([bill], [], '2026-05', at('2026-05-01T00:00:00+07:00'))).toHaveLength(0);
    expect(billsForMonth([bill], [], '2027-01', at('2027-01-01T00:00:00+07:00'))).toHaveLength(1);
  });
  it('skema lama tanpa everyMonths/toWalletId tetap valid (default bulanan)', () => {
    const r = recurringSchema.parse({ ...base });
    expect(r.everyMonths).toBe(1);
    expect(r.toWalletId).toBeNull();
  });
  it('transfer berulang wajib punya dompet tujuan berbeda dan tanpa kategori', () => {
    const w2 = uuidv7();
    expect(
      recurringSchema.safeParse({ ...base, kind: 'transfer', toWalletId: w2, categoryId: null })
        .success,
    ).toBe(true);
    expect(recurringSchema.safeParse({ ...base, kind: 'transfer', categoryId: null }).success).toBe(
      false,
    );
    expect(
      recurringSchema.safeParse({
        ...base,
        kind: 'transfer',
        toWalletId: base.walletId,
        categoryId: null,
      }).success,
    ).toBe(false);
    expect(recurringSchema.safeParse({ ...base, toWalletId: w2 }).success).toBe(false);
    expect(recurringSchema.safeParse({ ...base, everyMonths: 2 }).success).toBe(false);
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

describe('jadwal mingguan', () => {
  // 2026-12-07 = Senin
  const weekly = (over: Record<string, unknown> = {}) =>
    sched({
      freq: 'weekly',
      everyWeeks: 1,
      startDate: '2026-12-07',
      startMonth: '2026-12',
      ...over,
    });

  it('weeklyDates sefase dengan startDate, termasuk selang 2 minggu', () => {
    expect(weeklyDates({ startDate: '2026-12-07' }, '2026-12-01', '2026-12-31')).toEqual([
      '2026-12-07',
      '2026-12-14',
      '2026-12-21',
      '2026-12-28',
    ]);
    expect(
      weeklyDates({ startDate: '2026-12-07', everyWeeks: 2 }, '2027-01-01', '2027-01-31'),
    ).toEqual(['2027-01-04', '2027-01-18']);
    // sebelum mulai: kosong
    expect(weeklyDates({ startDate: '2026-12-07' }, '2026-11-01', '2026-11-30')).toEqual([]);
  });

  it('autoOccurrences hanya kejadian yang waktunya sudah lewat (tengah hari WIB)', () => {
    const occ = autoOccurrences(weekly(), at('2026-12-21T11:00:00+07:00'));
    expect(occ.map((o) => o.key)).toEqual(['2026-12-07', '2026-12-14']);
    expect(occ[0]!.at).toBe(at('2026-12-07T12:00:00+07:00'));
    expect(autoOccurrences(weekly(), at('2026-12-21T12:00:00+07:00'))).toHaveLength(3);
    expect(autoOccurrences(weekly({ autoPost: false }), at('2026-12-21T12:00:00+07:00'))).toEqual(
      [],
    );
    // autoMonths tidak ikut memproses jadwal mingguan
    expect(autoMonths(weekly(), at('2026-12-26T12:00:00+07:00'))).toEqual([]);
  });

  it('mengejar maksimal 12 bulan ke belakang', () => {
    const occ = autoOccurrences(
      weekly({ startDate: '2020-01-06', startMonth: '2020-01' }),
      at('2026-12-21T13:00:00+07:00'),
    );
    expect(occ[0]!.key >= '2025-12-01').toBe(true);
    expect(occ.length).toBeGreaterThan(50);
    expect(occ.length).toBeLessThan(60);
  });

  it('id per tanggal unik, berbeda dari id bulanan, dan tetap UUID valid', () => {
    const rid = uuidv7();
    const a = occurrenceId(rid, '2026-12-07');
    expect(a).not.toBe(occurrenceId(rid, '2026-12-14'));
    expect(a).not.toBe(occurrenceId(rid, '2026-12'));
    expect(() =>
      transactionSchema.parse({
        id: a,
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
      }),
    ).not.toThrow();
  });

  it('tagihan mingguan: satu baris per kejadian dalam bulan, status bayar per kejadian', () => {
    const kos = weekly({ autoPost: false });
    const txs = [{ id: occurrenceId(kos.id, '2026-12-14'), deletedAt: null }];
    const bills = billsForMonth([kos], txs, '2026-12', at('2026-12-20T10:00:00+07:00'));
    expect(bills.map((b) => [b.key, b.paid, b.overdue])).toEqual([
      ['2026-12-07', false, true],
      ['2026-12-14', true, false],
      ['2026-12-21', false, false],
      ['2026-12-28', false, false],
    ]);
  });

  it('skema: mingguan wajib startDate yang sebulan dengan startMonth; data lama tetap valid', () => {
    expect(recurringSchema.parse(base).freq).toBe('monthly');
    expect(() => recurringSchema.parse({ ...base, freq: 'weekly' })).toThrow();
    expect(() =>
      recurringSchema.parse({ ...base, freq: 'weekly', startDate: '2026-11-30' }),
    ).toThrow();
    expect(
      recurringSchema.parse({ ...base, freq: 'weekly', startDate: '2026-12-07' }).everyWeeks,
    ).toBe(1);
  });
});
