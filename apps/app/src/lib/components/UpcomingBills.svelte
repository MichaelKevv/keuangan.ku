<script lang="ts">
  import { dateLocale, dayStart, formatMoney, t as _, type UpcomingBill } from '@tl/core';
  import type { Recurring } from '@tl/shared';

  /** Tagihan terdekat di periode ini; `reserved` = nominalnya sudah dipotong dari jatah harian. */
  let {
    bills,
    currencyOf,
    reserved,
  }: {
    bills: UpcomingBill<Recurring>[];
    currencyOf: (walletId: string) => string | undefined;
    reserved: boolean;
  } = $props();

  const MAX = 3;
  const weekday = new Intl.DateTimeFormat(dateLocale(), {
    weekday: 'short',
    timeZone: 'Asia/Jakarta',
  });
  const when = (n: number) =>
    n < 0
      ? _('Terlambat {0} hari', -n)
      : n === 0
        ? _('Jatuh tempo hari ini')
        : n === 1
          ? _('Besok')
          : _('{0} hari lagi', n);
</script>

<section class="flex flex-col gap-2" aria-labelledby="bills-title">
  <div class="flex items-baseline justify-between px-0.5">
    <h2 id="bills-title" class="section-title">{_('Tagihan terdekat')}</h2>
    {#if reserved}
      <span class="text-[0.8125rem] font-medium text-muted">{_('Sudah disisihkan')}</span>
    {/if}
  </div>
  <ul class="card divide-y divide-line overflow-hidden">
    {#each bills.slice(0, MAX) as b (b.item.id + b.key)}
      <li>
        <a
          href="/recurring"
          class="flex min-h-15 items-center gap-3 px-3 py-2 transition-colors hover:bg-surface-2 lg:px-4"
        >
          <span class="w-10 shrink-0 text-center text-[0.6875rem] leading-tight text-muted">
            <b class="num block text-lg leading-tight font-extrabold text-accent">
              {Number(b.dueDate.slice(8))}
            </b>
            {weekday.format(dayStart(b.dueDate))}
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-semibold">{b.item.name}</span>
            <span class="block text-xs {b.daysUntil < 0 ? 'text-expense' : 'text-muted'}">
              {when(b.daysUntil)}{b.item.autoPost ? ` · ${_('otomatis')}` : ''}
            </span>
          </span>
          <span class="num text-sm font-bold">
            {formatMoney(b.item.amount, currencyOf(b.item.walletId))}
          </span>
        </a>
      </li>
    {/each}
    {#if bills.length > MAX}
      <li>
        <a
          href="/recurring"
          class="flex min-h-11 items-center justify-center text-sm font-semibold text-accent"
        >
          {_('{0} tagihan lagi', bills.length - MAX)}
        </a>
      </li>
    {/if}
  </ul>
</section>
