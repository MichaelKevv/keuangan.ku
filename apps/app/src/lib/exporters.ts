import { t as _ } from '@tl/core';
import {
  buildXlsx,
  categoryBreakdown,
  dayKey,
  formatRupiah,
  htmlReport,
  monthSummary,
  nameOf,
  periodOf,
  periodRange,
  transactionRows,
} from '@tl/core';
import type { Category, Transaction, Wallet } from '@tl/shared';
import { downloadBytes } from './download';

/** Dimuat lazy (import dinamis) supaya penulis XLSX/laporan tidak masuk JS awal. */
type Data = { txs: Transaction[]; wallets: Wallet[]; categories: Category[] };

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Jumlah transaksi yang diekspor; null = pengguna membatalkan penyimpanan. */
export async function exportXlsx(
  { txs, wallets, categories }: Data,
  now = Date.now(),
): Promise<number | null> {
  const rows = transactionRows(txs, wallets, categories);
  const saved = await downloadBytes(
    `transaksi-${dayKey(now)}.xlsx`,
    buildXlsx([{ name: _('Transaksi'), rows }]),
    XLSX_TYPE,
  );
  return saved ? rows.length - 1 : null;
}

/** HTML laporan satu periode keuangan (dipakai cetak/PDF). Dipisah agar bisa diuji. */
export function periodReportHtml(
  { txs, wallets, categories }: Data,
  startDay: number,
  now = Date.now(),
): string {
  const month = periodOf(now, startDay);
  const { start, end } = periodRange(month, startDay);
  const inPeriod = txs
    .filter((t) => t.deletedAt === null && t.occurredAt >= start && t.occurredAt < end)
    .sort((a, b) => a.occurredAt - b.occurredAt);
  const s = monthSummary(txs, month, startDay);
  const wName = new Map(wallets.map((w) => [w.id, nameOf(w)]));
  const cName = new Map(categories.map((c) => [c.id, nameOf(c)]));
  const catRows = categoryBreakdown(txs, month, 'expense', startDay).map((c) => [
    c.categoryId ? (cName.get(c.categoryId) ?? '?') : _('Tanpa kategori'),
    formatRupiah(c.total),
    `${Math.round(c.share * 100)}%`,
  ]);
  const label = { income: _('Masuk'), expense: _('Keluar'), transfer: _('Transfer') } as const;
  return htmlReport(`Laporan keuangan ${month}`, `${dayKey(start)} s.d. ${dayKey(end - 1)}`, [
    {
      heading: 'Ringkasan',
      header: [_('Pemasukan'), _('Pengeluaran'), 'Selisih'],
      rows: [[formatRupiah(s.income), formatRupiah(s.expense), formatRupiah(s.net)]],
      numeric: [0, 1, 2],
    },
    {
      heading: _('Pengeluaran per kategori'),
      header: [_('Kategori'), 'Total', _('Porsi')],
      rows: catRows,
      numeric: [1, 2],
    },
    {
      heading: _('Transaksi'),
      header: [_('Tanggal'), _('Jenis'), _('Dompet'), _('Catatan'), _('Nominal')],
      rows: inPeriod.map((t) => [
        dayKey(t.occurredAt),
        label[t.kind],
        wName.get(t.walletId) ?? '',
        t.note,
        formatRupiah(t.amount),
      ]),
      numeric: [4],
    },
  ]);
}

/** Membuka dialog cetak perangkat; pengguna memilih "Simpan sebagai PDF". */
export function printPeriodReport(data: Data, startDay: number): void {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  iframe.srcdoc = periodReportHtml(data, startDay);
  iframe.onload = () => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 60_000);
  };
  document.body.appendChild(iframe);
}
