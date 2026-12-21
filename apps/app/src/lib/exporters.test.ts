import { describe, expect, it } from 'vitest';
import { periodReportHtml } from './exporters';

const w = '00000000-0000-7000-8000-000000000001';
const c = '00000000-0000-7000-8000-000000000002';
const tx = (over: Record<string, unknown>) => ({
  id: crypto.randomUUID(),
  kind: 'expense',
  amount: 10_000,
  currency: 'IDR',
  walletId: w,
  toWalletId: null,
  categoryId: c,
  note: '',
  occurredAt: Date.parse('2026-12-10T05:00:00Z'),
  updatedAt: 1,
  deletedAt: null,
  ...over,
});

describe('periodReportHtml', () => {
  const data = {
    wallets: [{ id: w, name: 'BCA' }],
    categories: [{ id: c, name: 'Makan' }],
    txs: [
      tx({ amount: 50_000, note: '<script>x</script>' }),
      tx({ kind: 'income', amount: 200_000, categoryId: null }),
      tx({ amount: 999, occurredAt: Date.parse('2026-11-10T05:00:00Z') }), // periode lain
      tx({ amount: 777, deletedAt: 5 }), // terhapus
    ],
  } as unknown as Parameters<typeof periodReportHtml>[0];

  it('memuat ringkasan periode yang benar dan meng-escape catatan', () => {
    const html = periodReportHtml(data, 1, Date.parse('2026-12-20T05:00:00Z'));
    expect(html).toContain('Laporan keuangan 2026-12');
    expect(html).toContain('Rp 200.000'); // pemasukan
    expect(html).toContain('Rp 50.000'); // pengeluaran
    expect(html).not.toContain('999');
    expect(html).not.toContain('777');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('periode dengan tanggal gajian (mulai tgl 25)', () => {
    // 30 Nov -> periode 25 Nov..24 Des (label 2026-12): memuat transaksi 10 Des, bukan 10 Nov
    const a = periodReportHtml(data, 25, Date.parse('2026-11-30T05:00:00Z'));
    expect(a).toContain('Laporan keuangan 2026-12');
    expect(a).toContain('Rp 200.000');
    expect(a).not.toContain('999');
    // 20 Nov -> periode 25 Okt..24 Nov (label 2026-11): memuat 10 Nov, bukan 10 Des
    const b = periodReportHtml(data, 25, Date.parse('2026-11-20T05:00:00Z'));
    expect(b).toContain('Laporan keuangan 2026-11');
    expect(b).toContain('Rp 999');
    expect(b).not.toContain('Rp 200.000');
  });
});
