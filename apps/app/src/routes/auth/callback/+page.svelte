<script lang="ts">
  import { t as _, tc } from '@tl/core';
  import { onMount } from 'svelte';
  import { goto, replaceState } from '$app/navigation';
  import { exchangeCode } from '#lib/auth';

  let message = $state('Menyelesaikan login…');
  let failed = $state(false);

  onMount(async () => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const error = params.get('error');
    // Buang kode dari URL segera: kode sekali pakai tidak boleh tertinggal di riwayat/refresh.
    replaceState(window.location.pathname, {});

    if (error || !code) {
      failed = true;
      message =
        error === 'access_denied' ? _('Login dibatalkan.') : _('Login gagal. Silakan coba lagi.');
      return;
    }
    try {
      const session = await exchangeCode(code);
      await (await import('#lib/sync')).claimSyncUser(session.user.id);
      await goto('/', { replaceState: true });
    } catch (e) {
      failed = true;
      message = (e as Error).message;
    }
  });
</script>

<svelte:head>
  <title>{tc('akun', 'Masuk')}</title>
</svelte:head>

<main
  class="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 p-6 text-center"
>
  <p role="status" class={failed ? 'text-expense' : 'text-muted'}>{message}</p>
  {#if failed}
    <a class="btn btn-secondary" href="/">{_('Kembali ke aplikasi')}</a>
  {/if}
</main>
