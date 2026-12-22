<script lang="ts">
  import { t as _, tc, dateLocale } from '@tl/core';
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
  import { billingLabel, fetchBilling, startCheckout, type BillingStatus } from '#lib/billing';
  // Sync menyeret skema Zod (validasi pull): dimuat saat pertama dipakai, bukan di JS awal Profil.
  const syncLib = () => import('#lib/sync');
  import { savePlan } from '#lib/plan';
  import { initNativeStorage, isNative, listenForLogin, startNativeLogin } from '#lib/native';

  let session = $state<Session | null>(null);
  let status = $state('');
  let busy = $state(false);
  let billing = $state<BillingStatus | null>(null);
  /** Pilihan keluar sedang ditampilkan (simpan data di HP atau hapus). */
  let leaving = $state(false);

  onMount(() => {
    let stopListening = () => {};
    let alive = true;
    void (async () => {
      // Di Android, token ada di Keystore: pasang penyimpanan itu sebelum membaca sesi.
      await initNativeStorage();
      session = await loadSession();
      if (session) {
        void sync();
        billing = await fetchBilling(session.token);
        if (billing) savePlan(billing);
      }
      if (isNative()) {
        const stop = await listenForLogin(async (r) => {
          if (r.status === 'ok') {
            await (await syncLib()).claimSyncUser(r.session.user.id);
            session = r.session;
            status = '';
            void sync();
          } else {
            status = r.status === 'cancelled' ? _('Login dibatalkan.') : r.message;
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

  /** Sinkron sekali; true bila berhasil. */
  async function sync(): Promise<boolean> {
    if (!session || busy) return false;
    const token = session.token;
    busy = true;
    status = _('Menyinkronkan…');
    let lib: Awaited<ReturnType<typeof syncLib>> | undefined;
    try {
      lib = await syncLib();
      await lib.syncOnce({ baseUrl: API_URL, getToken: async () => token });
      status = _(
        'Tersinkron {0}',
        new Date().toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' }),
      );
      return true;
    } catch (e) {
      const http = lib && e instanceof lib.SyncHttpError ? e.status : 0;
      if (http === 402) {
        status = _('Sinkronisasi butuh Premium. Data tetap aman di perangkat.');
        billing = await fetchBilling(token);
        if (billing) savePlan(billing);
      } else if (http === 401) {
        await clearSession();
        savePlan(null);
        session = null;
        status = _('Sesi berakhir. Masuk lagi untuk sinkron.');
      } else {
        status = _('Sinkron gagal. Data tetap aman di perangkat; coba lagi nanti.');
      }
    } finally {
      busy = false;
    }
    return false;
  }

  async function subscribe(plan: string) {
    if (!session) return;
    try {
      window.location.href = await startCheckout(session.token, plan);
    } catch (e) {
      status = (e as Error).message;
    }
  }

  async function signIn() {
    if (isNative()) {
      try {
        await startNativeLogin();
      } catch {
        status = _('Tidak bisa membuka browser untuk login.');
      }
      return;
    }
    window.location.href = loginUrl(`${window.location.origin}/auth/callback`);
  }

  async function signOut() {
    await logout();
    savePlan(null);
    session = null;
    leaving = false;
    status = '';
  }

  /**
   * Keluar lalu hapus data dari perangkat ini (HP bersama). Hanya bila sync barusan berhasil dan tidak
   * ada perubahan yang tertinggal; selain itu data dibiarkan agar tidak ada yang hilang.
   */
  async function signOutAndWipe() {
    const synced = await sync();
    if (!synced || (await (await syncLib()).hasUnsyncedChanges())) {
      status =
        _('Data belum tersimpan di server, jadi TIDAK dihapus dari HP ini. ') +
        (status ? `(${status})` : '');
      leaving = false;
      return;
    }
    if (!confirm(_('Hapus semua data keuangan dari HP ini? Data tetap ada di akun Anda.'))) return;
    await logout();
    savePlan(null);
    await (await syncLib()).wipeLocalData();
    await (await import('#lib/repo')).ensureSeed(); // lazy: repo menyeret skema Zod
    session = null;
    leaving = false;
    status = _('Anda sudah keluar dan data di HP ini dihapus. Masuk lagi untuk memulihkannya.');
  }

  async function removeAccount() {
    const ok = confirm(
      _(
        'Hapus akun dan SEMUA data Anda di server? Data di perangkat ini tetap ada. Tindakan ini tidak bisa dibatalkan.',
      ),
    );
    if (!ok) return;
    try {
      await deleteAccount();
      savePlan(null);
      session = null;
      status = _('Akun dan data di server telah dihapus.');
    } catch (e) {
      status = (e as Error).message;
    }
  }
</script>

{#if loginEnabled()}
  <section class="card flex flex-col gap-2 p-4 text-sm" aria-label={_('Akun dan sinkronisasi')}>
    <h2 class="section-title">{_('Akun & sinkronisasi')}</h2>
    {#if session}
      <p class="truncate font-semibold">{session.user.email}</p>
      <p class="text-muted" role="status">{status}</p>
      {#if billing}
        <p class="font-semibold">{billingLabel(billing)}</p>
        {#if billing.reason !== 'subscription' || billing.until !== null}
          {#if isNative()}
            <p class="text-muted">{_('Langganan lewat Google Play segera hadir.')}</p>
          {:else if billing.checkoutAvailable}
            <div class="flex flex-wrap gap-2">
              {#each billing.plans as p (p.id)}
                <button class="btn btn-secondary" onclick={() => subscribe(p.id)}>
                  {_('{0} · Rp {1}', p.label, p.amount.toLocaleString('id-ID'))}
                </button>
              {/each}
            </div>
          {/if}
        {/if}
      {/if}
      <div class="mt-1 flex flex-wrap gap-2">
        <button class="btn btn-primary" disabled={busy} onclick={sync}>{_('Sinkronkan')}</button>
        <button class="btn btn-secondary" onclick={() => (leaving = !leaving)}>
          {tc('akun', 'Keluar')}
        </button>
        <button class="btn btn-ghost text-expense" onclick={removeAccount}>
          {_('Hapus akun')}
        </button>
      </div>
      {#if leaving}
        <div class="mt-2 flex flex-col gap-2 rounded-xl border border-line p-3">
          <p class="font-semibold">{_('Keluar dari akun')}</p>
          <p class="text-muted">
            {_(
              'Bila HP ini dipakai orang lain, hapus datanya agar tidak terlihat atau ikut masuk ke akun mereka.',
            )}
          </p>
          <button class="btn btn-secondary" disabled={busy} onclick={signOut}>
            {_('Keluar, data tetap di HP ini')}
          </button>
          <button class="btn btn-danger" disabled={busy} onclick={signOutAndWipe}>
            {_('Keluar dan hapus data dari HP ini')}
          </button>
          <button class="btn btn-ghost" onclick={() => (leaving = false)}>{_('Batal')}</button>
        </div>
      {/if}
    {:else}
      <p class="text-muted">{_('Masuk untuk menyinkronkan data antara HP dan web. Opsional.')}</p>
      {#if status}<p class="text-muted" role="status">{status}</p>{/if}
      <button class="btn btn-secondary mt-1 w-full" onclick={signIn}>
        {_('Masuk dengan Google')}
      </button>
    {/if}
  </section>
{/if}
