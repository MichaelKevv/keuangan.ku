<script lang="ts">
  import { onMount } from 'svelte';
  import {
    API_URL,
    clearSession,
    deleteAccount,
    loadSession,
    loginEnabled,
    loginUrl,
    logout,
    type Session,
  } from '#lib/auth';
  import { SyncHttpError, claimSyncUser, syncOnce } from '#lib/sync';
  import { initNativeStorage, isNative, listenForLogin, startNativeLogin } from '#lib/native';

  let session = $state<Session | null>(null);
  let status = $state('');
  let busy = $state(false);

  onMount(() => {
    let stopListening = () => {};
    let alive = true;
    void (async () => {
      // Di Android, token ada di Keystore: pasang penyimpanan itu sebelum membaca sesi.
      await initNativeStorage();
      session = await loadSession();
      if (session) void sync();
      if (isNative()) {
        const stop = await listenForLogin(async (r) => {
          if (r.status === 'ok') {
            await claimSyncUser(r.session.user.id);
            session = r.session;
            status = '';
            void sync();
          } else {
            status = r.status === 'cancelled' ? 'Login dibatalkan.' : r.message;
          }
        });
        if (alive) stopListening = stop;
        else stop();
      }
    })();
    return () => {
      alive = false;
      stopListening();
    };
  });

  async function sync() {
    if (!session || busy) return;
    const token = session.token;
    busy = true;
    status = 'Menyinkronkan…';
    try {
      await syncOnce({ baseUrl: API_URL, getToken: async () => token });
      status = `Tersinkron ${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`;
    } catch (e) {
      if (e instanceof SyncHttpError && e.status === 401) {
        await clearSession();
        session = null;
        status = 'Sesi berakhir. Masuk lagi untuk sinkron.';
      } else {
        status = 'Sinkron gagal. Data tetap aman di perangkat; coba lagi nanti.';
      }
    } finally {
      busy = false;
    }
  }

  async function signIn() {
    if (isNative()) {
      try {
        await startNativeLogin();
      } catch {
        status = 'Tidak bisa membuka browser untuk login.';
      }
      return;
    }
    window.location.href = loginUrl(`${window.location.origin}/auth/callback`);
  }

  async function signOut() {
    await logout();
    session = null;
    status = '';
  }

  async function removeAccount() {
    const ok = confirm(
      'Hapus akun dan SEMUA data Anda di server? Data di perangkat ini tetap ada. Tindakan ini tidak bisa dibatalkan.',
    );
    if (!ok) return;
    try {
      await deleteAccount();
      session = null;
      status = 'Akun dan data di server telah dihapus.';
    } catch (e) {
      status = (e as Error).message;
    }
  }
</script>

{#if loginEnabled()}
  <section class="rounded-2xl bg-white p-3 text-sm shadow-sm" aria-label="Akun dan sinkronisasi">
    {#if session}
      <p class="truncate font-medium">{session.user.email}</p>
      <p class="text-slate-500" role="status">{status}</p>
      <div class="mt-2 flex flex-wrap gap-2">
        <button
          class="min-h-11 rounded-lg border border-slate-300 px-3 disabled:opacity-50"
          disabled={busy}
          onclick={sync}
        >
          Sinkronkan
        </button>
        <button class="min-h-11 rounded-lg border border-slate-300 px-3" onclick={signOut}>
          Keluar
        </button>
        <button class="min-h-11 rounded-lg px-3 text-rose-600" onclick={removeAccount}>
          Hapus akun
        </button>
      </div>
    {:else}
      <p class="text-slate-600">Masuk untuk menyinkronkan data antara HP dan web. Opsional.</p>
      {#if status}<p class="text-slate-500" role="status">{status}</p>{/if}
      <button
        class="mt-2 min-h-11 w-full rounded-lg border border-slate-300 px-3 font-medium"
        onclick={signIn}
      >
        Masuk dengan Google
      </button>
    {/if}
  </section>
{/if}
