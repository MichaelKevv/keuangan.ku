<script lang="ts">
  import { nameOf, t as _ } from '@tl/core';
  import {
    categoryBreakdown,
    formatRupiah,
    groupShares,
    monthCompare,
    monthOf,
    monthSummary,
    periodOf,
    rollup,
    transactionsToCsv,
  } from '@tl/core';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import { settings } from '#lib/settings.svelte';
  import MonthPicker from '#lib/components/MonthPicker.svelte';
  import Donut from '#lib/components/Donut.svelte';
  import CompareChart from '#lib/components/CompareChart.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';

  const sd = $derived(settings.startDay);
  let month = $state(periodOf(Date.now(), settings.startDay));
  let tab = $state<'expense' | 'income'>('expense');

  const categories = live(() => db.categories.filter((c) => c.deletedAt === null).toArray(), []);
  const wallets = live(() => db.wallets.filter((w) => w.deletedAt === null).toArray(), []);
  const txs = live(() => db.transactions.filter((t) => t.deletedAt === null).toArray(), []);

  const summary = $derived(monthSummary(txs.current, month, sd));
  const rows = $derived(
    groupShares(categoryBreakdown(txs.current, month, tab, sd), rollup(categories.current)),
  );
  const now = Date.now();
  const cmp = $derived(monthCompare(txs.current, month, tab, now, sd));
  const total = $derived(rows.reduce((sum, r) => sum + r.total, 0));
  const catOf = (id: string | null) => categories.current.find((c) => c.id === id);

  const catLabel = (id: string | null) => {
    const c = catOf(id);
    return c ? `${c.icon} ${nameOf(c)}` : _('Tanpa kategori');
  };
  const colorOf = (id: string | null) => catOf(id)?.color ?? '#94a3b8';

  let exportError = $state('');
  async function exportCsv() {
    const csv = transactionsToCsv(txs.current, wallets.current, categories.current);
    try {
      const { downloadText } = await import('#lib/download');
      await downloadText(`transaksi-${monthOf(Date.now())}.csv`, csv, 'text/csv;charset=utf-8');
      exportError = '';
    } catch (e) {
      exportError = e instanceof Error ? e.message : _('Terjadi kesalahan');
    }
  }
</script>

<svelte:head>
  <title>{_('Ringkasan')}</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <h1>{_('Ringkasan')}</h1>
    <div class="flex items-center gap-3">
      <div class="hidden w-72 lg:block"><MonthPicker bind:month startDay={sd} /></div>
      <button class="btn btn-secondary hidden lg:inline-flex" onclick={exportCsv}>
        <Icon svg={icons.download} size={18} />{_('Ekspor CSV')}
      </button>
    </div>
  </header>
  {#if exportError}<p class="notice notice-error" role="alert">{exportError}</p>{/if}
  <div class="lg:hidden"><MonthPicker bind:month startDay={sd} /></div>

  <dl
    class="card grid divide-y divide-line lg:grid-cols-3 lg:gap-4 lg:divide-y-0 lg:border-0 lg:bg-transparent lg:shadow-none"
    aria-label={_('Ringkasan bulan')}
  >
    {#each [{ label: _('Masuk'), value: summary.income, tone: 'text-income' }, { label: _('Keluar'), value: summary.expense, tone: 'text-expense' }, { label: _('Selisih'), value: summary.income - summary.expense, tone: '' }] as s (s.label)}
      <div
        class="flex min-w-0 items-center justify-between gap-3 px-4 py-3 lg:block lg:rounded-xl lg:border lg:border-line lg:bg-surface lg:p-5 lg:shadow-[var(--shadow)]"
      >
        <dt class="text-xs font-medium text-muted lg:text-sm">{s.label}</dt>
        <dd
          class="num truncate text-[0.9375rem] font-bold lg:mt-1 lg:text-xl lg:font-extrabold xl:text-[1.75rem] {s.tone}"
        >
          {formatRupiah(s.value)}
        </dd>
      </div>
    {/each}
  </dl>

  <div class="seg lg:w-80" role="group" aria-label={_('Jenis laporan')}>
    {#each [['expense', _('Pengeluaran')], ['income', _('Pemasukan')]] as const as [k, label] (k)}
      <button data-tone={k} aria-pressed={tab === k} onclick={() => (tab = k)}>{label}</button>
    {/each}
  </div>

  <div class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-6">
    <section class="card p-4 lg:p-6" aria-labelledby="cmp-title">
      <h2 id="cmp-title" class="section-title">{_('Dibanding bulan lalu')}</h2>
      {#if cmp.throughDay === 0}
        <p class="mt-2 text-sm text-muted">{_('Belum ada data untuk bulan ini.')}</p>
      {:else}
        <p class="mt-1 text-sm text-muted">
          {#if cmp.diff === 0}
            {_('Sama dengan bulan lalu pada tanggal yang sama.')}
          {:else}
            <strong class="num text-fg">{formatRupiah(Math.abs(cmp.diff))}</strong>
            {_(
              '{0} dari bulan lalu sampai tanggal {1}.',
              cmp.diff > 0 ? _('lebih banyak') : _('lebih sedikit'),
              cmp.throughDay,
            )}
          {/if}
        </p>
        <div class="mt-4">
          <CompareChart
            current={cmp.current}
            previous={cmp.previous}
            color={tab === 'expense' ? 'var(--expense)' : 'var(--income)'}
            label={_('Grafik kumulatif bulan ini dibanding bulan lalu')}
          />
        </div>
        <p class="mt-2 flex gap-4 text-xs text-muted">
          <span class="flex items-center gap-1.5">
            <i
              class="inline-block size-2 rounded-full {tab === 'expense'
                ? 'bg-expense'
                : 'bg-income'}"
            ></i>{_('Bulan ini')}
          </span>
          <span class="flex items-center gap-1.5">
            <i class="inline-block size-2 rounded-full bg-line-strong"></i>{_('Bulan lalu')}
          </span>
        </p>
      {/if}
    </section>

    <section class="card p-4 lg:p-6" aria-labelledby="mix-title">
      <h2 id="mix-title" class="section-title">{_('Komposisi')}</h2>
      {#if rows.length}
        <div class="mt-3">
          <Donut
            slices={rows.map((r) => ({ value: r.total, color: colorOf(r.categoryId) }))}
            center={formatRupiah(total)}
            label={_(
              'Komposisi {0} per kategori',
              tab === 'expense' ? _('Pengeluaran') : _('Pemasukan'),
            )}
          />
        </div>
      {:else}
        <p class="mt-2 text-sm text-muted">{_('Belum ada data bulan ini.')}</p>
      {/if}
    </section>
  </div>

  <section class="flex flex-col gap-2" aria-labelledby="cat-title">
    <h2 id="cat-title" class="section-title">{_('Per kategori')}</h2>
    {#if rows.length}
      <ul class="card divide-y divide-line">
        {#each rows as r (r.categoryId ?? 'none')}
          <li
            class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 p-3 lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_3.5rem_9rem] lg:px-5"
          >
            <p class="flex min-w-0 items-center gap-2 truncate text-sm font-semibold">
              <i
                class="inline-block size-2.5 shrink-0 rounded-full"
                style="background:{colorOf(r.categoryId)}"
              ></i>
              {catLabel(r.categoryId)}
              <span class="num font-medium text-muted lg:hidden">{Math.round(r.share * 100)}%</span>
            </p>
            <p class="num text-right text-sm font-bold lg:order-last">{formatRupiah(r.total)}</p>
            <div class="track col-span-2 h-1.5 lg:col-span-1">
              <div
                class="h-full rounded-full"
                style="width:{(r.share * 100).toFixed(1)}%;background:{colorOf(r.categoryId)}"
              ></div>
            </div>
            <p class="num hidden text-right text-xs text-muted lg:block">
              {Math.round(r.share * 100)}%
            </p>
            {#if r.children.length}
              <ul class="order-last col-span-full flex flex-col gap-1 pl-4.5 text-xs text-muted">
                {#each r.children as c (c.categoryId)}
                  <li class="flex justify-between gap-3">
                    <span class="truncate">
                      {c.categoryId === r.categoryId ? _('Lainnya') : catLabel(c.categoryId)}
                    </span>
                    <span class="num">{formatRupiah(c.total)}</span>
                  </li>
                {/each}
              </ul>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="empty">{_('Belum ada data bulan ini.')}</p>
    {/if}
  </section>

  <button class="btn btn-secondary min-h-12 lg:hidden" onclick={exportCsv}>
    <Icon svg={icons.download} size={18} />{_('Ekspor semua transaksi (CSV)')}
  </button>
</main>
