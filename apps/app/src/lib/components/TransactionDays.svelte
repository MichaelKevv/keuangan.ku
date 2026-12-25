<script lang="ts">
  import {
    dayLabel,
    formatMoney,
    formatRupiah,
    nameOf,
    t as _,
    type DayGroup,
    type DebtMove,
  } from '@tl/core';
  import type { Category, Transaction, Wallet } from '@tl/shared';
  import Icon from './Icon.svelte';
  import * as icons from '#lib/icons';

  type Row = Transaction | DebtMove;

  /**
   * Transaksi per hari WIB dengan subtotal; ketuk satu baris untuk mengubahnya di tempat. Baris uang
   * pinjaman membuka Utang piutang.
   */
  let {
    groups,
    wallets,
    categories,
    now,
  }: {
    groups: DayGroup<Row>[];
    wallets: Wallet[];
    categories: Category[];
    now: number;
  } = $props();

  let editingId = $state<string | null>(null);

  const categoryMap = $derived(new Map(categories.map((c) => [c.id, c])));
  const walletName = $derived(new Map(wallets.map((w) => [w.id, nameOf(w)])));
  const catOf = (id: string | null) => (id ? categoryMap.get(id) : undefined);

  const loanOf = (t: Row) => ('debt' in t ? t.debt : null);
  const title = (t: Row) => {
    const loan = loanOf(t);
    if (loan) return loan.title;
    if (t.kind === 'transfer') {
      return `${walletName.get(t.walletId) ?? '?'} → ${walletName.get(t.toWalletId ?? '') ?? '?'}`;
    }
    const c = catOf(t.categoryId);
    return c ? nameOf(c) : _('Tanpa kategori');
  };
  const sign = (t: Row) => {
    const n = loanOf(t)?.delta ?? (t.kind === 'income' ? 1 : t.kind === 'expense' ? -1 : 0);
    return n > 0 ? '+' : n < 0 ? '−' : '';
  };
  const toneOf = (t: Row) =>
    t.kind === 'income' ? 'text-income' : t.kind === 'expense' ? 'text-fg' : 'text-muted';
  const net = (n: number) => `${n < 0 ? '−' : n > 0 ? '+' : ''}${formatRupiah(Math.abs(n))}`;

  const rowClass =
    'grid min-h-15 w-full grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-surface-2 @lg:grid-cols-[2.5rem_minmax(0,1fr)_7rem_8rem] @3xl:grid-cols-[2.5rem_minmax(0,1fr)_11rem_10rem] @lg:px-4';
</script>

{#snippet cells(t: Row)}
  <span
    class="flex size-10 items-center justify-center rounded-full bg-surface-2 text-lg"
    style={catOf(t.categoryId)
      ? `background:color-mix(in srgb, ${catOf(t.categoryId)?.color} 18%, transparent)`
      : ''}
    aria-hidden="true"
  >
    {#if t.kind === 'transfer'}<Icon
        svg={loanOf(t) ? icons.people : icons.transfer}
        size={18}
        class="text-muted"
      />{:else}{catOf(t.categoryId)?.icon ?? '•'}{/if}
  </span>
  <span class="min-w-0">
    {#if !loanOf(t)}<span class="sr-only">{_('Ubah transaksi:')}</span>{/if}
    <span class="block truncate text-sm font-semibold">
      {t.kind === 'transfer' && !loanOf(t) ? _('Transfer · ') : ''}{title(t)}
    </span>
    <span class="block truncate text-xs text-muted @lg:hidden">
      {walletName.get(t.walletId) ?? ''}{t.note ? ` · ${t.note}` : ''}
    </span>
    {#if t.note}
      <span class="hidden truncate text-xs text-muted @lg:block">{t.note}</span>
    {/if}
  </span>
  <span class="hidden truncate text-sm text-muted @lg:block">
    {walletName.get(t.walletId) ?? ''}
  </span>
  <span class="num text-right text-sm font-bold {toneOf(t)}">
    {sign(t)}{formatMoney(t.amount, t.currency)}
  </span>
{/snippet}

<div class="@container flex flex-col gap-4.5">
  {#each groups as g (g.day)}
    <section class="flex flex-col gap-2">
      <h3 class="flex items-baseline justify-between px-0.5">
        <span class="section-title">{dayLabel(g.day, now)}</span>
        <span class="num text-[0.8125rem] font-medium text-muted">{net(g.net)}</span>
      </h3>
      <ul class="card divide-y divide-line overflow-hidden">
        {#each g.items as t (t.id)}
          <li>
            {#if editingId === t.id}
              <div class="p-2">
                {#await import('#lib/components/TransactionEditor.svelte') then m}
                  <m.default
                    tx={t}
                    wallets={wallets.filter((w) => !w.archived || w.id === t.walletId)}
                    {categories}
                    onclose={() => (editingId = null)}
                  />
                {/await}
              </div>
            {:else if loanOf(t)}
              <a class={rowClass} href="/debts">{@render cells(t)}</a>
            {:else}
              <button class={rowClass} onclick={() => (editingId = t.id)}>
                {@render cells(t)}
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</div>
