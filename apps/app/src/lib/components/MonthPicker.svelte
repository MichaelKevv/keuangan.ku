<script lang="ts">
  import { shiftMonth } from '@tl/core';

  let { month = $bindable() }: { month: string } = $props();

  const fmt = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const label = $derived(fmt.format(new Date(`${month}-01T00:00:00Z`)));
</script>

<div class="flex items-center justify-between rounded-xl bg-white p-1 shadow-sm">
  <button
    class="min-h-11 min-w-11 rounded-lg text-lg"
    aria-label="Bulan sebelumnya"
    onclick={() => (month = shiftMonth(month, -1))}
  >
    ‹
  </button>
  <span class="font-semibold capitalize" aria-live="polite">{label}</span>
  <button
    class="min-h-11 min-w-11 rounded-lg text-lg"
    aria-label="Bulan berikutnya"
    onclick={() => (month = shiftMonth(month, 1))}
  >
    ›
  </button>
</div>
