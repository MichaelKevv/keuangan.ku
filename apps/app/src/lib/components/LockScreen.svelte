<script lang="ts">
  import { t as _ } from '@tl/core';
  import { onMount } from 'svelte';
  import { biometricOn, verifyPin } from '#lib/lock';

  let { onunlock }: { onunlock: () => void } = $props();
  let pin = $state('');
  let message = $state('');
  let busy = $state(false);

  // Ditawarkan langsung; bila dibatalkan atau gagal, PIN tetap bisa dipakai.
  const biometric = biometricOn();
  async function scan() {
    try {
      const { biometricVerify } = await import('#lib/device');
      if (await biometricVerify(_('Buka Secukupnya'), _('Pakai PIN'))) onunlock();
    } catch {
      message = _('Sidik jari tidak tersedia. Pakai PIN.');
    }
  }
  onMount(() => {
    if (biometric) void scan();
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    busy = true;
    try {
      const r = await verifyPin(pin);
      if (r.ok) {
        pin = '';
        onunlock();
        return;
      }
      pin = '';
      message =
        r.waitMs > 0
          ? _('Terlalu banyak percobaan. Coba lagi dalam {0} detik.', Math.ceil(r.waitMs / 1000))
          : _('PIN salah.');
    } finally {
      busy = false;
    }
  }
</script>

<main class="grid min-h-dvh place-items-center p-6">
  <form onsubmit={submit} class="card flex w-full max-w-xs flex-col gap-4 p-6 text-center">
    <h1 class="text-xl font-extrabold">{_('Masukkan PIN')}</h1>
    <input
      class="field num text-center text-2xl tracking-[0.5em]"
      type="password"
      inputmode="numeric"
      autocomplete="off"
      maxlength="8"
      aria-label={_('PIN')}
      bind:value={pin}
    />
    {#if message}<p class="notice notice-error" role="alert">{message}</p>{/if}
    <button class="btn btn-primary" disabled={busy || pin.length < 4}>{_('Buka')}</button>
    {#if biometric}
      <button type="button" class="btn btn-ghost" onclick={scan}>
        {_('Buka dengan sidik jari')}
      </button>
    {/if}
  </form>
</main>
