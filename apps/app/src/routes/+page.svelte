<script lang="ts">
  import { onMount } from 'svelte';
  import { BRAND } from '@tl/shared';
  import {
    formatRupiah,
    monthOf,
    monthSummary,
    parseAmount,
    safeToSpend,
    walletBalance,
  } from '@tl/core';
  import { db } from '#lib/db';
  import { addTransaction, ensureSeed, softDelete } from '#lib/repo';
  import { live } from '#lib/live.svelte';
  import AccountBar from '#lib/components/AccountBar.svelte';

  const wallets = live(
    () => db.wallets.filter((w) => w.deletedAt === null && !w.archived).sortBy('sortOrder'),
    [],
  );
  const categories = live(() => db.categories.filter((c) => c.deletedAt === null).toArray(), []);
  const txs = live(
    () =>
      db.transactions
        .orderBy('occurredAt')
        .reverse()
        .filter((t) => t.deletedAt === null)
        .toArray(),
    [],
  );
  const budgets = live(() => db.budgets.filter((b) => b.deletedAt === null).toArray(), []);

  const now = Date.now();
  const month = monthOf(now);
  const summary = $derived(monthSummary(txs.current, month));
  const totalBalance = $derived(
    wallets.current.reduce((sum, w) => sum + walletBalance(w, txs.current), 0),
  );
  const monthBudget = $derived(
    budgets.current.find((b) => b.month === month && b.categoryId === null),
  );
  const safe = $derived(monthBudget ? safeToSpend(monthBudget.limit, summary.expense, now) : null);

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
  const categoryName = $derived(new Map(categories.current.map((c) => [c.id, c])));
  const catOf = (id: string | null) => (id ? categoryName.get(id) : undefined);

  onMount(() => {
    ensureSeed();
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

  const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' });
</script>

<svelte:head>
  <title>{BRAND.name}</title>
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-md flex-col gap-4 bg-slate-50 p-4 text-slate-900">
  <header class="flex items-baseline justify-between">
    <h1 class="text-xl font-bold">{BRAND.name}</h1>
    <span class="text-sm text-slate-500">{month}</span>
  </header>

  <AccountBar />

  <section class="rounded-2xl bg-emerald-600 p-4 text-white shadow-sm" aria-label="Ringkasan">
    <p class="text-sm opacity-80">Total saldo</p>
    <p class="text-3xl font-bold">{formatRupiah(totalBalance)}</p>
    <dl class="mt-3 grid grid-cols-2 gap-2 text-sm">
      <div>
        <dt class="opacity-80">Pemasukan</dt>
        <dd class="font-semibold">{formatRupiah(summary.income)}</dd>
      </div>
      <div>
        <dt class="opacity-80">Pengeluaran</dt>
        <dd class="font-semibold">{formatRupiah(summary.expense)}</dd>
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

  <section aria-label="Transaksi terbaru" class="flex flex-col gap-2">
    <h2 class="font-semibold">Transaksi terbaru</h2>
    {#each txs.current.slice(0, 50) as t (t.id)}
      <article class="flex items-center gap-3 rounded-xl bg-white p-3 shadow-sm">
        <span class="text-2xl" aria-hidden="true">{catOf(t.categoryId)?.icon ?? '↔️'}</span>
        <div class="min-w-0 flex-1">
          <p class="truncate font-medium">
            {catOf(t.categoryId)?.name ?? (t.kind === 'transfer' ? 'Transfer' : 'Tanpa kategori')}
          </p>
          <p class="truncate text-xs text-slate-500">
            {dateFmt.format(t.occurredAt)}{t.note ? ` · ${t.note}` : ''}
          </p>
        </div>
        <p class="font-semibold {t.kind === 'income' ? 'text-emerald-600' : 'text-rose-600'}">
          {t.kind === 'income' ? '+' : t.kind === 'expense' ? '-' : ''}{formatRupiah(t.amount)}
        </p>
        <button
          class="min-h-11 min-w-11 rounded-lg text-slate-400"
          aria-label="Hapus transaksi"
          onclick={() => softDelete('transaction', t.id)}
        >
          ✕
        </button>
      </article>
    {:else}
      <p class="rounded-xl bg-white p-4 text-center text-sm text-slate-500">
        Belum ada transaksi. Catat yang pertama di atas.
      </p>
    {/each}
  </section>
</main>
