<script lang="ts">
  import { periodRange, shiftMonth } from '@tl/core';

  let { month = $bindable(), startDay = 1 }: { month: string; startDay?: number } = $props();

  const fmt = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const short = new Intl.DateTimeFormat('id-ID', {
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

<div class="flex items-center justify-between rounded-xl bg-white p-1 shadow-sm">
  <button
    class="min-h-11 min-w-11 rounded-lg text-lg"
    aria-label="Bulan sebelumnya"
    onclick={() => (month = shiftMonth(month, -1))}
  >
    ‹
  </button>
  <span class="text-center" aria-live="polite">
    <span class="block font-semibold capitalize">{label}</span>
    {#if range}<span class="block text-xs text-slate-500">{range}</span>{/if}
  </span>
  <button
    class="min-h-11 min-w-11 rounded-lg text-lg"
    aria-label="Bulan berikutnya"
    onclick={() => (month = shiftMonth(month, 1))}
  >
    ›
  </button>
</div>
