<script lang="ts">
  import { t as _ } from '@tl/core';
  import { onMount } from 'svelte';
  import { pinWidget } from '#lib/device';
  import RemindersToggle from './RemindersToggle.svelte';

  /** Android: widget jatah harian dan pengingat tagihan. */
  let message = $state('');
  let version = $state('');
  onMount(async () => {
    const { App } = await import('@capacitor/app');
    version = (await App.getInfo()).version;
  });
  async function pin() {
    message = (await pinWidget())
      ? ''
      : _('Tekan lama layar utama HP, pilih Widget, lalu cari Secukupnya.');
  }
</script>

<section class="card flex flex-col gap-3 p-4 lg:p-5" aria-labelledby="phone-title">
  <h2 id="phone-title" class="section-title">{_('Widget & pengingat')}</h2>
  <p class="text-sm text-muted">
    {_(
      'Widget menampilkan jatah hari ini di layar utama HP, dengan tombol Catat. Angkanya terlihat tanpa membuka kunci PIN aplikasi.',
    )}
  </p>
  <button class="btn btn-secondary justify-start" onclick={pin}>
    {_('Pasang widget jatah harian')}
  </button>
  {#if message}<p class="text-sm text-muted" role="status">{message}</p>{/if}
  <RemindersToggle />
  {#if version}<p class="text-xs text-muted">{_('Versi aplikasi {0}', version)}</p>{/if}
</section>
