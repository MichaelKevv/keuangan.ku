<script lang="ts">
  import {
    budgetProgress,
    formatRupiah,
    goalProgress,
    periodOf,
    t as _,
    upcomingBills,
  } from '@tl/core';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import { settings } from '#lib/settings.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';

  /** Pintu ke anggaran, tagihan, dan tujuan tabungan (tab HP; di web ketiganya ada di sidebar). */
  const txs = live(() => db.transactions.filter((t) => t.deletedAt === null).toArray(), []);
  const budgets = live(() => db.budgets.filter((b) => b.deletedAt === null).toArray(), []);
  const recurrings = live(() => db.recurrings.filter((r) => r.deletedAt === null).toArray(), []);
  const goals = live(() => db.goals.filter((g) => g.deletedAt === null).toArray(), []);
  const deposits = live(() => db.goalDeposits.filter((d) => d.deletedAt === null).toArray(), []);

  const now = Date.now();
  const sd = $derived(settings.startDay);
  const total = $derived(budgetProgress(budgets.current, txs.current, periodOf(now, sd), sd).total);
  const bills = $derived(upcomingBills(recurrings.current, txs.current, now, sd));
  const saved = $derived(
    goals.current.reduce((sum, g) => sum + goalProgress(g, deposits.current).saved, 0),
  );

  const items = $derived([
    {
      href: '/budget',
      label: _('Anggaran'),
      icon: icons.target,
      hint: !total
        ? _('Belum ada batas total')
        : total.over
          ? _('Lebih {0}', formatRupiah(-total.remaining))
          : _('Sisa {0} dari {1}', formatRupiah(total.remaining), formatRupiah(total.limit)),
    },
    {
      href: '/recurring',
      label: _('Tagihan & berulang'),
      icon: icons.repeat,
      hint: bills.length
        ? _('{0} belum keluar sampai akhir periode', bills.length)
        : _('Tidak ada yang tersisa di periode ini'),
    },
    {
      href: '/goals',
      label: _('Tujuan tabungan'),
      icon: icons.piggy,
      hint: goals.current.length
        ? _('{0} tujuan, terkumpul {1}', goals.current.length, formatRupiah(saved))
        : _('Belum ada tujuan'),
    },
  ]);
</script>

<svelte:head>
  <title>{_('Rencana')}</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <h1>{_('Rencana')}</h1>
  </header>
  <nav class="card divide-y divide-line overflow-hidden" aria-label={_('Rencana')}>
    {#each items as i (i.href)}
      <a
        href={i.href}
        class="flex min-h-17 items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2"
      >
        <span
          class="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"
        >
          <Icon svg={i.icon} size={19} />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block font-semibold">{i.label}</span>
          <span class="num block text-[0.8125rem] text-muted">{i.hint}</span>
        </span>
        <Icon svg={icons.right} size={18} class="text-muted" />
      </a>
    {/each}
  </nav>
</main>
