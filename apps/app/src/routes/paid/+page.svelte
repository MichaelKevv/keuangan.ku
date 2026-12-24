<script lang="ts">
  import { t as _ } from '@tl/core';
  import { BRAND } from '@tl/shared/brand';
  // Midtrans mengarahkan ke sini. Parameter di URL sengaja tidak dibaca: yang mengaktifkan paket
  // hanya webhook ke server, dan status sebenarnya tampil di Profil.
</script>

<svelte:head>
  <title>{_('Pembayaran')} · {BRAND.name}</title>
</svelte:head>

<main class="page">
  <section class="card flex max-w-xl flex-col gap-3 p-5">
    <h1 class="text-xl font-bold">{_('Pembayaran sedang diproses')}</h1>
    <p>
      {_(
        'Paket aktif sendiri setelah pembayaran dikonfirmasi. Bila Anda membayar dari aplikasi Android, tutup halaman ini untuk kembali ke aplikasi.',
      )}
    </p>
    <a class="btn btn-primary self-start" href="/profile">{_('Buka Profil')}</a>
  </section>
</main>
