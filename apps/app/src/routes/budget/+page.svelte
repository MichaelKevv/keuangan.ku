<script lang="ts">
  import { nameOf, t as _ } from '@tl/core';
  import {
    budgetProgress,
    formatRupiah,
    periodOf,
    parseAmount,
    type BudgetProgress,
  } from '@tl/core';
  import { moneyInput } from '#lib/moneyinput';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import { settings } from '#lib/settings.svelte';
  import { setBudget, softDelete } from '#lib/repo';
  import MonthPicker from '#lib/components/MonthPicker.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';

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
    return c ? `${c.icon} ${nameOf(c)}` : _('Kategori');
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
      error = _('Nominal tidak valid. Contoh: 1500000, 1,5jt');
      return false;
    }
    try {
      await setBudget(month, categoryId, limit);
      error = '';
      return true;
    } catch (e) {
      error = e instanceof Error ? e.message : _('Terjadi kesalahan');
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
    p.over ? 'bg-expense' : p.ratio >= 0.8 ? 'bg-warn-bright' : 'bg-accent-bright';
</script>

{#snippet bar(p: BudgetProgress, label: string, big = false)}
  <article class="card flex flex-col gap-2 p-4 {big ? 'lg:p-6' : ''}">
    <div class="flex items-center justify-between gap-2">
      <p class="min-w-0 flex-1 truncate font-semibold">{label}</p>
      <button
        class="btn btn-ghost btn-icon -my-2 -mr-2"
        aria-label={_('Hapus anggaran {0}', label)}
        title={_('Hapus')}
        onclick={() => softDelete('budget', p.budgetId)}
      >
        <Icon svg={icons.x} size={18} />
      </button>
    </div>
    {#if big}
      <p class="num text-3xl font-extrabold">
        {formatRupiah(p.spent)}
        <span class="text-base font-semibold text-muted">
          {_('dari {0}', formatRupiah(p.limit))}
        </span>
      </p>
    {/if}
    <div
      class="track {big ? 'h-3' : ''}"
      role="progressbar"
      aria-label={label}
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={Math.round(pct(p))}
    >
      <div class="h-full rounded-full {barColor(p)}" style="width:{pct(p)}%"></div>
    </div>
    <p class="num flex justify-between text-xs text-muted">
      <span>
        {big
          ? _('{0}% terpakai', Math.round(pct(p)))
          : `${formatRupiah(p.spent)} / ${formatRupiah(p.limit)}`}
      </span>
      <span class={p.over ? 'font-semibold text-expense' : ''}>
        {p.over
          ? _('Lebih {0}', formatRupiah(-p.remaining))
          : _('Sisa {0}', formatRupiah(p.remaining))}
      </span>
    </p>
  </article>
{/snippet}

<svelte:head>
  <title>{_('Anggaran')}</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <h1>{_('Anggaran')}</h1>
    <div class="hidden w-72 lg:block"><MonthPicker bind:month startDay={sd} /></div>
  </header>
  <div class="lg:hidden"><MonthPicker bind:month startDay={sd} /></div>

  {#if error}
    <p class="notice notice-error" role="alert">{error}</p>
  {/if}

  <div class="grid grid-cols-1 gap-6 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-8">
    <section class="flex flex-col gap-3" aria-labelledby="total-title">
      <h2 id="total-title" class="section-title">{_('Total bulan ini')}</h2>
      {#if progress.total}
        {@render bar(progress.total, _('Semua pengeluaran'), true)}
      {:else}
        <p class="empty">
          {_(
            'Belum ada batas total. Dengan batas total, Beranda bisa menampilkan berapa yang aman dibelanjakan per hari.',
          )}
        </p>
      {/if}
      <form onsubmit={saveTotal} class="flex gap-2">
        <input
          class="field num flex-1"
          inputmode="decimal"
          autocomplete="off"
          placeholder={progress.total ? _('Ubah batas total') : _('Batas total, mis. 3jt')}
          aria-label={_('Batas anggaran total')}
          {@attach moneyInput()}
          bind:value={totalText}
        />
        <button class="btn btn-primary">{_('Atur')}</button>
      </form>
    </section>

    <section class="flex flex-col gap-3" aria-labelledby="cat-title">
      <h2 id="cat-title" class="section-title">{_('Per kategori')}</h2>
      <div class="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {#each progress.byCategory as p (p.budgetId)}
          {@render bar(p, label(p.categoryId))}
        {:else}
          <p class="empty lg:col-span-2">{_('Belum ada anggaran per kategori.')}</p>
        {/each}
      </div>

      {#if unbudgeted.length}
        <form
          onsubmit={addCategoryBudget}
          class="card flex flex-col gap-2 p-4 lg:flex-row lg:items-end"
        >
          <label class="field-label flex-1">
            {_('Kategori')}
            <select
              class="field px-2"
              value={newCategoryId}
              onchange={(e) => (newCategory = e.currentTarget.value)}
            >
              {#each unbudgeted as c (c.id)}<option value={c.id}>
                  {c.icon}
                  {nameOf(c)}
                </option>{/each}
            </select>
          </label>
          <label class="field-label lg:w-40">
            {_('Batas')}
            <input
              class="field num"
              inputmode="decimal"
              autocomplete="off"
              placeholder={_('500rb')}
              {@attach moneyInput()}
              bind:value={newText}
            />
          </label>
          <button class="btn btn-primary">{_('Tambah anggaran')}</button>
        </form>
      {/if}
    </section>
  </div>
</main>
