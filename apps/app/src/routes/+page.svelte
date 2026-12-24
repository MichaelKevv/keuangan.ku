<script lang="ts">
  import { nameOf, t as _, dateLocale } from '@tl/core';
  import { onMount, type Component } from 'svelte';
  import { BRAND } from '@tl/shared/brand';
  import type { Transaction } from '@tl/shared';
  import {
    dayLabel,
    expenseOnDay,
    formatMoney,
    formatRupiah,
    groupByDay,
    monthFeed,
    monthSummary,
    periodOf,
    safeToSpend,
    walletBalance,
    type FeedFilter,
  } from '@tl/core';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import { settings } from '#lib/settings.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';
  import MonthPicker from '#lib/components/MonthPicker.svelte';

  // Formulir rinci hanya tampil inline di web; di HP lewat tombol Catat (lembar input).
  let EntryForm = $state<Component | null>(null);
  /** Kalender dimuat saat pertama dipilih (tidak menambah JS awal Beranda). */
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
  const budgets = live(() => db.budgets.filter((b) => b.deletedAt === null).toArray(), []);

  const now = Date.now();
  const sd = settings.startDay;
  const currentMonth = periodOf(now, sd);
  let month = $state(currentMonth);
  let filter = $state<FeedFilter>('all');
  let editingId = $state<string | null>(null);

  const FILTERS: { value: FeedFilter; label: string }[] = [
    { value: 'all', label: _('Semua') },
    { value: 'expense', label: _('Keluar') },
    { value: 'income', label: _('Masuk') },
    { value: 'transfer', label: _('Transfer') },
  ];

  const todayText = new Intl.DateTimeFormat(dateLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Jakarta',
  }).format(now);

  const summary = $derived(monthSummary(txs.current, month, sd));
  const todaySpend = $derived(expenseOnDay(txs.current, now));
  const totalBalance = $derived(
    wallets.current.reduce((sum, w) => sum + walletBalance(w, txs.current), 0),
  );
  const groups = $derived.by(() => {
    const q = query.trim().toLowerCase();
    const feed = monthFeed(txs.current, month, filter, sd).filter(
      (t) =>
        !q ||
        t.note.toLowerCase().includes(q) ||
        (catName(t.categoryId)?.toLowerCase().includes(q) ?? false) ||
        (walletName.get(t.walletId)?.toLowerCase().includes(q) ?? false),
    );
    const all = groupByDay(feed);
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

  // "Aman dibelanjakan" selalu tentang hari ini (periode berjalan), apa pun bulan yang sedang dilihat.
  const monthBudget = $derived(
    budgets.current.find((b) => b.month === currentMonth && b.categoryId === null),
  );
  const spentNow = $derived(monthSummary(txs.current, currentMonth, sd).expense);
  const safe = $derived(monthBudget ? safeToSpend(monthBudget.limit, spentNow, now, sd) : null);
  const budgetPct = $derived(
    monthBudget && monthBudget.limit > 0 ? Math.min(100, (spentNow / monthBudget.limit) * 100) : 0,
  );

  const categoryMap = $derived(new Map(categories.current.map((c) => [c.id, c])));
  const walletName = $derived(new Map(allWallets.current.map((w) => [w.id, nameOf(w)])));
  const catOf = (id: string | null) => (id ? categoryMap.get(id) : undefined);
  const catName = (id: string | null) => {
    const c = catOf(id);
    return c ? nameOf(c) : undefined;
  };

  onMount(() => {
    if (matchMedia('(min-width: 64rem)').matches) {
      void import('#lib/components/EntryForm.svelte').then((m) => (EntryForm = m.default));
    }
    // Seed dulu, lalu buat transaksi otomatis (gaji/cicilan) yang sudah jatuh tempo.
    // repo dimuat lazy: skema Zod-nya (±24 KB) tidak ikut JS awal Beranda.
    void import('#lib/repo')
      .then((m) => m.ensureSeed())
      .then(() => import('#lib/recurring'))
      .then((m) => m.runDueRecurring());
    // Status premium untuk batas paket gratis (lazy: tidak menambah JS awal).
    void import('#lib/billing').then((m) => m.refreshPlan());
    // Android: catat notifikasi bank/e-wallet yang menumpuk saat aplikasi tertutup.
    if (
      (
        globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }
      ).Capacitor?.isNativePlatform?.()
    ) {
      void import('#lib/native').then((m) => m.runAutoCapture());
    }
  });

  const title = (t: Transaction) =>
    t.kind === 'transfer'
      ? `${walletName.get(t.walletId) ?? '?'} → ${walletName.get(t.toWalletId ?? '') ?? '?'}`
      : (catName(t.categoryId) ?? _('Tanpa kategori'));
  const sign = (t: Transaction) => (t.kind === 'income' ? '+' : t.kind === 'expense' ? '−' : '');
  const toneOf = (t: Transaction) =>
    t.kind === 'income' ? 'text-income' : t.kind === 'expense' ? 'text-fg' : 'text-muted';
  const net = (n: number) => `${n < 0 ? '−' : n > 0 ? '+' : ''}${formatRupiah(Math.abs(n))}`;
</script>

<svelte:head>
  <title>{BRAND.name}</title>
</svelte:head>

<main class="page">
  <div class="home">
    <header class="a-head page-head">
      <div>
        <h1>{_('Beranda')}</h1>
        <p class="text-sm text-muted first-letter:uppercase">{todayText}</p>
      </div>
      <div class="hidden w-72 lg:block">
        <MonthPicker bind:month startDay={sd} />
      </div>
    </header>

    <!-- Hari ini: satu angka yang menjawab "boleh belanja berapa?" -->
    <section class="a-hero hero flex flex-col gap-1 p-5 lg:p-6" aria-labelledby="safe-title">
      <h2 id="safe-title" class="text-sm font-medium text-white/75">
        {_('Aman dibelanjakan hari ini')}
      </h2>
      {#if safe && !safe.over}
        <p class="num text-[2.5rem] leading-tight font-extrabold tracking-tight">
          {formatRupiah(safe.perDay)}
        </p>
        <p class="text-sm text-white/75">
          {_('Sisa anggaran')}
          <span class="num font-semibold text-white">
            {formatRupiah(safe.remaining)}
          </span>
          {_('untuk {0} hari', safe.daysLeft)}
        </p>
      {:else if safe}
        <p class="num text-[2.5rem] leading-tight font-extrabold tracking-tight text-[#fda4af]">
          {_('Rp 0')}
        </p>
        <p class="text-sm text-white/80">
          {_('Anggaran bulan ini terlampaui')}
          <span class="num font-semibold text-white">{formatRupiah(-safe.remaining)}</span>.
        </p>
      {:else}
        <p class="text-lg font-bold">{_('Belum ada anggaran bulan ini')}</p>
        <p class="text-sm text-white/75">
          {_('Atur batas pengeluaran, nanti batas aman per hari muncul di sini.')}
        </p>
        <a href="/budget" class="btn mt-3 self-start bg-white text-ink hover:bg-white/90">
          {_('Atur anggaran')}
        </a>
      {/if}
      {#if monthBudget}
        <div
          class="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15"
          role="progressbar"
          aria-label={_('Anggaran terpakai')}
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow={Math.round(budgetPct)}
        >
          <div
            class="h-full rounded-full {safe?.over ? 'bg-[#fda4af]' : 'bg-sky'}"
            style="width:{budgetPct}%"
          ></div>
        </div>
      {/if}
      <div class="mt-3 flex items-center justify-between border-t border-white/15 pt-3 text-sm">
        <span class="text-white/75">{_('Keluar hari ini')}</span>
        <span class="num font-semibold">{formatRupiah(todaySpend)}</span>
      </div>
    </section>

    <!-- Catat: di HP hanya kolom cepat (formulir rinci lewat tombol Catat), di web formulir lengkap. -->
    <section class="a-side card flex flex-col gap-4 p-4 lg:p-5" aria-label={_('Catat transaksi')}>
      <h2 class="hidden text-base font-bold lg:block">{_('Catat transaksi')}</h2>
      <!-- Dimuat lazy (parser + kamus kata kunci) agar JS awal Beranda tetap di bawah 100 KB. -->
      <div class="min-h-[6.5rem]">
        {#await import('#lib/components/QuickEntry.svelte') then m}<m.default />{/await}
      </div>
      <div class="hidden border-t border-line pt-4 lg:block">
        {#if EntryForm}<EntryForm />{/if}
      </div>
    </section>

    <!-- Bulan yang dipilih -->
    <section class="a-stats flex flex-col gap-3" aria-label={_('Ringkasan bulan')}>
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
    </section>

    <section class="a-list flex flex-col gap-3" aria-labelledby="tx-title">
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
            placeholder={_('Cari catatan, kategori…')}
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

      {#if view === 'calendar' && MonthCalendar}
        <MonthCalendar txs={txs.current} {month} startDay={sd} bind:selected={selectedDay} />
        {#if selectedDay}
          <p class="-mb-1 text-xs text-muted">
            {_('Menampilkan satu hari. Ketuk tanggalnya lagi untuk semua.')}
          </p>
        {/if}
      {/if}

      <div
        class="hidden grid-cols-[2.5rem_minmax(0,1fr)_7rem_8rem] xl:grid-cols-[2.5rem_minmax(0,1fr)_11rem_10rem] gap-3 px-4 text-xs font-medium text-muted lg:grid"
        aria-hidden="true"
      >
        <span></span><span>{_('Kategori & catatan')}</span><span>{_('Dompet')}</span><span
          class="text-right"
        >
          {_('Nominal')}
        </span>
      </div>

      {#each groups as g (g.day)}
        <div class="flex flex-col gap-1.5">
          <h3 class="flex justify-between px-1 text-xs font-semibold text-muted lg:px-4">
            <span>{dayLabel(g.day, now)}</span>
            <span class="num {g.net < 0 ? 'text-expense' : g.net > 0 ? 'text-income' : ''}">
              {net(g.net)}
            </span>
          </h3>
          <ul class="card divide-y divide-line overflow-hidden">
            {#each g.items as t (t.id)}
              <li>
                {#if editingId === t.id}
                  <div class="p-2">
                    {#await import('#lib/components/TransactionEditor.svelte') then m}
                      <m.default
                        tx={t}
                        wallets={allWallets.current.filter(
                          (w) => !w.archived || w.id === t.walletId,
                        )}
                        categories={categories.current}
                        onclose={() => (editingId = null)}
                      />
                    {/await}
                  </div>
                {:else}
                  <button
                    class="grid min-h-15 w-full grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-surface-2 lg:grid-cols-[2.5rem_minmax(0,1fr)_7rem_8rem] xl:grid-cols-[2.5rem_minmax(0,1fr)_11rem_10rem] lg:px-4"
                    onclick={() => (editingId = t.id)}
                  >
                    <span
                      class="flex size-10 items-center justify-center rounded-full bg-surface-2 text-lg"
                      style={catOf(t.categoryId)
                        ? `background:color-mix(in srgb, ${catOf(t.categoryId)?.color} 18%, transparent)`
                        : ''}
                      aria-hidden="true"
                    >
                      {#if t.kind === 'transfer'}<Icon
                          svg={icons.transfer}
                          size={18}
                          class="text-muted"
                        />{:else}{catOf(t.categoryId)?.icon ?? '•'}{/if}
                    </span>
                    <span class="min-w-0">
                      <span class="sr-only">{_('Ubah transaksi:')}</span>
                      <span class="block truncate text-sm font-semibold">
                        {t.kind === 'transfer' ? _('Transfer · ') : ''}{title(t)}
                      </span>
                      <span class="block truncate text-xs text-muted lg:hidden">
                        {walletName.get(t.walletId) ?? ''}{t.note ? ` · ${t.note}` : ''}
                      </span>
                      {#if t.note}
                        <span class="hidden truncate text-xs text-muted lg:block">{t.note}</span>
                      {/if}
                    </span>
                    <span class="hidden truncate text-sm text-muted lg:block">
                      {walletName.get(t.walletId) ?? ''}
                    </span>
                    <span class="num text-right text-sm font-bold {toneOf(t)}">
                      {sign(t)}{formatMoney(t.amount, t.currency)}
                    </span>
                  </button>
                {/if}
              </li>
            {/each}
          </ul>
        </div>
      {:else}
        <p class="empty">
          {query.trim()
            ? _('Tidak ada transaksi yang cocok dengan pencarian.')
            : selectedDay
              ? _('Tidak ada transaksi di tanggal ini.')
              : filter === 'all'
                ? _('Belum ada transaksi di bulan ini. Ketuk Catat untuk mulai.')
                : _('Tidak ada transaksi untuk filter ini.')}
        </p>
      {/each}
    </section>
  </div>
</main>

<style>
  /* HP: satu kolom berurutan. Web: kiri = bulan (ringkasan + transaksi), kanan = hari ini. */
  .home {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  .a-head {
    order: 1;
  }
  .a-hero {
    order: 2;
  }
  .a-side {
    order: 3;
  }
  .a-stats {
    order: 4;
  }
  .a-list {
    order: 5;
  }
  @media (min-width: 64rem) {
    .home {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 23rem;
      grid-template-rows: auto auto auto auto 1fr;
      grid-template-areas:
        'head  head'
        'stats hero'
        'list  hero'
        'list  side'
        'list  .';
      gap: 1.5rem 2rem;
      align-items: start;
    }
    .a-head {
      grid-area: head;
    }
    .a-hero {
      grid-area: hero;
    }
    .a-side {
      grid-area: side;
    }
    .a-stats {
      grid-area: stats;
    }
    .a-list {
      grid-area: list;
    }
  }
</style>
