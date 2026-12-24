<script lang="ts">
  import { formatRupiah, KNOWN_SOURCES, parseNotification, t as _ } from '@tl/core';

  /** Uji teks notifikasi tanpa mencatat apa pun; teksnya tidak disimpan. */
  let app = $state(Object.keys(KNOWN_SOURCES)[0]!);
  let text = $state('');
  const names = [...new Map(Object.entries(KNOWN_SOURCES).map(([p, n]) => [n, p]))];
  const parsed = $derived(
    text.trim() ? parseNotification({ packageName: app, title: '', text }) : null,
  );
</script>

<details class="text-sm">
  <summary class="flex min-h-11 cursor-pointer items-center font-semibold">
    {_('Uji teks notifikasi')}
  </summary>
  <div class="flex flex-col gap-3 pb-1">
    <p class="text-muted">
      {_('Tempel teks notifikasi untuk melihat cara membacanya. Tidak ada yang dicatat.')}
    </p>
    <label class="field-label">
      {_('Dari aplikasi')}
      <select class="field" bind:value={app}>
        {#each names as [name, pkg] (pkg)}<option value={pkg}>{name}</option>{/each}
      </select>
    </label>
    <label class="field-label">
      {_('Teks notifikasi')}
      <textarea class="field min-h-20 py-2" rows="3" bind:value={text}></textarea>
    </label>
    {#if text.trim()}
      <p class="font-semibold" role="status">
        {#if parsed}
          {parsed.kind === 'income' ? _('Pemasukan') : _('Pengeluaran')}
          {formatRupiah(parsed.amount)}{parsed.counterparty ? ` · ${parsed.counterparty}` : ''}
        {:else}
          {_('Tidak dikenali sebagai transaksi, jadi tidak akan dicatat.')}
        {/if}
      </p>
    {/if}
  </div>
</details>
