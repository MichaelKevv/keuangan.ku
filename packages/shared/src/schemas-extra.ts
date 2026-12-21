import { z } from 'zod';
import { moneyInt, syncFields } from './schemas';

/** Entitas fitur lanjutan (dipisah agar tidak ikut JS awal rute yang tidak memakainya). */

/**
 * Jadwal berulang bulanan: gaji/cicilan (autoPost: transaksi dibuat otomatis) atau tagihan
 * (autoPost=false: muncul sebagai pengingat, pengguna menandai "sudah bayar").
 * Transaksi hasilnya memakai id deterministik (lihat core/recurring.ts) agar dua perangkat yang
 * membuatnya tidak menggandakan transaksi setelah sync.
 */
export const recurringSchema = z
  .object({
    ...syncFields,
    name: z.string().trim().min(1).max(60),
    kind: z.enum(['income', 'expense', 'transfer']),
    amount: moneyInt.positive(),
    walletId: z.string().uuid(),
    /** Hanya untuk transfer berulang: dompet tujuan. */
    toWalletId: z.string().uuid().nullable().default(null),
    categoryId: z.string().uuid().nullable(),
    note: z.string().max(500),
    /** Tanggal jatuh tempo; bulan yang lebih pendek memakai hari terakhirnya. */
    dayOfMonth: z.number().int().min(1).max(31),
    /** Bulan pertama berlaku, format YYYY-MM. */
    /** Selang bulan: 1 = tiap bulan, 3 = tiap 3 bulan, 6, 12 = tahunan (dihitung dari startMonth). */
    everyMonths: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]).default(1),
    startMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    autoPost: z.boolean(),
    /** true = dihentikan (riwayat transaksinya tetap). */
    archived: z.boolean(),
  })
  .superRefine((r, ctx) => {
    if (r.kind === 'transfer') {
      if (!r.toWalletId || r.toWalletId === r.walletId) {
        ctx.addIssue({
          code: 'custom',
          path: ['toWalletId'],
          message: 'Transfer butuh dompet tujuan yang berbeda',
        });
      }
      if (r.categoryId !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['categoryId'],
          message: 'Transfer tidak punya kategori',
        });
      }
    } else if (r.toWalletId !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['toWalletId'],
        message: 'Hanya transfer yang punya tujuan',
      });
    }
  });
export type Recurring = z.infer<typeof recurringSchema>;

/**
 * Utang-piutang: pelacak sederhana per orang, TIDAK menyentuh saldo dompet (uang pinjaman sering
 * tidak lewat dompet yang dicatat). `lend` = piutang (saya meminjamkan), `borrow` = utang (saya meminjam).
 * Pembayaran dicatat sebagai baris terpisah agar dua perangkat yang mencatat bayaran berbeda tidak
 * saling menimpa (last-write-wins hanya berlaku per baris).
 */
export const debtSchema = z.object({
  ...syncFields,
  person: z.string().trim().min(1).max(60),
  direction: z.enum(['lend', 'borrow']),
  amount: moneyInt.positive(),
  note: z.string().max(500),
  /** Tanggal pinjam (epoch ms UTC). */
  occurredAt: z.number().int().nonnegative(),
});
export type Debt = z.infer<typeof debtSchema>;

export const debtPaymentSchema = z.object({
  ...syncFields,
  debtId: z.string().uuid(),
  amount: moneyInt.positive(),
  note: z.string().max(500),
  paidAt: z.number().int().nonnegative(),
});
export type DebtPayment = z.infer<typeof debtPaymentSchema>;

/** Tujuan tabungan; terkumpul = jumlah setoran (lihat goalDeposit), tidak disimpan. */
export const goalSchema = z.object({
  ...syncFields,
  name: z.string().trim().min(1).max(60),
  icon: z.string().max(40),
  targetAmount: moneyInt.positive(),
});
export type Goal = z.infer<typeof goalSchema>;

/** Setoran (positif) atau penarikan (negatif) pada sebuah tujuan. Tidak menyentuh saldo dompet. */
export const goalDepositSchema = z.object({
  ...syncFields,
  goalId: z.string().uuid(),
  amount: moneyInt.refine((n) => n !== 0, 'Nominal tidak boleh nol'),
  note: z.string().max(500),
  at: z.number().int().nonnegative(),
});
export type GoalDeposit = z.infer<typeof goalDepositSchema>;
