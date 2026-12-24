<script lang="ts">
  import { t as _ } from '@tl/core';
  import { onMount } from 'svelte';
  import * as icons from '#lib/icons';
  import { openExternal } from '#lib/native';
  import { findUpdate, skipUpdate, type Update } from '#lib/updates';
  import Icon from './Icon.svelte';

  /** APK di luar Play Store: beri tahu bila ada rilis baru. */
  let update = $state<Update | null>(null);
  onMount(async () => {
    const { App } = await import('@capacitor/app');
    update = await findUpdate((await App.getInfo()).version);
  });
  function skip() {
    if (update) skipUpdate(update.version);
    update = null;
  }
</script>

{#if update}
  <section class="card flex items-center gap-2 py-1.5 pr-1.5 pl-4 text-sm" role="status">
    <p class="min-w-0 flex-1 font-semibold">{_('Versi {0} tersedia', update.version)}</p>
    <button class="btn btn-secondary" onclick={() => update && openExternal(update.url)}>
      {_('Unduh')}
    </button>
    <button class="btn btn-ghost btn-icon" aria-label={_('Tutup')} onclick={skip}>
      <Icon svg={icons.x} size={18} />
    </button>
  </section>
{/if}
