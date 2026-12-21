<script lang="ts">
  import { dayKey, transactionsToCsv } from '@tl/core';
  import { BRAND } from '@tl/shared';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import { settings, type Theme } from '#lib/settings.svelte';
  import AccountBar from '#lib/components/AccountBar.svelte';
  import { downloadText } from '#lib/download';
  import {
    deleteAllTransactions,
    exportBackup,
    importBackup,
    importTransactionsCsv,
  } from '#lib/backup';

  const txs = live(() => db.transactions.filter((t) => t.deletedAt === null).toArray(), []);
  const wallets = live(() => db.wallets.filter((w) => w.deletedAt === null).toArray(), []);
  const categories = live(() => db.categories.filter((c) => c.deletedAt === null).toArray(), []);

  const THEMES: { value: Theme; label: string }[] = [
    { value: 'system', label: 'Ikuti sistem' },
    { value: 'light', label: 'Terang' },
    { value: 'dark', label: 'Gelap' },
  ];
  const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

  let message = $state('');
  let error = $state('');
  const fail = (e: unknown) => {
    message = '';
    error = e instanceof Error ? e.message : 'Terjadi kesalahan';
  };
  const ok = (m: string) => {
    error = '';
    message = m;
  };

  const today = () => dayKey(Date.now());

  function exportCsv() {
    const csv = transactionsToCsv(txs.current, wallets.current, categories.current);
    downloadText(`transaksi-${today()}.csv`, csv, 'text/csv;charset=utf-8');
    ok(`${txs.current.length} transaksi diekspor.`);
  }
  async function backup() {
    try {
      downloadText(`cadangan-${today()}.json`, await exportBackup(), 'application/json');
      ok(
        'Cadangan diunduh. Simpan di tempat yang aman: berkas ini berisi seluruh data keuangan Anda.',
      );
    } catch (e) {
      fail(e);
    }
  }
  async function restore(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const r = await importBackup(await file.text());
      ok(
        `Dipulihkan: ${r.added} baru, ${r.updated} diperbarui, ${r.unchanged} sudah terbaru` +
          (r.invalid ? `, ${r.invalid} dilewati karena tidak valid.` : '.'),
      );
    } catch (err) {
      fail(err);
    }
  }
  async function importCsv(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const r = await importTransactionsCsv(await file.text());
      const extra = [
        r.duplicates ? `${r.duplicates} sudah ada` : '',
        r.createdWallets.length ? `dompet baru: ${r.createdWallets.join(', ')}` : '',
        r.createdCategories.length ? `kategori baru: ${r.createdCategories.join(', ')}` : '',
        r.errors.length ? `${r.errors.length} baris bermasalah (${r.errors[0]})` : '',
      ].filter(Boolean);
      ok(
        `Impor selesai: ${r.added} transaksi masuk${extra.length ? '; ' + extra.join('; ') : '.'}`,
      );
    } catch (err) {
      fail(err);
    }
  }
  async function wipe() {
    if (!confirm('Hapus SEMUA transaksi di perangkat ini? Dompet dan kategori tetap ada.')) return;
    if (!confirm('Yakin? Sebaiknya unduh cadangan dulu. Tindakan ini ikut tersinkron ke akun.'))
      return;
    try {
      ok(`${await deleteAllTransactions()} transaksi dihapus.`);
    } catch (e) {
      fail(e);
    }
  }
</script>

<svelte:head>
  <title>Profil</title>
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-md flex-col gap-4 bg-slate-50 p-4 text-slate-900">
  <h1 class="text-xl font-bold">Profil</h1>

  <AccountBar />

  {#if error}
    <p class="rounded-lg bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>
  {/if}
  {#if message}
    <p class="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{message}</p>
  {/if}

  <section class="flex flex-col gap-2 rounded-2xl bg-white p-4 shadow-sm" aria-label="Kelola">
    <h2 class="font-semibold">Kelola</h2>
    {#each [{ href: '/categories', label: '🏷️ Kategori' }, { href: '/recurring', label: '🔁 Tagihan & berulang' }] as l (l.href)}
      <a href={l.href} class="flex min-h-11 items-center justify-between">
        <span>{l.label}</span><span class="text-slate-400">›</span>
      </a>
    {/each}
  </section>

  <section class="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm" aria-label="Tampilan">
    <h2 class="font-semibold">Tampilan</h2>
    <div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Tema">
      {#each THEMES as t (t.value)}
        <button
          role="radio"
          aria-checked={settings.theme === t.value}
          class="min-h-11 rounded-lg border px-2 text-sm {settings.theme === t.value
            ? 'border-emerald-600 bg-emerald-50 font-semibold'
            : 'border-slate-300'}"
          onclick={() => settings.setTheme(t.value)}
        >
          {t.label}
        </button>
      {/each}
    </div>
    <div class="flex items-center justify-between text-sm">
      <span>Bahasa</span>
      <span class="text-slate-500">Indonesia (English menyusul)</span>
    </div>
    <label class="flex flex-col gap-1 text-sm">
      Awal bulan keuangan (tanggal gajian)
      <select
        class="min-h-11 rounded-lg border border-slate-300 px-2"
        value={settings.startDay}
        onchange={(e) => settings.setStartDay(Number(e.currentTarget.value))}
      >
        {#each DAYS as d (d)}
          <option value={d}>{d === 1 ? 'Tanggal 1 (bulan kalender)' : `Tanggal ${d}`}</option>
        {/each}
      </select>
      <span class="text-xs text-slate-500">
        Berlaku untuk Beranda, Anggaran, dan Ringkasan. Disimpan per perangkat, tidak ikut
        tersinkron.
      </span>
    </label>
  </section>

  <section class="flex flex-col gap-2 rounded-2xl bg-white p-4 shadow-sm" aria-label="Data">
    <h2 class="font-semibold">Data</h2>
    <button class="min-h-11 rounded-lg border border-slate-300 text-left px-3" onclick={exportCsv}>
      Ekspor transaksi (CSV)
    </button>
    <button class="min-h-11 rounded-lg border border-slate-300 text-left px-3" onclick={backup}>
      Unduh cadangan lengkap (JSON)
    </button>
    <label
      class="flex min-h-11 cursor-pointer items-center rounded-lg border border-slate-300 px-3"
    >
      Pulihkan dari cadangan (JSON)
      <input type="file" accept=".json,application/json" class="sr-only" onchange={restore} />
    </label>
    <label
      class="flex min-h-11 cursor-pointer items-center rounded-lg border border-slate-300 px-3"
    >
      Impor transaksi (CSV)
      <input type="file" accept=".csv,text/csv" class="sr-only" onchange={importCsv} />
    </label>
    <p class="text-xs text-slate-500">
      Impor CSV memakai format yang sama dengan ekspor di atas. Mengimpor berkas yang sama dua kali
      tidak menggandakan data. Impor Excel/PDF belum tersedia.
    </p>
    <button
      class="min-h-11 rounded-lg border border-rose-200 px-3 text-left text-rose-700"
      onclick={wipe}
    >
      Hapus semua transaksi
    </button>
  </section>

  <p class="text-center text-xs text-slate-500">{BRAND.name} · data tersimpan di perangkat Anda</p>
</main>
