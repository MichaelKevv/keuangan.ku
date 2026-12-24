<script lang="ts">
  import { afterSpending, dailyAllowance, formatRupiah, periodOf, t as _ } from '@tl/core';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import { settings } from '#lib/settings.svelte';

  /**
   * Akibat belanja yang sedang diketik terhadap jatah hari ini, sebelum disimpan. Kosong bila belum
   * ada anggaran periode ini. Pemanggil hanya menampilkannya untuk pengeluaran Rupiah hari ini.
   */
  let { amount, class: cls = 'rounded-none' }: { amount: number | null; class?: string } = $props();

  const now = Date.now();
  const sd = $derived(settings.startDay);
  const data = live(async () => {
    const month = periodOf(now, sd);
    const [budget, txs, recurrings, wallets] = await Promise.all([
      db.budgets
        .filter((b) => b.deletedAt === null && b.categoryId === null && b.month === month)
        .first(),
      db.transactions.filter((t) => t.deletedAt === null).toArray(),
      db.recurrings.toArray(), // termasuk yang dihapus, lihat dailyAllowance
      db.wallets.toArray(),
    ]);
    if (!budget) return null;
    const currency = new Map(wallets.map((w) => [w.id, w.currency]));
    return dailyAllowance(budget.limit, txs, recurrings, (id) => currency.get(id), now, sd);
  }, null);

  const before = $derived(data.current);
  const after = $derived(before && afterSpending(before, amount ?? 0));
  const over = $derived(!!after && after.left < 0);
  /** Bar penuh = jatah hari ini, atau seluruh belanja bila sudah lewat. */
  const full = $derived(after ? Math.max(after.allowance, after.spentToday, 1) : 1);
</script>

{#if before && after}
  <div class="hero px-4 pt-3 pb-3.5 text-[0.8125rem] {cls}">
    <p
      class="flex min-h-6 flex-wrap items-baseline justify-between gap-x-2 text-white/80"
      aria-live="polite"
    >
      {#if over}
        <b class="num font-bold text-[#fda4af]">{_('Lewat {0}', formatRupiah(-after.left))}</b>
        {#if after.tomorrow !== null}
          <span>
            {_('Jatah besok jadi')}
            <b class="num font-bold text-white">{formatRupiah(after.tomorrow)}</b>
          </span>
        {/if}
      {:else}
        <span>{_('Sisa jatah hari ini')}</span>
        <span class="num whitespace-nowrap">
          {#if amount}
            {formatRupiah(before.left)}
            <span aria-hidden="true">→</span><span class="sr-only">{_('menjadi')}</span>
          {/if}
          <b class="text-base font-extrabold text-white">{formatRupiah(after.left)}</b>
        </span>
      {/if}
    </p>
    <div class="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
      {#if before.spentToday}
        <span class="bg-sky" style="width:{(before.spentToday / full) * 100}%"></span>
      {/if}
      {#if amount}
        <span class={over ? 'bg-[#fda4af]' : 'bg-[#a5d5ff]'} style="width:{(amount / full) * 100}%"
        ></span>
      {/if}
    </div>
  </div>
{/if}
