<script lang="ts">
  import { onMount } from 'svelte';
  import {
    autoCaptureEnabled,
    isNative,
    openNotificationAccessSettings,
    runAutoCapture,
  } from '#lib/native';

  let enabled = $state(false);
  let status = $state('');

  const refresh = async () => (enabled = await autoCaptureEnabled());
  onMount(() => {
    void refresh();
    // Kembali dari layar pengaturan sistem: periksa ulang izinnya.
    const onVisible = () => !document.hidden && void refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  });

  async function checkNow() {
    const r = await runAutoCapture();
    status = r
      ? `${r.recorded} transaksi dicatat` +
        (r.unmatchedSources.length
          ? `. Buat dompet bernama ${r.unmatchedSources.join(', ')} agar notifikasinya bisa dicatat.`
          : '.')
      : 'Tidak ada notifikasi baru.';
  }
</script>

{#if isNative()}
  <section class="card flex flex-col gap-3 p-4 lg:p-5" aria-labelledby="auto-title">
    <h2 id="auto-title" class="section-title">Auto-catat dari notifikasi</h2>
    <p class="text-sm text-muted">
      Membaca notifikasi BCA, Mandiri, BRI, GoPay, OVO, DANA, dan ShopeePay untuk mencatat
      transaksi. Seluruhnya diproses di HP ini; teks notifikasi tidak dikirim ke mana pun.
      Notifikasi aplikasi lain tidak dibaca. Dompet harus bernama sama dengan sumbernya (mis.
      "BCA").
    </p>
    <p class="text-sm font-semibold">{enabled ? 'Aktif' : 'Belum diaktifkan'}</p>
    <div class="flex flex-wrap gap-2">
      <button class="btn btn-secondary" onclick={openNotificationAccessSettings}>
        {enabled ? 'Kelola akses notifikasi' : 'Aktifkan akses notifikasi'}
      </button>
      {#if enabled}
        <button class="btn btn-primary" onclick={checkNow}>Periksa sekarang</button>
      {/if}
    </div>
    {#if status}<p class="notice notice-ok" role="status">{status}</p>{/if}
  </section>
{/if}
