import {
  allowanceAhead,
  billReminders,
  dailyAllowance,
  formatRupiah,
  periodOf,
  t as _,
} from '@tl/core';
import { liveQuery } from 'dexie';
import { db } from './db';
import { scheduleReminders, updateWidget } from './device';
import { settings } from './settings.svelte';

/**
 * Menjaga widget dan pengingat tagihan (Android) selalu sesuai data: dihitung ulang sesaat setelah ada
 * perubahan dari mana pun, termasuk sync, dan setiap aplikasi dibuka.
 */
const REMIND_KEY = 'bill_reminders';
const SETTLE_MS = 800;

export const remindersOn = (): boolean => localStorage.getItem(REMIND_KEY) === '1';

export async function setReminders(on: boolean): Promise<void> {
  if (on) localStorage.setItem(REMIND_KEY, '1');
  else localStorage.removeItem(REMIND_KEY);
  await refreshGlance();
}

async function read() {
  const [budgets, txs, items, wallets] = await Promise.all([
    db.budgets.filter((b) => b.deletedAt === null && b.categoryId === null).toArray(),
    db.transactions.filter((t) => t.deletedAt === null).toArray(),
    db.recurrings.toArray(), // termasuk yang dihapus, lihat dailyAllowance
    db.wallets.toArray(),
    db.settings.toArray(), // awal bulan: dibaca agar perubahannya ikut memicu
  ]);
  return { budgets, txs, items, wallets };
}
type Data = Awaited<ReturnType<typeof read>>;

/** Isi widget: teks siap tampil per tanggal, karena widget tidak bisa menghitung sendiri. */
export function widgetData({ budgets, txs, items, wallets }: Data, now: number, startDay: number) {
  const currency = new Map(wallets.map((w) => [w.id, w.currency]));
  const month = periodOf(now, startDay);
  const budget = budgets.find((b) => b.month === month);
  const days: Record<string, { label: string; value: string }> = {};
  if (budget) {
    const d = dailyAllowance(budget.limit, txs, items, (id) => currency.get(id), now, startDay);
    for (const { day, left } of allowanceAhead(d, now)) {
      days[day] =
        left < 0
          ? { label: _('Lewat jatah hari ini'), value: formatRupiah(-left) }
          : { label: _('Masih boleh belanja hari ini'), value: formatRupiah(left) };
    }
  }
  return {
    days,
    empty: budget ? _('Buka untuk memperbarui jatah') : _('Atur batas belanja dulu'),
    add: _('Catat'),
  };
}

export async function refreshGlance(data?: Data): Promise<void> {
  const d = data ?? (await read());
  const now = Date.now();
  await updateWidget(widgetData(d, now, settings.startDay));
  const currency = new Map(d.wallets.map((w) => [w.id, w.currency]));
  await scheduleReminders(
    remindersOn() ? billReminders(d.items, d.txs, (id) => currency.get(id), now) : [],
    _('Pengingat tagihan'),
  );
}

export function startGlance(): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = (data?: Data) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      refreshGlance(data).catch((e) => console.error('Widget/pengingat gagal', (e as Error).name));
    }, SETTLE_MS);
  };
  liveQuery(read).subscribe({ next: later, error: () => {} });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) later();
  });
}
