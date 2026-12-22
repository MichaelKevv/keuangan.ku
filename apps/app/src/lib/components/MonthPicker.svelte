<script lang="ts">
  import { t as _, dateLocale } from '@tl/core';
  import { periodRange, shiftMonth } from '@tl/core';
  import Icon from './Icon.svelte';
  import * as icons from '#lib/icons';

  let { month = $bindable(), startDay = 1 }: { month: string; startDay?: number } = $props();

  const fmt = new Intl.DateTimeFormat(dateLocale(), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const short = new Intl.DateTimeFormat(dateLocale(), {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const label = $derived(fmt.format(new Date(`${month}-01T00:00:00Z`)));
  // Bila awal bulan bukan tanggal 1, tampilkan rentang tanggalnya (WIB) di bawah nama bulan.
  const range = $derived.by(() => {
    if (startDay === 1) return '';
    const { start, end } = periodRange(month, startDay);
    const wib = (ms: number) => new Date(ms + 7 * 3_600_000);
    return `${short.format(wib(start))} – ${short.format(wib(end - 1))}`;
  });
</script>

<div
  class="flex items-center justify-between gap-1 rounded-xl border border-line bg-surface p-1 shadow-[var(--shadow)]"
>
  <button
    class="btn btn-ghost btn-icon"
    aria-label={_('Bulan sebelumnya')}
    onclick={() => (month = shiftMonth(month, -1))}
  >
    <Icon svg={icons.left} />
  </button>
  <span class="text-center" aria-live="polite">
    <span class="block text-[0.9375rem] font-bold capitalize">{label}</span>
    {#if range}<span class="num block text-xs text-muted">{range}</span>{/if}
  </span>
  <button
    class="btn btn-ghost btn-icon"
    aria-label={_('Bulan berikutnya')}
    onclick={() => (month = shiftMonth(month, 1))}
  >
    <Icon svg={icons.right} />
  </button>
</div>
