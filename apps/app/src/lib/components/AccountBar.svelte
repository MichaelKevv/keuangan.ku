<script lang="ts">
  import { t as _, tc, dateLocale } from '@tl/core';
  import { account } from '#lib/account.svelte';
  import { deleteAccount, loginEnabled, loginUrl } from '#lib/auth';
  import { billingLabel, startCheckout } from '#lib/billing';
  import { isNative, startNativeLogin } from '#lib/native';

  // Dimuat juga oleh layout saat aplikasi dibuka; di sini hanya dipakai untuk tombol.
  const syncLib = () => import('#lib/autosync.svelte');

  /** Pesan hasil tombol (galat pembayaran, akun dihapus, dst.); selain itu status sync. */
  let notice = $state('');
  /** Pilihan keluar sedang ditampilkan (simpan data di HP atau hapus). */
  let leaving = $state(false);

  const billing = $derived(account.billing);
  const status = $derived.by(() => {
    if (account.busy) return _('Menyinkronkan…');
    switch (account.problem) {
      case 'premium':
        return _('Sinkronisasi butuh Premium. Data tetap aman di perangkat.');
      case 'expired':
        return _('Sesi berakhir. Masuk lagi untuk sinkron.');
      case 'offline':
        return _('Tidak ada koneksi. Perubahan dikirim otomatis saat tersambung lagi.');
      case 'failed':
        return _('Sinkron gagal. Data tetap aman di perangkat; coba lagi nanti.');
    }
    if (!account.lastAt) return '';
    const time = new Date(account.lastAt).toLocaleTimeString(dateLocale(), {
      hour: '2-digit',
      minute: '2-digit',
    });
    return _('Tersinkron {0}', time);
  });

  async function sync() {
    notice = '';
    await (await syncLib()).syncNow();
  }

  async function subscribe(plan: string) {
    if (!account.session) return;
    try {
      window.location.href = await startCheckout(account.session.token, plan);
    } catch (e) {
      notice = (e as Error).message;
    }
  }

  async function signIn() {
    notice = '';
    account.loginMessage = '';
    if (isNative()) {
      try {
        await startNativeLogin();
      } catch {
        notice = _('Tidak bisa membuka browser untuk login.');
      }
      return;
    }
    window.location.href = loginUrl(`${window.location.origin}/auth/callback`);
  }

  async function signOut() {
    await (await syncLib()).signOut();
    leaving = false;
    notice = '';
  }

  /**
   * Keluar lalu hapus data dari perangkat ini (HP bersama). Hanya bila sync barusan berhasil dan tidak
   * ada perubahan yang tertinggal; selain itu data dibiarkan agar tidak ada yang hilang.
   */
  async function signOutAndWipe() {
    const lib = await syncLib();
    const synced = await lib.syncNow();
    if (!synced || (await (await import('#lib/sync')).hasUnsyncedChanges())) {
      notice = _('Data belum tersimpan di server, jadi TIDAK dihapus dari HP ini.');
      leaving = false;
      return;
    }
    if (!confirm(_('Hapus semua data keuangan dari HP ini? Data tetap ada di akun Anda.'))) return;
    await lib.signOutAndWipe();
    leaving = false;
    notice = _('Anda sudah keluar dan data di HP ini dihapus. Masuk lagi untuk memulihkannya.');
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
      (await syncLib()).accountRemoved();
      notice = _('Akun dan data di server telah dihapus.');
    } catch (e) {
      notice = (e as Error).message;
    }
  }
</script>

{#if loginEnabled()}
  <section class="card flex flex-col gap-2 p-4 text-sm" aria-label={_('Akun dan sinkronisasi')}>
    <h2 class="section-title">{_('Akun & sinkronisasi')}</h2>
    {#if account.session}
      <p class="truncate font-semibold">{account.session.user.email}</p>
      <p class="text-muted" role="status">{notice || status}</p>
      {#if billing}
        <p class="font-semibold">{billingLabel(billing)}</p>
        {#if billing.syncFree}
          <p class="text-muted">{_('Sinkronisasi gratis untuk saat ini.')}</p>
        {:else if billing.reason !== 'subscription' || billing.until !== null}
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
        <button class="btn btn-primary" disabled={account.busy} onclick={sync}>
          {_('Sinkronkan')}
        </button>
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
          <button class="btn btn-secondary" disabled={account.busy} onclick={signOut}>
            {_('Keluar, data tetap di HP ini')}
          </button>
          <button class="btn btn-danger" disabled={account.busy} onclick={signOutAndWipe}>
            {_('Keluar dan hapus data dari HP ini')}
          </button>
          <button class="btn btn-ghost" onclick={() => (leaving = false)}>{_('Batal')}</button>
        </div>
      {/if}
    {:else}
      <p class="text-muted">{_('Masuk untuk menyinkronkan data antara HP dan web. Opsional.')}</p>
      {#if notice || account.loginMessage || status}
        <p class="text-muted" role="status">{notice || account.loginMessage || status}</p>
      {/if}
      <button class="btn btn-secondary mt-1 w-full" onclick={signIn}>
        {_('Masuk dengan Google')}
      </button>
    {/if}
  </section>
{/if}
