<script lang="ts">
  import { dayKey, transactionsToCsv } from '@tl/core';
  import { BRAND } from '@tl/shared/brand';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';
  import { settings, type Theme } from '#lib/settings.svelte';
  import AccountBar from '#lib/components/AccountBar.svelte';
  import { onMount, type Component } from 'svelte';
  import { downloadText } from '#lib/download';
  // Cadangan/impor (menyeret semua skema Zod) dimuat saat tombol ditekan saja.
  const backupLib = () => import('#lib/backup');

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

  // Bagian keamanan (PIN) dan penulis XLSX/PDF dimuat lazy: tidak menambah JS awal.
  let Security = $state<Component | null>(null);
  let AutoCapture = $state<Component | null>(null);
  onMount(() => {
    void import('#lib/components/SecuritySection.svelte').then((m) => (Security = m.default));
    if (
      (
        globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }
      ).Capacitor?.isNativePlatform?.()
    ) {
      void import('#lib/components/AutoCaptureSection.svelte').then(
        (m) => (AutoCapture = m.default),
      );
    }
  });
  async function exportExcel() {
    try {
      const m = await import('#lib/exporters');
      const n = m.exportXlsx({
        txs: txs.current,
        wallets: wallets.current,
        categories: categories.current,
      });
      ok(`${n} transaksi diekspor ke Excel.`);
    } catch (e) {
      fail(e);
    }
  }
  async function exportPdf() {
    try {
      const m = await import('#lib/exporters');
      m.printPeriodReport(
        { txs: txs.current, wallets: wallets.current, categories: categories.current },
        settings.startDay,
      );
      ok('Dialog cetak dibuka. Pilih "Simpan sebagai PDF".');
    } catch (e) {
      fail(e);
    }
  }

  function exportCsv() {
    const csv = transactionsToCsv(txs.current, wallets.current, categories.current);
    downloadText(`transaksi-${today()}.csv`, csv, 'text/csv;charset=utf-8');
    ok(`${txs.current.length} transaksi diekspor.`);
  }
  async function backup() {
    try {
      downloadText(
        `cadangan-${today()}.json`,
        await (await backupLib()).exportBackup(),
        'application/json',
      );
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
      const r = await (await backupLib()).importBackup(await file.text());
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
      const r = await (await backupLib()).importTransactionsCsv(await file.text());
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
      ok(`${await (await backupLib()).deleteAllTransactions()} transaksi dihapus.`);
    } catch (e) {
      fail(e);
    }
  }
</script>

<svelte:head>
  <title>Profil</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <h1>Profil</h1>
  </header>

  {#if error}
    <p class="notice notice-error" role="alert">{error}</p>
  {/if}
  {#if message}
    <p class="notice notice-ok" role="status">{message}</p>
  {/if}

  <div class="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start lg:gap-6">
    <div class="flex flex-col gap-4 lg:gap-6">
      <AccountBar />

      <nav class="card divide-y divide-line lg:hidden" aria-label="Kelola">
        {#each [{ href: '/categories', label: 'Kategori', icon: icons.tag }, { href: '/recurring', label: 'Tagihan & berulang', icon: icons.repeat }, { href: '/budget', label: 'Anggaran', icon: icons.target }, { href: '/split', label: 'Bagi tagihan', icon: icons.people }] as l (l.href)}
          <a href={l.href} class="flex min-h-13 items-center gap-3 px-4">
            <Icon svg={l.icon} class="text-muted" />
            <span class="flex-1 font-medium">{l.label}</span>
            <Icon svg={icons.right} size={18} class="text-muted" />
          </a>
        {/each}
      </nav>

      <section class="card flex flex-col gap-4 p-4 lg:p-5" aria-labelledby="look-title">
        <h2 id="look-title" class="section-title">Tampilan</h2>
        <div class="field-label">
          Tema
          <div class="seg" role="radiogroup" aria-label="Tema">
            {#each THEMES as t (t.value)}
              <button
                role="radio"
                aria-checked={settings.theme === t.value}
                onclick={() => settings.setTheme(t.value)}
              >
                {t.label}
              </button>
            {/each}
          </div>
        </div>
        <div class="flex items-center justify-between text-sm">
          <span class="font-semibold text-muted">Bahasa</span>
          <span>Indonesia <span class="text-muted">(English menyusul)</span></span>
        </div>
        <label class="field-label">
          Awal bulan keuangan (tanggal gajian)
          <select
            class="field px-2"
            value={settings.startDay}
            onchange={(e) => settings.setStartDay(Number(e.currentTarget.value))}
          >
            {#each DAYS as d (d)}
              <option value={d}>{d === 1 ? 'Tanggal 1 (bulan kalender)' : `Tanggal ${d}`}</option>
            {/each}
          </select>
          <span class="text-xs font-normal">
            Berlaku untuk Beranda, Anggaran, dan Ringkasan. Disimpan per perangkat, tidak ikut
            tersinkron.
          </span>
        </label>
      </section>
    </div>

    <div class="flex flex-col gap-4 lg:gap-6">
      {#if AutoCapture}<AutoCapture />{/if}
      {#if Security}<Security />{/if}
      <section class="card flex flex-col gap-3 p-4 lg:p-5" aria-labelledby="data-title">
        <h2 id="data-title" class="section-title">Data</h2>
        <div class="grid grid-cols-1 gap-2">
          <button class="btn btn-secondary justify-start" onclick={exportCsv}>
            <Icon svg={icons.download} size={18} class="text-muted" />Ekspor transaksi (CSV)
          </button>
          <button class="btn btn-secondary justify-start" onclick={exportExcel}>
            <Icon svg={icons.download} size={18} class="text-muted" />Ekspor transaksi (Excel)
          </button>
          <button class="btn btn-secondary justify-start" onclick={exportPdf}>
            <Icon svg={icons.download} size={18} class="text-muted" />Laporan periode ini (PDF)
          </button>
          <button class="btn btn-secondary justify-start" onclick={backup}>
            <Icon svg={icons.download} size={18} class="text-muted" />Unduh cadangan lengkap (JSON)
          </button>
          <label class="btn btn-secondary cursor-pointer justify-start">
            <Icon svg={icons.archive} size={18} class="text-muted" />Pulihkan dari cadangan (JSON)
            <input type="file" accept=".json,application/json" class="sr-only" onchange={restore} />
          </label>
          <label class="btn btn-secondary cursor-pointer justify-start">
            <Icon svg={icons.archive} size={18} class="text-muted" />Impor transaksi (CSV)
            <input type="file" accept=".csv,text/csv" class="sr-only" onchange={importCsv} />
          </label>
        </div>
        <p class="text-xs text-muted">
          Impor CSV memakai format yang sama dengan ekspor di atas. Mengimpor berkas yang sama dua
          kali tidak menggandakan data. Impor dari Excel atau aplikasi lain belum tersedia: simpan
          sebagai CSV dengan kolom yang sama.
        </p>
        <div class="border-t border-line pt-3">
          <button class="btn btn-danger w-full justify-start" onclick={wipe}>
            <Icon svg={icons.trash} size={18} />Hapus semua transaksi
          </button>
        </div>
      </section>
    </div>
  </div>

  <p class="text-center text-xs text-muted lg:text-left">
    {BRAND.name} oleh {BRAND.owner} · data tersimpan di perangkat Anda
  </p>
</main>
