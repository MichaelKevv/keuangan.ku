<script lang="ts">
  import { t as _, dateLocale } from '@tl/core';
  import type { Transaction } from '@tl/shared';
  import { calendarMonth, compactRupiah, dayKey } from '@tl/core';

  /**
   * Kalender bulan dengan total harian (pola Money Manager): sekilas terlihat hari boros.
   * Ketuk tanggal untuk menyaring daftar ke hari itu; ketuk lagi untuk melepas.
   */
  let {
    txs,
    month,
    startDay = 1,
    selected = $bindable(null),
  }: {
    txs: readonly Transaction[];
    month: string;
    startDay?: number;
    selected?: string | null;
  } = $props();

  // Senin..Minggu (2024-01-01 = Senin), nama hari mengikuti bahasa.
  const WEEK = Array.from({ length: 7 }, (_x, i) =>
    new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2024, 0, 1 + i)),
    ),
  );
  const today = dayKey(Date.now());
  const cal = $derived(calendarMonth(txs, month, startDay));
  const max = $derived(Math.max(1, ...cal.days.map((d) => d.expense)));
  const full = new Intl.DateTimeFormat(dateLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const labelOf = (key: string, expense: number, income: number) =>
    _('{0}. Keluar {1}', full.format(new Date(`${key}T00:00:00Z`)), compactRupiah(expense)) +
    (income ? _(', masuk {0}', compactRupiah(income)) : '');
</script>

<div class="card p-2 lg:p-4">
  <div class="grid grid-cols-7 gap-1 pb-1 text-center text-[11px] font-semibold text-muted">
    {#each WEEK as w (w)}<span>{w}</span>{/each}
  </div>
  <div class="grid grid-cols-7 gap-1">
    {#each { length: cal.lead }, i (i)}<span aria-hidden="true"></span>{/each}
    {#each cal.days as d (d.key)}
      <button
        class={['cell', { today: d.key === today }]}
        aria-pressed={selected === d.key}
        aria-label={labelOf(d.key, d.expense, d.income)}
        disabled={d.key > today && !d.expense && !d.income}
        onclick={() => (selected = selected === d.key ? null : d.key)}
        style="--heat:{d.expense ? Math.round(6 + (d.expense / max) * 16) : 0}%"
      >
        <span class="text-xs font-semibold">{d.date}</span>
        {#if d.expense}<span class="num text-[10px] leading-none font-bold text-expense lg:text-xs">
            {compactRupiah(d.expense)}
          </span>{/if}
        {#if d.income}<span class="num text-[10px] leading-none font-bold text-income lg:text-xs">
            +{compactRupiah(d.income)}
          </span>{/if}
      </button>
    {/each}
  </div>
</div>

<style>
  .cell {
    display: flex;
    min-height: 3.25rem;
    min-width: 0;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    gap: 0.125rem;
    overflow: hidden;
    border-radius: 0.5rem;
    border: 2px solid transparent;
    padding: 0.25rem 0.125rem;
    /* Makin boros, makin pekat (hanya pengeluaran Rupiah). */
    background: color-mix(in srgb, var(--expense) var(--heat), transparent);
    touch-action: manipulation;
  }
  @media (min-width: 64rem) {
    .cell {
      min-height: 4.5rem;
      padding: 0.375rem;
    }
  }
  .cell:disabled {
    opacity: 0.4;
  }
  .cell.today {
    border-color: var(--line-strong);
  }
  .cell[aria-pressed='true'] {
    border-color: var(--accent);
  }
</style>
