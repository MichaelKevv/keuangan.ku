<script lang="ts">
  import { t as _ } from '@tl/core';
  import * as icons from '#lib/icons';
  import Icon from './Icon.svelte';

  /** iPhone/iPad: Safari bisa menghapus data situs yang lama tidak dibuka, kecuali sudah dipasang. */
  const KEY = 'install_hint';
  let open = $state(localStorage.getItem(KEY) === null);
  function close() {
    localStorage.setItem(KEY, '1');
    open = false;
  }
</script>

{#if open}
  <section class="card flex items-start gap-2 py-3 pr-1.5 pl-4 text-sm">
    <div class="min-w-0 flex-1">
      <p class="font-semibold">{_('Pasang di layar utama iPhone')}</p>
      <p class="mt-1 text-muted">
        {_(
          'Di Safari, ketuk Bagikan lalu Tambah ke Layar Utama. Tanpa dipasang, Safari bisa menghapus catatan yang lama tidak dibuka.',
        )}
      </p>
    </div>
    <button class="btn btn-ghost btn-icon -my-1" aria-label={_('Tutup')} onclick={close}>
      <Icon svg={icons.x} size={18} />
    </button>
  </section>
{/if}
