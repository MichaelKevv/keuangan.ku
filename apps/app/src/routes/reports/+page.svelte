<script lang="ts">
  import {
    categoryBreakdown,
    formatRupiah,
    monthCompare,
    monthOf,
    monthSummary,
    periodOf,
    transactionsToCsv,
  } from '@tl/core';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import { settings } from '#lib/settings.svelte';
  import MonthPicker from '#lib/components/MonthPicker.svelte';
  import Donut from '#lib/components/Donut.svelte';
  import CompareChart from '#lib/components/CompareChart.svelte';

  const sd = settings.startDay;
  let month = $state(periodOf(Date.now(), sd));
  let tab = $state<'expense' | 'income'>('expense');

  const categories = live(() => db.categories.filter((c) => c.deletedAt === null).toArray(), []);
  const wallets = live(() => db.wallets.filter((w) => w.deletedAt === null).toArray(), []);
  const txs = live(() => db.transactions.filter((t) => t.deletedAt === null).toArray(), []);

  const summary = $derived(monthSummary(txs.current, month, sd));
  const rows = $derived(categoryBreakdown(txs.current, month, tab, sd));
  const now = Date.now();
  const cmp = $derived(monthCompare(txs.current, month, tab, now, sd));
  const total = $derived(rows.reduce((sum, r) => sum + r.total, 0));
  const catOf = (id: string | null) => categories.current.find((c) => c.id === id);

  const catLabel = (id: string | null) => {
    const c = catOf(id);
    return c ? `${c.icon} ${c.name}` : 'Tanpa kategori';
  };
  const colorOf = (id: string | null) => catOf(id)?.color ?? '#94a3b8';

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
  <title>Ringkasan</title>
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-md flex-col gap-4 bg-slate-50 p-4 text-slate-900">
  <h1 class="text-xl font-bold">Ringkasan</h1>
  <MonthPicker bind:month startDay={sd} />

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

  <section class="rounded-2xl bg-white p-4 shadow-sm" aria-label="Perbandingan dengan bulan lalu">
    <h2 class="text-sm font-semibold">Dibanding bulan lalu</h2>
    {#if cmp.throughDay === 0}
      <p class="mt-2 text-sm text-slate-500">Belum ada data untuk bulan ini.</p>
    {:else}
      <p class="mt-1 text-sm text-slate-600">
        {#if cmp.diff === 0}
          Sama dengan bulan lalu pada tanggal yang sama.
        {:else}
          <strong>{formatRupiah(Math.abs(cmp.diff))}</strong>
          {cmp.diff > 0 ? 'lebih banyak' : 'lebih sedikit'} dari bulan lalu sampai tanggal {cmp.throughDay}.
        {/if}
      </p>
      <CompareChart
        current={cmp.current}
        previous={cmp.previous}
        color={tab === 'expense' ? '#e11d48' : '#059669'}
        label="Grafik kumulatif bulan ini dibanding bulan lalu"
      />
      <p class="mt-1 flex gap-4 text-xs text-slate-500">
        <span class="flex items-center gap-1">
          <i
            class="inline-block size-2 rounded-full {tab === 'expense'
              ? 'bg-rose-600'
              : 'bg-emerald-600'}"
          ></i>Bulan ini
        </span>
        <span class="flex items-center gap-1">
          <i class="inline-block size-2 rounded-full bg-slate-300"></i>Bulan lalu
        </span>
      </p>
    {/if}
  </section>

  {#if rows.length}
    <section class="rounded-2xl bg-white p-4 shadow-sm" aria-label="Komposisi per kategori">
      <h2 class="mb-2 text-sm font-semibold">Komposisi</h2>
      <Donut
        slices={rows.map((r) => ({ value: r.total, color: colorOf(r.categoryId) }))}
        center={formatRupiah(total)}
        label="Komposisi {tab === 'expense' ? 'pengeluaran' : 'pemasukan'} per kategori"
      />
    </section>
  {/if}

  <section class="flex flex-col gap-2" aria-label="Rincian per kategori">
    <h2 class="font-semibold">Per kategori</h2>
    {#each rows as r (r.categoryId ?? 'none')}
      <article class="rounded-xl bg-white p-3 shadow-sm">
        <div class="flex justify-between gap-2">
          <p class="flex min-w-0 items-center gap-2 truncate font-medium">
            <i
              class="inline-block size-3 shrink-0 rounded-full"
              style="background:{colorOf(r.categoryId)}"
            ></i>
            {catLabel(r.categoryId)}
          </p>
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
