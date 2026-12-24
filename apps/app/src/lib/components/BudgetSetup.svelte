<script lang="ts">
  import {
    dateLocale,
    editableAmount,
    formatRupiah,
    parseAmount,
    periodRange,
    t as _,
    type DailyAllowance,
  } from '@tl/core';
  import { moneyInput } from '#lib/moneyinput';

  /** Belum ada anggaran periode ini: satu isian, dengan jatah harian yang langsung terlihat. */
  let {
    month,
    startDay,
    lastLimit,
    preview,
  }: {
    month: string;
    startDay: number;
    /** Batas periode sebelumnya sebagai isian awal. */
    lastLimit: number | null;
    preview: (limit: number) => DailyAllowance;
  } = $props();

  // svelte-ignore state_referenced_locally
  let text = $state(lastLimit ? editableAmount(lastLimit, 'IDR') : '');
  let error = $state('');

  const limit = $derived(parseAmount(text));
  const daily = $derived(limit ? preview(limit) : null);
  const until = $derived(
    new Intl.DateTimeFormat(dateLocale(), {
      day: 'numeric',
      month: 'long',
      timeZone: 'Asia/Jakarta',
    }).format(periodRange(month, startDay).end - 1),
  );

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (!limit) {
      error = _('Nominal tidak valid. Contoh: 1500000, 1,5jt');
      return;
    }
    try {
      await (await import('#lib/repo')).setBudget(month, null, limit);
    } catch (err) {
      error = err instanceof Error ? err.message : _('Terjadi kesalahan');
    }
  }
</script>

<form class="hero flex flex-col p-5 lg:p-6" onsubmit={save}>
  <h2 id="setup-title" class="text-[1.3125rem] leading-snug font-extrabold text-balance">
    {_('Berapa batas belanja Anda sampai {0}?', until)}
  </h2>
  <label
    class="mt-4 flex h-15 items-center gap-2 rounded-lg bg-surface px-4 text-fg outline-sky focus-within:outline-3"
  >
    <span class="font-semibold text-muted">Rp</span>
    <input
      class="num w-full min-w-0 bg-transparent text-2xl font-extrabold outline-none placeholder:font-bold placeholder:text-muted/60"
      inputmode="decimal"
      autocomplete="off"
      placeholder="2.000.000"
      aria-labelledby="setup-title"
      {@attach moneyInput()}
      bind:value={text}
    />
  </label>
  <p class="mt-3 min-h-10 text-sm text-white/85" aria-live="polite">
    {#if daily && daily.remaining < 0}
      {daily.spent > (limit ?? 0)
        ? _('Sudah keluar {0}, jadi batas ini tidak cukup.', formatRupiah(daily.spent))
        : _('Tagihan {0} belum keluar, jadi batas ini tidak cukup.', formatRupiah(daily.reserved))}
    {:else if daily}
      {#if daily.spent || daily.reserved}
        {_('Setelah dikurangi yang sudah keluar dan tagihan:')}
      {:else}
        {_('Berarti')}
      {/if}
      <b class="num text-white">{formatRupiah(daily.allowance)}</b>
      {_('per hari untuk {0} hari.', daily.daysLeft)}
    {:else}
      {_('Jatah belanja per hari langsung dihitung dari sini.')}
    {/if}
  </p>
  {#if error}<p class="mb-2 text-sm font-medium text-[#fda4af]" role="alert">{error}</p>{/if}
  <button class="btn mt-1 min-h-12 bg-sky text-[0.9375rem] font-bold text-ink hover:bg-[#5cb2ff]">
    {_('Pakai batas ini')}
  </button>
  <p class="mt-2.5 text-center text-[0.8125rem] text-white/80">
    {_('Bisa diubah kapan saja di Rencana.')}
  </p>
</form>
