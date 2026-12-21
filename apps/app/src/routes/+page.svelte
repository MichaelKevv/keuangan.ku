<script lang="ts">
  import { onMount } from 'svelte';
  import { BRAND } from '@tl/shared';
  import type { Transaction } from '@tl/shared';
  import {
    dayLabel,
    expenseOnDay,
    formatRupiah,
    groupByDay,
    monthFeed,
    monthSummary,
    parseAmount,
    periodOf,
    parseQuickEntry,
    safeToSpend,
    walletBalance,
    type FeedFilter,
  } from '@tl/core';
  import { db } from '#lib/db';
  import { addTransaction, ensureSeed, softDelete } from '#lib/repo';
  import { runDueRecurring } from '#lib/recurring';
  import { live } from '#lib/live.svelte';
  import { settings } from '#lib/settings.svelte';
  import MonthPicker from '#lib/components/MonthPicker.svelte';
  import TransactionEditor from '#lib/components/TransactionEditor.svelte';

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
    { value: 'all', label: 'Semua' },
    { value: 'expense', label: 'Keluar' },
    { value: 'income', label: 'Masuk' },
    { value: 'transfer', label: 'Transfer' },
  ];

  const summary = $derived(monthSummary(txs.current, month, sd));
  const todaySpend = $derived(expenseOnDay(txs.current, now));
  const totalBalance = $derived(
    wallets.current.reduce((sum, w) => sum + walletBalance(w, txs.current), 0),
  );
  const groups = $derived(groupByDay(monthFeed(txs.current, month, filter, sd)));
  const monthBudget = $derived(
    budgets.current.find((b) => b.month === currentMonth && b.categoryId === null),
  );
  const safe = $derived(
    monthBudget
      ? safeToSpend(monthBudget.limit, monthSummary(txs.current, currentMonth, sd).expense, now, sd)
      : null,
  );

  let kind = $state<'expense' | 'income'>('expense');
  let amountText = $state('');
  let categoryId = $state('');
  let walletId = $state('');
  let note = $state('');
  let error = $state('');

  const kindCategories = $derived(categories.current.filter((c) => c.kind === kind && !c.archived));
  const activeWalletId = $derived(walletId || wallets.current[0]?.id || '');
  const activeCategoryId = $derived(
    kindCategories.some((c) => c.id === categoryId) ? categoryId : (kindCategories[0]?.id ?? ''),
  );
  const categoryMap = $derived(new Map(categories.current.map((c) => [c.id, c])));
  const walletName = $derived(new Map(allWallets.current.map((w) => [w.id, w.name])));
  const catOf = (id: string | null) => (id ? categoryMap.get(id) : undefined);

  onMount(() => {
    // Seed dulu, lalu buat transaksi otomatis (gaji/cicilan) yang sudah jatuh tempo.
    void ensureSeed().then(() => runDueRecurring());
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    const amount = parseAmount(amountText);
    if (amount === null) {
      error = 'Nominal tidak valid. Contoh: 15000, 15rb, 1,5jt';
      return;
    }
    if (!activeWalletId) {
      error = 'Belum ada dompet.';
      return;
    }
    error = '';
    await addTransaction({
      kind,
      amount,
      walletId: activeWalletId,
      categoryId: activeCategoryId || null,
      note,
    });
    amountText = '';
    note = '';
  }

  // Input teks cepat ("bensin 20rb bca"): dibaca di perangkat, dengan pratinjau sebelum disimpan.
  let quickText = $state('');
  let quickError = $state('');
  const quick = $derived.by(() => {
    const p = parseQuickEntry(
      quickText,
      wallets.current,
      categories.current.filter((c) => !c.archived),
    );
    if (!p) return null;
    const fallback =
      p.kind === 'transfer'
        ? null
        : (categories.current.find(
            (c) => c.kind === p.kind && c.name === 'Lainnya' && !c.archived,
          ) ?? null);
    return {
      ...p,
      walletId: p.walletId ?? activeWalletId,
      categoryId: p.categoryId ?? fallback?.id ?? null,
    };
  });
  const KIND_LABEL = { expense: 'Pengeluaran', income: 'Pemasukan', transfer: 'Transfer' } as const;

  async function submitQuick(e: SubmitEvent) {
    e.preventDefault();
    if (!quick) {
      quickError = 'Tulis nominalnya, mis. "bensin 20rb bca".';
      return;
    }
    try {
      await addTransaction({
        kind: quick.kind,
        amount: quick.amount,
        walletId: quick.walletId,
        toWalletId: quick.toWalletId,
        categoryId: quick.categoryId,
        note: quick.note,
      });
      quickText = '';
      quickError = '';
    } catch (err) {
      quickError = err instanceof Error ? err.message : 'Terjadi kesalahan';
    }
  }

  const title = (t: Transaction) =>
    t.kind === 'transfer'
      ? `Transfer · ${walletName.get(t.walletId) ?? '?'} → ${walletName.get(t.toWalletId ?? '') ?? '?'}`
      : (catOf(t.categoryId)?.name ?? 'Tanpa kategori');
  const sign = (t: Transaction) => (t.kind === 'income' ? '+' : t.kind === 'expense' ? '-' : '');
  const net = (n: number) => `${n < 0 ? '-' : n > 0 ? '+' : ''}${formatRupiah(Math.abs(n))}`;
</script>

<svelte:head>
  <title>{BRAND.name}</title>
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-md flex-col gap-4 bg-slate-50 p-4 text-slate-900">
  <h1 class="text-xl font-bold">{BRAND.name}</h1>

  <MonthPicker bind:month startDay={sd} />

  <section class="rounded-2xl bg-emerald-600 p-4 text-white shadow-sm" aria-label="Ringkasan">
    <p class="text-sm opacity-80">Pengeluaran bulan ini</p>
    <p class="text-3xl font-bold">{formatRupiah(summary.expense)}</p>
    <dl class="mt-3 grid grid-cols-2 gap-2 text-sm">
      <div>
        <dt class="opacity-80">Pemasukan</dt>
        <dd class="font-semibold">{formatRupiah(summary.income)}</dd>
      </div>
      <div>
        <dt class="opacity-80">Hari ini</dt>
        <dd class="font-semibold">{formatRupiah(todaySpend)}</dd>
      </div>
      <div class="col-span-2">
        <dt class="opacity-80">Total saldo</dt>
        <dd class="font-semibold">{formatRupiah(totalBalance)}</dd>
      </div>
    </dl>
    {#if safe}
      <p class="mt-3 rounded-lg bg-white/15 p-2 text-sm">
        {#if safe.over}
          Anggaran bulan ini terlampaui {formatRupiah(-safe.remaining)}.
        {:else}
          Aman dibelanjakan hari ini: <strong>{formatRupiah(safe.perDay)}</strong>
          <span class="opacity-80">({safe.daysLeft} hari tersisa)</span>
        {/if}
      </p>
    {/if}
  </section>

  <form onsubmit={submitQuick} class="flex flex-col gap-2 rounded-2xl bg-white p-3 shadow-sm">
    <label class="flex flex-col gap-1 text-sm">
      Catat cepat
      <div class="flex gap-2">
        <input
          class="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 px-3"
          placeholder="bensin 20rb bca"
          autocomplete="off"
          enterkeyhint="done"
          bind:value={quickText}
        />
        <button class="min-h-11 rounded-lg bg-emerald-600 px-4 font-semibold text-white">
          Catat
        </button>
      </div>
    </label>
    {#if quick}
      <p class="text-xs text-slate-600" aria-live="polite">
        {KIND_LABEL[quick.kind]} <strong>{formatRupiah(quick.amount)}</strong>
        {#if quick.kind === 'transfer'}
          · {walletName.get(quick.walletId ?? '')} → {walletName.get(quick.toWalletId ?? '')}
        {:else}
          · {catOf(quick.categoryId)?.name ?? 'Tanpa kategori'} · {walletName.get(
            quick.walletId ?? '',
          )}
        {/if}
        {quick.note ? `· "${quick.note}"` : ''}
      </p>
    {/if}
    {#if quickError}<p class="text-sm text-rose-600" role="alert">{quickError}</p>{/if}
  </form>

  <form onsubmit={submit} class="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
    <div class="grid grid-cols-2 gap-2" role="group" aria-label="Jenis transaksi">
      <button
        type="button"
        class="min-h-11 rounded-lg border font-medium {kind === 'expense'
          ? 'border-rose-500 bg-rose-50 text-rose-700'
          : 'border-slate-200'}"
        aria-pressed={kind === 'expense'}
        onclick={() => (kind = 'expense')}
      >
        Pengeluaran
      </button>
      <button
        type="button"
        class="min-h-11 rounded-lg border font-medium {kind === 'income'
          ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
          : 'border-slate-200'}"
        aria-pressed={kind === 'income'}
        onclick={() => (kind = 'income')}
      >
        Pemasukan
      </button>
    </div>

    <label class="flex flex-col gap-1 text-sm">
      Nominal
      <input
        class="min-h-11 rounded-lg border border-slate-300 px-3 text-lg"
        inputmode="decimal"
        autocomplete="off"
        placeholder="15rb / 15000 / 1,5jt"
        bind:value={amountText}
      />
    </label>

    <div class="grid grid-cols-2 gap-2">
      <label class="flex flex-col gap-1 text-sm">
        Kategori
        <select
          class="min-h-11 rounded-lg border border-slate-300 px-2"
          value={activeCategoryId}
          onchange={(e) => (categoryId = e.currentTarget.value)}
        >
          {#each kindCategories as c (c.id)}
            <option value={c.id}>{c.icon} {c.name}</option>
          {/each}
        </select>
      </label>
      <label class="flex flex-col gap-1 text-sm">
        Dompet
        <select
          class="min-h-11 rounded-lg border border-slate-300 px-2"
          value={activeWalletId}
          onchange={(e) => (walletId = e.currentTarget.value)}
        >
          {#each wallets.current as w (w.id)}
            <option value={w.id}>{w.name}</option>
          {/each}
        </select>
      </label>
    </div>

    <label class="flex flex-col gap-1 text-sm">
      Catatan (opsional)
      <input
        class="min-h-11 rounded-lg border border-slate-300 px-3"
        maxlength="500"
        bind:value={note}
      />
    </label>

    {#if error}
      <p class="text-sm text-rose-600" role="alert">{error}</p>
    {/if}

    <button class="min-h-12 rounded-xl bg-emerald-600 font-semibold text-white" type="submit">
      Simpan
    </button>
  </form>

  <div class="grid grid-cols-4 gap-1" role="group" aria-label="Filter jenis transaksi">
    {#each FILTERS as f (f.value)}
      <button
        class="min-h-11 rounded-lg text-sm font-medium {filter === f.value
          ? 'bg-emerald-600 text-white'
          : 'bg-white text-slate-600'}"
        aria-pressed={filter === f.value}
        onclick={() => (filter = f.value)}
      >
        {f.label}
      </button>
    {/each}
  </div>

  <section aria-label="Daftar transaksi" class="flex flex-col gap-4">
    {#each groups as g (g.day)}
      <div class="flex flex-col gap-2">
        <h2 class="flex justify-between px-1 text-sm font-semibold text-slate-600">
          <span>{dayLabel(g.day, now)}</span>
          <span class={g.net < 0 ? 'text-rose-600' : g.net > 0 ? 'text-emerald-600' : ''}>
            {net(g.net)}
          </span>
        </h2>
        {#each g.items as t (t.id)}
          {#if editingId === t.id}
            <TransactionEditor
              tx={t}
              wallets={allWallets.current.filter((w) => !w.archived || w.id === t.walletId)}
              categories={categories.current}
              onclose={() => (editingId = null)}
            />
          {:else}
            <article class="flex items-center gap-1 rounded-xl bg-white p-1 shadow-sm">
              <button
                class="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left"
                aria-label="Ubah transaksi {title(t)}"
                onclick={() => (editingId = t.id)}
              >
                <span class="text-2xl" aria-hidden="true">{catOf(t.categoryId)?.icon ?? '↔️'}</span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate font-medium">{title(t)}</span>
                  <span class="block truncate text-xs text-slate-500">
                    {walletName.get(t.walletId) ?? ''}{t.note ? ` · ${t.note}` : ''}
                  </span>
                </span>
                <span
                  class="font-semibold {t.kind === 'income'
                    ? 'text-emerald-600'
                    : t.kind === 'expense'
                      ? 'text-rose-600'
                      : 'text-slate-600'}"
                >
                  {sign(t)}{formatRupiah(t.amount)}
                </span>
              </button>
              <button
                class="min-h-11 min-w-11 rounded-lg text-slate-400"
                aria-label="Hapus transaksi {title(t)}"
                onclick={() => softDelete('transaction', t.id)}
              >
                ✕
              </button>
            </article>
          {/if}
        {/each}
      </div>
    {:else}
      <p class="rounded-xl bg-white p-4 text-center text-sm text-slate-500">
        Tidak ada transaksi untuk bulan dan filter ini.
      </p>
    {/each}
  </section>
</main>
