<script lang="ts">
  import { nameOf, t as _ } from '@tl/core';
  import type { Component } from 'svelte';
  import type { Transaction } from '@tl/shared';
  import {
    formatRupiah,
    groupByDay,
    isBaseCurrency,
    monthFeed,
    monthSummary,
    periodOf,
    rollup,
    walletBalance,
    type DebtMove,
    type FeedFilter,
  } from '@tl/core';
  import { db } from '#lib/db';
  import { loadDebtMoves } from '#lib/debtmoves';
  import { live } from '#lib/live.svelte';
  import { settings } from '#lib/settings.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';
  import TransactionDays from '#lib/components/TransactionDays.svelte';
  import MonthPicker from '#lib/components/MonthPicker.svelte';

  /** Kalender dimuat saat pertama dipilih (tidak menambah JS awal). */
  let MonthCalendar = $state<Component<{
    txs: Transaction[];
    month: string;
    startDay: number;
    selected: string | null;
  }> | null>(null);
  let view = $state<'list' | 'calendar'>('list');
  let selectedDay = $state<string | null>(null);
  let query = $state('');

  const wallets = live(
    () => db.wallets.filter((w) => w.deletedAt === null && !w.archived).sortBy('sortOrder'),
    [],
  );
  const allWallets = live(() => db.wallets.filter((w) => w.deletedAt === null).toArray(), []);
  const categories = live(() => db.categories.filter((c) => c.deletedAt === null).toArray(), []);
  const txs = live(() => db.transactions.filter((t) => t.deletedAt === null).toArray(), []);

  /** Uang pinjaman: ikut saldo dan daftar, tidak ikut ringkasan keluar/masuk. */
  const moves = live(loadDebtMoves, []);
  const rows = $derived<(Transaction | DebtMove)[]>([...txs.current, ...moves.current]);

  const now = Date.now();
  const sd = $derived(settings.startDay);
  let month = $state(periodOf(now, settings.startDay));
  let filter = $state<FeedFilter>('all');

  const FILTERS: { value: FeedFilter; label: string }[] = [
    { value: 'all', label: _('Semua') },
    { value: 'expense', label: _('Keluar') },
    { value: 'income', label: _('Masuk') },
    { value: 'transfer', label: _('Transfer') },
  ];

  const summary = $derived(monthSummary(txs.current, month, sd));
  const totalBalance = $derived(
    wallets.current
      .filter(isBaseCurrency)
      .reduce((sum, w) => sum + walletBalance(w, txs.current, moves.current), 0),
  );
  /** Pencarian mencakup semua bulan; tanpa kata kunci hanya bulan yang dipilih. */
  const q = $derived(query.trim().toLowerCase());
  const found = $derived.by(() => {
    if (!q) return [];
    const up = rollup(categories.current);
    return rows
      .filter(
        (t) =>
          (filter === 'all' || t.kind === filter) &&
          [
            t.note,
            'debt' in t ? t.debt.title : '',
            catName(t.categoryId),
            catName(up(t.categoryId)),
            walletName.get(t.walletId),
            t.toWalletId ? walletName.get(t.toWalletId) : '',
          ].some((s) => s?.toLowerCase().includes(q)),
      )
      .sort((a, b) => b.occurredAt - a.occurredAt);
  });
  const PAGE = 100;
  let limit = $state(PAGE);
  $effect(() => {
    void [q, filter];
    limit = PAGE;
  });
  const foundTotal = (kind: 'expense' | 'income') =>
    found.reduce((sum, t) => sum + (t.kind === kind && isBaseCurrency(t) ? t.amount : 0), 0);
  const groups = $derived.by(() => {
    if (q) return groupByDay(found.slice(0, limit));
    const all = groupByDay(monthFeed(rows, month, filter, sd));
    return selectedDay ? all.filter((g) => g.day === selectedDay) : all;
  });
  // Ganti bulan = lepas saringan tanggal.
  $effect(() => {
    void month;
    selectedDay = null;
  });
  async function showView(v: 'list' | 'calendar') {
    if (v === 'calendar' && !MonthCalendar) {
      MonthCalendar = (await import('#lib/components/MonthCalendar.svelte')).default;
    }
    view = v;
    if (v === 'list') selectedDay = null;
  }
  const countOf = (kind: FeedFilter) => monthFeed(txs.current, month, kind, sd).length;

  const stats = $derived([
    {
      label: _('Pengeluaran'),
      value: summary.expense,
      tone: 'text-expense',
      hint: _('{0} transaksi', countOf('expense')),
    },
    {
      label: _('Pemasukan'),
      value: summary.income,
      tone: 'text-income',
      hint: _('{0} transaksi', countOf('income')),
    },
    {
      label: _('Total saldo'),
      value: totalBalance,
      tone: '',
      hint: _('{0} dompet aktif', wallets.current.length),
    },
  ]);
  /** Panjang angka terpanjang: ukuran huruf ketiga kotak mengikutinya agar tidak terpotong. */
  const statChars = $derived(Math.max(...stats.map((s) => formatRupiah(s.value).length)));

  const categoryMap = $derived(new Map(categories.current.map((c) => [c.id, c])));
  const walletName = $derived(new Map(allWallets.current.map((w) => [w.id, nameOf(w)])));
  const catName = (id: string | null) => {
    const c = id ? categoryMap.get(id) : undefined;
    return c ? nameOf(c) : undefined;
  };
</script>

<svelte:head>
  <title>{_('Riwayat')}</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <h1>{_('Riwayat')}</h1>
    <div class="hidden w-72 lg:block">
      <MonthPicker bind:month startDay={sd} />
    </div>
  </header>

  <!-- Bulan yang dipilih -->
  <section class="flex flex-col gap-3" aria-label={_('Ringkasan bulan')}>
    <div class="lg:hidden">
      <MonthPicker bind:month startDay={sd} />
    </div>
    <dl
      style="--n:{statChars}"
      class="card grid divide-y divide-line xl:grid-cols-3 xl:gap-4 xl:divide-y-0 xl:border-0 xl:bg-transparent xl:shadow-none"
    >
      {#each stats as s (s.label)}
        <div
          class="flex min-w-0 items-center xl:[container-type:inline-size] justify-between gap-3 px-4 py-3 xl:flex-col xl:items-stretch xl:justify-start xl:gap-0 xl:rounded-xl xl:border xl:border-line xl:bg-surface xl:p-5 xl:shadow-[var(--shadow)]"
        >
          <dt class="text-xs font-medium text-muted xl:text-sm">{s.label}</dt>
          <dd
            class="num truncate text-[0.9375rem] font-bold xl:mt-2 xl:text-[length:min(1.75rem,calc(100cqi/var(--n)/0.6))] xl:font-extrabold {s.tone}"
          >
            {formatRupiah(s.value)}
          </dd>
          <dd class="mt-1 hidden text-xs text-muted xl:mt-auto xl:block xl:pt-3">{s.hint}</dd>
        </div>
      {/each}
    </dl>
    <a href="/reports" class="card flex min-h-13 items-center gap-3 px-4 lg:hidden">
      <Icon svg={icons.chart} class="text-muted" />
      <span class="flex-1 font-medium">{_('Grafik dan perbandingan bulan')}</span>
      <Icon svg={icons.right} size={18} class="text-muted" />
    </a>
  </section>

  <section class="flex flex-col gap-3" aria-labelledby="tx-title">
    <div class="flex flex-wrap items-center gap-3">
      <h2 id="tx-title" class="sr-only text-lg font-bold lg:not-sr-only lg:mr-auto">
        {_('Transaksi')}
      </h2>
      <label class="relative order-2 min-w-0 flex-1 lg:order-none lg:w-48 lg:flex-none">
        <span class="sr-only">{_('Cari transaksi')}</span>
        <Icon
          svg={icons.search}
          size={18}
          class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
        />
        <input
          class="field pl-9"
          type="search"
          placeholder={_('Cari di semua bulan…')}
          bind:value={query}
        />
      </label>
      <div
        class="seg order-1 w-full lg:order-none lg:w-[18rem]"
        role="group"
        aria-label={_('Filter jenis transaksi')}
      >
        {#each FILTERS as f (f.value)}
          <button aria-pressed={filter === f.value} onclick={() => (filter = f.value)}>
            {f.label}
          </button>
        {/each}
      </div>
      <div
        class="seg order-3 w-auto shrink-0 lg:order-none"
        role="group"
        aria-label={_('Tampilan')}
      >
        <button
          class="px-3"
          aria-pressed={view === 'list'}
          aria-label={_('Daftar')}
          title={_('Daftar')}
          onclick={() => showView('list')}
        >
          <Icon svg={icons.list} size={18} />
        </button>
        <button
          class="px-3"
          aria-pressed={view === 'calendar'}
          aria-label={_('Kalender')}
          title={_('Kalender')}
          onclick={() => showView('calendar')}
        >
          <Icon svg={icons.calendar} size={18} />
        </button>
      </div>
    </div>

    {#if q && found.length}
      <p class="num text-sm text-muted" role="status">
        {_('{0} transaksi di semua bulan', found.length)}
        {#if foundTotal('expense')}· {_('keluar {0}', formatRupiah(foundTotal('expense')))}{/if}
        {#if foundTotal('income')}· {_('masuk {0}', formatRupiah(foundTotal('income')))}{/if}
      </p>
    {/if}

    {#if view === 'calendar' && MonthCalendar && !q}
      <MonthCalendar txs={txs.current} {month} startDay={sd} bind:selected={selectedDay} />
      {#if selectedDay}
        <p class="-mb-1 text-xs text-muted">
          {_('Menampilkan satu hari. Ketuk tanggalnya lagi untuk semua.')}
        </p>
      {/if}
    {/if}

    {#if groups.length}
      <div class="@container flex flex-col gap-3">
        <div
          class="hidden grid-cols-[2.5rem_minmax(0,1fr)_7rem_8rem] @3xl:grid-cols-[2.5rem_minmax(0,1fr)_11rem_10rem] gap-3 px-4 text-xs font-medium text-muted @lg:grid"
          aria-hidden="true"
        >
          <span></span><span>{_('Kategori & catatan')}</span><span>{_('Dompet')}</span><span
            class="text-right"
          >
            {_('Nominal')}
          </span>
        </div>
        <TransactionDays
          {groups}
          wallets={allWallets.current}
          categories={categories.current}
          {now}
        />
        {#if q && found.length > limit}
          <button class="btn btn-secondary" onclick={() => (limit += PAGE)}>
            {_('Tampilkan lebih banyak')}
          </button>
        {/if}
      </div>
    {:else}
      <p class="empty">
        {q
          ? _('Tidak ada transaksi yang cocok dengan pencarian.')
          : selectedDay
            ? _('Tidak ada transaksi di tanggal ini.')
            : filter === 'all'
              ? _('Belum ada transaksi di bulan ini. Ketuk Catat untuk mulai.')
              : _('Tidak ada transaksi untuk filter ini.')}
      </p>
    {/if}
  </section>
</main>
