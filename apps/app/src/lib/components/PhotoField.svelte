<script lang="ts">
  import { parseReceipt, receiptText, t as _, type ReceiptGuess } from '@tl/core';
  import * as icons from '#lib/icons';
  import { isNative } from '#lib/native';
  import Icon from './Icon.svelte';

  /** Foto struk: di Android teksnya dibaca di HP untuk mengisi formulir, di web hanya dilampirkan. */
  let {
    photo = $bindable(null),
    onguess,
  }: { photo?: Blob | null; onguess?: (g: ReceiptGuess) => void } = $props();

  const native = isNative();
  let busy = $state(false);
  let message = $state('');
  let failed = $state(false);
  let url = $state('');
  let large = $state(false);
  $effect(() => {
    if (!photo) return;
    const u = URL.createObjectURL(photo);
    url = u;
    return () => URL.revokeObjectURL(u);
  });

  async function attach(source: () => Promise<Blob | null>) {
    busy = true;
    failed = false;
    message = '';
    try {
      const file = await source();
      if (file) photo = await (await import('#lib/photos')).shrinkPhoto(file);
    } catch {
      failed = true;
      message = _('Foto tidak bisa dibuka.');
    } finally {
      busy = false;
    }
  }

  const scan = () =>
    attach(async () => {
      const r = await (await import('#lib/device')).scanReceipt(_('Foto struk'));
      if (!r) return null;
      if (onguess) {
        const guess = parseReceipt(receiptText(r.lines));
        if (guess.total !== null) {
          onguess(guess);
          message = _('Terisi dari struk. Periksa lagi sebelum disimpan.');
        } else {
          message = r.unreadable
            ? _('Pembaca struk belum siap di HP ini. Isi nominalnya sendiri, atau coba lagi nanti.')
            : _('Total tidak terbaca. Isi nominalnya sendiri.');
        }
      }
      return r.photo;
    });
</script>

<div class="flex min-h-11 flex-wrap items-center gap-2 text-sm">
  {#if photo && url}
    <button
      type="button"
      class="shrink-0"
      aria-label={_('Lihat foto struk')}
      aria-expanded={large}
      onclick={() => (large = !large)}
    >
      <img src={url} alt="" class="size-11 rounded-lg border border-line object-cover" />
    </button>
    <p class="min-w-0 flex-1 text-xs text-muted" role="status">
      {message || _('Foto hanya tersimpan di perangkat ini.')}
    </p>
    <button
      type="button"
      class="btn btn-ghost btn-icon"
      aria-label={_('Hapus foto')}
      onclick={() => {
        photo = null;
        large = false;
        message = '';
      }}
    >
      <Icon svg={icons.x} size={18} />
    </button>
    {#if large}
      <img src={url} alt={_('Foto struk')} class="w-full rounded-lg border border-line" />
    {/if}
  {:else}
    {#if native}
      <button type="button" class="btn btn-ghost -ml-2 gap-2 px-2" disabled={busy} onclick={scan}>
        <Icon svg={icons.camera} size={18} />{busy ? _('Membaca struk…') : _('Foto struk')}
      </button>
    {:else}
      <label class="btn btn-ghost -ml-2 cursor-pointer gap-2 px-2">
        <Icon svg={icons.camera} size={18} />{_('Foto struk')}
        <input
          type="file"
          accept="image/*"
          class="sr-only"
          disabled={busy}
          onchange={(e) => {
            const file = e.currentTarget.files?.[0] ?? null;
            void attach(async () => file);
          }}
        />
      </label>
    {/if}
    {#if message}
      <p class="text-xs {failed ? 'text-expense' : 'text-muted'}" role="status">{message}</p>
    {/if}
  {/if}
</div>
