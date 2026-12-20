<script lang="ts">
  import { onMount } from 'svelte';
  import { goto, replaceState } from '$app/navigation';
  import { exchangeCode } from '#lib/auth';
  import { claimSyncUser } from '#lib/sync';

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
      message = error === 'access_denied' ? 'Login dibatalkan.' : 'Login gagal. Silakan coba lagi.';
      return;
    }
    try {
      const session = await exchangeCode(code);
      await claimSyncUser(session.user.id);
      await goto('/', { replaceState: true });
    } catch (e) {
      failed = true;
      message = (e as Error).message;
    }
  });
</script>

<svelte:head>
  <title>Masuk</title>
</svelte:head>

<main
  class="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 p-6 text-center"
>
  <p role="status" class={failed ? 'text-rose-600' : 'text-slate-600'}>{message}</p>
  {#if failed}
    <a class="min-h-11 rounded-lg border border-slate-300 px-4 py-2" href="/">
      Kembali ke aplikasi
    </a>
  {/if}
</main>
