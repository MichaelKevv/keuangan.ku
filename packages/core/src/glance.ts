import type { Recurring, Transaction } from '@tl/shared';
import type { DailyAllowance } from './daily';
import { dayKey, dayStart } from './feed';
import { t } from './i18n';
import { formatMoney } from './money';
import { billsForMonth } from './recurring';
import { shiftMonth } from './report';
import { monthOf } from './time';

/** Yang tampil di luar aplikasi (Android): widget jatah harian dan pengingat tagihan. */

const DAY_MS = 86_400_000;

/**
 * Sisa jatah untuk hari ini dan hari-hari berikutnya sampai akhir periode, dengan anggapan tidak ada
 * belanja lagi. Dihitung sekaligus karena widget harus benar walau aplikasinya tidak dibuka besok.
 */
export function allowanceAhead(d: DailyAllowance, nowMs: number): { day: string; left: number }[] {
  return Array.from({ length: d.daysLeft }, (_, i) => ({
    day: dayKey(nowMs + i * DAY_MS),
    left: i === 0 ? d.left : Math.max(0, Math.floor(d.remaining / (d.daysLeft - i))),
  }));
}

export interface BillReminder {
  /** Tetap untuk (tanggal, jenis) yang sama: penjadwalan ulang mengganti, tidak menggandakan. */
  id: number;
  at: number;
  title: string;
  body: string;
}

const REMIND_AT_MS = 9 * 3_600_000; // 09.00 WIB
const MONTHS_AHEAD = 2;
/** Batas alarm per aplikasi di Android 500; 60 sudah lebih dari dua bulan pengingat. */
const MAX_REMINDERS = 60;

/** Pengingat sehari sebelum dan pada hari jatuh tempo, untuk tagihan manual yang belum dibayar. */
export function billReminders(
  items: readonly Recurring[],
  txs: readonly Pick<Transaction, 'id' | 'deletedAt'>[],
  currencyOf: (walletId: string) => string | undefined,
  nowMs: number,
): BillReminder[] {
  const groups = new Map<string, { at: number; today: boolean; names: string[] }>();
  const expenses = items.filter((i) => i.kind === 'expense');
  for (let n = 0; n <= MONTHS_AHEAD; n++) {
    for (const b of billsForMonth(expenses, txs, shiftMonth(monthOf(nowMs), n), nowMs)) {
      if (b.paid) continue;
      const label = `${b.item.name} ${formatMoney(b.item.amount, currencyOf(b.item.walletId) ?? 'IDR')}`;
      for (const today of [false, true]) {
        const at = dayStart(b.dueDate) + REMIND_AT_MS - (today ? 0 : DAY_MS);
        if (at <= nowMs) continue;
        const key = `${at}|${today}`;
        const g = groups.get(key) ?? { at, today, names: [] };
        g.names.push(label);
        groups.set(key, g);
      }
    }
  }
  return [...groups.values()]
    .sort((a, b) => a.at - b.at || Number(b.today) - Number(a.today))
    .slice(0, MAX_REMINDERS)
    .map((g) => ({
      id: Number(dayKey(g.at).replaceAll('-', '')) * 10 + (g.today ? 1 : 0),
      at: g.at,
      title: g.today ? t('Tagihan jatuh tempo hari ini') : t('Tagihan jatuh tempo besok'),
      body: g.names.join(', '),
    }));
}

/** Versi `latest` ("v1.2.3") lebih baru dari `current`? Versi yang tidak terbaca = tidak. */
export function isNewerVersion(latest: string, current: string): boolean {
  const parse = (v: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v.trim())?.slice(1).map(Number);
  const [a, b] = [parse(latest), parse(current)];
  if (!a || !b) return false;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i]! > b[i]!;
}
