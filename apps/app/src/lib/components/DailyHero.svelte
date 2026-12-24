<script lang="ts">
  import { formatRupiah, t as _, type DailyAllowance } from '@tl/core';

  /** Satu angka yang menjawab "hari ini masih boleh belanja berapa?". */
  let { daily }: { daily: DailyAllowance } = $props();

  const over = $derived(daily.remaining < 0);
  /** Sisa anggaran sebelum tagihan disisihkan: negatif = belanjanya sendiri sudah lewat. */
  const beforeBills = $derived(daily.remaining + daily.reserved);
  const empty = $derived(over || daily.left < 0);
  const pct = $derived(
    daily.allowance > 0 ? Math.min(100, (daily.spentToday / daily.allowance) * 100) : 100,
  );
</script>

<section class="hero p-5 lg:p-6" aria-labelledby="daily-title">
  <h2 id="daily-title" class="text-sm font-medium text-white/80">
    {_('Masih boleh belanja hari ini')}
  </h2>
  <p
    class="num text-[2.75rem] leading-tight font-extrabold tracking-tight wrap-break-word {empty
      ? 'text-[#fda4af]'
      : ''}"
  >
    {formatRupiah(empty ? 0 : daily.left)}
  </p>
  <div
    class="mt-2.5 h-2 overflow-hidden rounded-full bg-white/15"
    role="progressbar"
    aria-label={_('Jatah hari ini terpakai')}
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow={Math.round(pct)}
  >
    <div class="h-full rounded-full {empty ? 'bg-[#fda4af]' : 'bg-sky'}" style="width:{pct}%"></div>
  </div>
  <p class="mt-2 flex flex-wrap justify-between gap-x-3 text-[0.8125rem] text-white/80">
    <span>
      {_('Sudah keluar')}
      <b class="num font-bold text-white">{formatRupiah(daily.spentToday)}</b>
    </span>
    <span>
      {_('Jatah')}
      <b class="num font-bold text-white">{formatRupiah(daily.allowance)}</b>
    </span>
  </p>
  <div class="mt-3.5 border-t border-white/15 pt-3 text-[0.8125rem] text-white/80">
    {#if over}
      <p>
        {beforeBills < 0
          ? _('Anggaran periode ini lewat {0}.', formatRupiah(-beforeBills))
          : _('Sisa anggaran kurang {0} untuk tagihan.', formatRupiah(-daily.remaining))}
        <a href="/budget" class="font-semibold text-white underline underline-offset-2">
          {_('Ubah anggaran')}
        </a>
      </p>
    {:else}
      {#if daily.left < 0}
        <p class="mb-1.5">{_('Lewat {0} dari jatah hari ini.', formatRupiah(-daily.left))}</p>
      {/if}
      <p class="flex justify-between gap-3">
        {#if daily.tomorrow === null}
          <span>{_('Hari terakhir sebelum anggaran baru')}</span>
        {:else}
          <span>{_('Jatah besok kalau berhenti di sini')}</span>
          <b class="num font-bold whitespace-nowrap text-white">{formatRupiah(daily.tomorrow)}</b>
        {/if}
      </p>
    {/if}
  </div>
</section>
