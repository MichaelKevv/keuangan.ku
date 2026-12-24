import { expect, it, vi } from 'vitest';
import type { Budget, Transaction, Wallet } from '@tl/shared';
import { widgetData } from './glance';

vi.mock('./settings.svelte', () => ({ settings: { startDay: 1 } }));

const NOW = Date.parse('2026-12-22T03:00:00Z');
const base = { updatedAt: 1, deletedAt: null };
const wallet = { ...base, id: 'w', currency: 'IDR' } as Wallet;
const budget = { ...base, id: 'b', month: '2026-12', categoryId: null, limit: 1_000_000 } as Budget;
const spend = (amount: number) =>
  ({
    ...base,
    id: 't',
    kind: 'expense',
    amount,
    currency: 'IDR',
    walletId: 'w',
    occurredAt: NOW,
  }) as Transaction;
const widget = (txs: Transaction[], budgets = [budget]) =>
  widgetData({ budgets, txs, items: [], wallets: [wallet] } as never, NOW, 1);

it('jatah per tanggal sampai akhir periode; hari berikutnya memakai sisa yang ada', () => {
  // Sisa 10 hari (22..31): jatah 100 rb, sudah belanja 40 rb hari ini.
  const { days } = widget([spend(40_000)]);
  expect(days['2026-12-22']?.value).toMatch(/^Rp\s60\.000$/);
  expect(days['2026-12-23']?.value).toMatch(/^Rp\s106\.666$/); // 960 rb / 9 hari
  expect(days['2027-01-01']).toBeUndefined();
});

it('lewat jatah disebut lewat, tanpa tanda minus', () => {
  const today = widget([spend(150_000)]).days['2026-12-22']!;
  expect(today.label).toBe('Lewat jatah hari ini');
  expect(today.value).toMatch(/^Rp\s50\.000$/);
});

it('tanpa anggaran: ajakan mengatur batas', () => {
  expect(widget([], [])).toMatchObject({ days: {}, empty: 'Atur batas belanja dulu' });
});
