<script lang="ts">
  import {
    budgetProgress,
    formatRupiah,
    periodOf,
    parseAmount,
    type BudgetProgress,
  } from '@tl/core';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import { settings } from '#lib/settings.svelte';
  import { setBudget, softDelete } from '#lib/repo';
  import MonthPicker from '#lib/components/MonthPicker.svelte';

  const sd = settings.startDay;
  let month = $state(periodOf(Date.now(), sd));

  const categories = live(
    () => db.categories.filter((c) => c.deletedAt === null && c.kind === 'expense').toArray(),
    [],
  );
  const budgets = live(() => db.budgets.filter((b) => b.deletedAt === null).toArray(), []);
  const txs = live(() => db.transactions.filter((t) => t.deletedAt === null).toArray(), []);

  const progress = $derived(budgetProgress(budgets.current, txs.current, month, sd));
  const catOf = (id: string | null) => categories.current.find((c) => c.id === id);
  const label = (id: string | null) => {
    const c = catOf(id);
    return c ? `${c.icon} ${c.name}` : 'Kategori';
  };
  const unbudgeted = $derived(
    categories.current.filter(
      (c) => !c.archived && !progress.byCategory.some((p) => p.categoryId === c.id),
    ),
  );

  let error = $state('');
  let totalText = $state('');
  let newCategory = $state('');
  let newText = $state('');
  const newCategoryId = $derived(
    unbudgeted.some((c) => c.id === newCategory) ? newCategory : (unbudgeted[0]?.id ?? ''),
  );

  async function save(categoryId: string | null, text: string): Promise<boolean> {
    const limit = parseAmount(text);
    if (limit === null) {
      error = 'Nominal tidak valid. Contoh: 1500000, 1,5jt';
      return false;
    }
    try {
      await setBudget(month, categoryId, limit);
      error = '';
      return true;
    } catch (e) {
      error = e instanceof Error ? e.message : 'Terjadi kesalahan';
      return false;
    }
  }
  async function saveTotal(e: SubmitEvent) {
    e.preventDefault();
    if (await save(null, totalText)) totalText = '';
  }
  async function addCategoryBudget(e: SubmitEvent) {
    e.preventDefault();
    if (newCategoryId && (await save(newCategoryId, newText))) newText = '';
  }

  const pct = (p: BudgetProgress) => Math.min(100, (Number.isFinite(p.ratio) ? p.ratio : 1) * 100);
  const barColor = (p: BudgetProgress) =>
    p.over ? 'bg-rose-500' : p.ratio >= 0.8 ? 'bg-amber-500' : 'bg-emerald-500';
</script>

{#snippet bar(p: BudgetProgress, label: string)}
  <article class="rounded-xl bg-white p-3 shadow-sm">
    <div class="flex items-center justify-between gap-2">
      <p class="min-w-0 flex-1 truncate font-medium">{label}</p>
      <button
        class="min-h-11 min-w-11 rounded-lg text-slate-400"
        aria-label="Hapus anggaran {label}"
        onclick={() => softDelete('budget', p.budgetId)}
      >
        ✕
      </button>
    </div>
    <div
      class="h-2 overflow-hidden rounded-full bg-slate-100"
      role="progressbar"
      aria-label={label}
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={Math.round(pct(p))}
    >
      <div class="h-full {barColor(p)}" style="width:{pct(p)}%"></div>
    </div>
    <p class="mt-1 flex justify-between text-xs text-slate-600">
      <span>{formatRupiah(p.spent)} / {formatRupiah(p.limit)}</span>
      <span class={p.over ? 'font-semibold text-rose-600' : ''}>
        {p.over ? `Lebih ${formatRupiah(-p.remaining)}` : `Sisa ${formatRupiah(p.remaining)}`}
      </span>
    </p>
  </article>
{/snippet}

<svelte:head>
  <title>Anggaran</title>
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-md flex-col gap-4 bg-slate-50 p-4 text-slate-900">
  <h1 class="text-xl font-bold">Anggaran</h1>
  <MonthPicker bind:month startDay={sd} />

  {#if error}
    <p class="rounded-lg bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>
  {/if}

  <section class="flex flex-col gap-2" aria-label="Anggaran total">
    <h2 class="font-semibold">Total bulan ini</h2>
    {#if progress.total}
      {@render bar(progress.total, 'Semua pengeluaran')}
    {/if}
    <form onsubmit={saveTotal} class="flex gap-2">
      <input
        class="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 px-3"
        inputmode="decimal"
        autocomplete="off"
        placeholder={progress.total ? 'Ubah batas total' : 'Batas total, mis. 3jt'}
        aria-label="Batas anggaran total"
        bind:value={totalText}
      />
      <button class="min-h-11 rounded-lg bg-emerald-600 px-4 font-medium text-white">Atur</button>
    </form>
  </section>

  <section class="flex flex-col gap-2" aria-label="Anggaran per kategori">
    <h2 class="font-semibold">Per kategori</h2>
    {#each progress.byCategory as p (p.budgetId)}
      {@render bar(p, label(p.categoryId))}
    {:else}
      <p class="rounded-xl bg-white p-4 text-center text-sm text-slate-500">
        Belum ada anggaran per kategori.
      </p>
    {/each}

    {#if unbudgeted.length}
      <form
        onsubmit={addCategoryBudget}
        class="flex flex-col gap-2 rounded-2xl bg-white p-3 shadow-sm"
      >
        <div class="flex gap-2">
          <select
            class="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 px-2"
            aria-label="Kategori"
            value={newCategoryId}
            onchange={(e) => (newCategory = e.currentTarget.value)}
          >
            {#each unbudgeted as c (c.id)}<option value={c.id}>{c.icon} {c.name}</option>{/each}
          </select>
          <input
            class="min-h-11 w-28 rounded-lg border border-slate-300 px-3"
            inputmode="decimal"
            autocomplete="off"
            placeholder="500rb"
            aria-label="Batas anggaran kategori"
            bind:value={newText}
          />
        </div>
        <button class="min-h-11 rounded-lg bg-emerald-600 font-medium text-white">
          Tambah anggaran kategori
        </button>
      </form>
    {/if}
  </section>
</main>
