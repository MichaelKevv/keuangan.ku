<script lang="ts">
  import {
    categoryBreakdown,
    dailyTotals,
    formatRupiah,
    monthOf,
    monthSummary,
    transactionsToCsv,
  } from '@tl/core';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import MonthPicker from '#lib/components/MonthPicker.svelte';

  let month = $state(monthOf(Date.now()));
  let tab = $state<'expense' | 'income'>('expense');

  const categories = live(() => db.categories.filter((c) => c.deletedAt === null).toArray(), []);
  const wallets = live(() => db.wallets.filter((w) => w.deletedAt === null).toArray(), []);
  const txs = live(() => db.transactions.filter((t) => t.deletedAt === null).toArray(), []);

  const summary = $derived(monthSummary(txs.current, month));
  const rows = $derived(categoryBreakdown(txs.current, month, tab));
  const days = $derived(dailyTotals(txs.current, month, tab));
  const peak = $derived(Math.max(1, ...days));
  const catOf = (id: string | null) => categories.current.find((c) => c.id === id);

  // Grafik batang harian: SVG sederhana, tanpa library.
  const W = 300;
  const H = 70;
  const barH = (v: number) => (v / peak) * (H - 4);
  const catLabel = (id: string | null) => {
    const c = catOf(id);
    return c ? `${c.icon} ${c.name}` : 'Tanpa kategori';
  };
  const barW = $derived(W / Math.max(1, days.length));

  function exportCsv() {
    const csv = transactionsToCsv(txs.current, wallets.current, categories.current);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `transaksi-${monthOf(Date.now())}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
</script>

<svelte:head>
  <title>Laporan</title>
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-md flex-col gap-4 bg-slate-50 p-4 text-slate-900">
  <h1 class="text-xl font-bold">Laporan</h1>
  <MonthPicker bind:month />

  <section class="grid grid-cols-3 gap-2 text-center text-sm" aria-label="Ringkasan bulan">
    <div class="rounded-xl bg-white p-3 shadow-sm">
      <p class="text-slate-500">Masuk</p>
      <p class="font-semibold text-emerald-600">{formatRupiah(summary.income)}</p>
    </div>
    <div class="rounded-xl bg-white p-3 shadow-sm">
      <p class="text-slate-500">Keluar</p>
      <p class="font-semibold text-rose-600">{formatRupiah(summary.expense)}</p>
    </div>
    <div class="rounded-xl bg-white p-3 shadow-sm">
      <p class="text-slate-500">Selisih</p>
      <p class="font-semibold">{formatRupiah(summary.income - summary.expense)}</p>
    </div>
  </section>

  <div class="grid grid-cols-2 gap-2" role="group" aria-label="Jenis laporan">
    {#each [['expense', 'Pengeluaran'], ['income', 'Pemasukan']] as const as [k, label] (k)}
      <button
        class="min-h-11 rounded-lg border font-medium {tab === k
          ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
          : 'border-slate-200 bg-white'}"
        aria-pressed={tab === k}
        onclick={() => (tab = k)}
      >
        {label}
      </button>
    {/each}
  </div>

  <section class="rounded-2xl bg-white p-4 shadow-sm" aria-label="Grafik harian">
    <h2 class="mb-2 text-sm font-semibold">Per hari</h2>
    <svg viewBox="0 0 {W} {H}" class="w-full" role="img" aria-label="Grafik batang per hari">
      {#each days as v, i (i)}
        <rect
          x={i * barW + 1}
          y={H - barH(v)}
          width={Math.max(1, barW - 2)}
          height={barH(v)}
          rx="1"
          class={tab === 'expense' ? 'fill-rose-400' : 'fill-emerald-400'}
        />
      {/each}
    </svg>
    <p class="mt-1 flex justify-between text-xs text-slate-500">
      <span>1</span><span>{days.length}</span>
    </p>
  </section>

  <section class="flex flex-col gap-2" aria-label="Rincian per kategori">
    <h2 class="font-semibold">Per kategori</h2>
    {#each rows as r (r.categoryId ?? 'none')}
      <article class="rounded-xl bg-white p-3 shadow-sm">
        <div class="flex justify-between gap-2">
          <p class="min-w-0 truncate font-medium">{catLabel(r.categoryId)}</p>
          <p class="font-semibold">{formatRupiah(r.total)}</p>
        </div>
        <div class="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            class="h-full"
            style="width:{(r.share * 100).toFixed(1)}%;background:{catOf(r.categoryId)?.color ??
              '#94a3b8'}"
          ></div>
        </div>
        <p class="mt-1 text-xs text-slate-500">{Math.round(r.share * 100)}%</p>
      </article>
    {:else}
      <p class="rounded-xl bg-white p-4 text-center text-sm text-slate-500">
        Belum ada data bulan ini.
      </p>
    {/each}
  </section>

  <button
    class="min-h-12 rounded-xl border border-slate-300 bg-white font-medium"
    onclick={exportCsv}
  >
    Ekspor semua transaksi (CSV)
  </button>
</main>
