<script lang="ts">
  import { dayLabel, formatMoney, formatRupiah, nameOf, t as _, type DayGroup } from '@tl/core';
  import type { Category, Transaction, Wallet } from '@tl/shared';
  import Icon from './Icon.svelte';
  import * as icons from '#lib/icons';

  /** Transaksi per hari WIB dengan subtotal; ketuk satu baris untuk mengubahnya di tempat. */
  let {
    groups,
    wallets,
    categories,
    now,
  }: {
    groups: DayGroup<Transaction>[];
    wallets: Wallet[];
    categories: Category[];
    now: number;
  } = $props();

  let editingId = $state<string | null>(null);

  const categoryMap = $derived(new Map(categories.map((c) => [c.id, c])));
  const walletName = $derived(new Map(wallets.map((w) => [w.id, nameOf(w)])));
  const catOf = (id: string | null) => (id ? categoryMap.get(id) : undefined);

  const title = (t: Transaction) => {
    if (t.kind === 'transfer') {
      return `${walletName.get(t.walletId) ?? '?'} → ${walletName.get(t.toWalletId ?? '') ?? '?'}`;
    }
    const c = catOf(t.categoryId);
    return c ? nameOf(c) : _('Tanpa kategori');
  };
  const sign = (t: Transaction) => (t.kind === 'income' ? '+' : t.kind === 'expense' ? '−' : '');
  const toneOf = (t: Transaction) =>
    t.kind === 'income' ? 'text-income' : t.kind === 'expense' ? 'text-fg' : 'text-muted';
  const net = (n: number) => `${n < 0 ? '−' : n > 0 ? '+' : ''}${formatRupiah(Math.abs(n))}`;
</script>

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
            {:else}
              <button
                class="grid min-h-15 w-full grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-surface-2 @lg:grid-cols-[2.5rem_minmax(0,1fr)_7rem_8rem] @3xl:grid-cols-[2.5rem_minmax(0,1fr)_11rem_10rem] @lg:px-4"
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
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</div>
