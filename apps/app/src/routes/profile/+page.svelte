<script lang="ts">
  import { t as _, type Lang } from '@tl/core';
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
  import { filePicker } from '#lib/pickfile';
  // Cadangan/impor (menyeret semua skema Zod) dimuat saat tombol ditekan saja.
  const backupLib = () => import('#lib/backup');

  const txs = live(() => db.transactions.filter((t) => t.deletedAt === null).toArray(), []);
  const wallets = live(() => db.wallets.filter((w) => w.deletedAt === null).toArray(), []);
  const categories = live(() => db.categories.filter((c) => c.deletedAt === null).toArray(), []);

  const THEMES: { value: Theme; label: string }[] = [
    { value: 'system', label: _('Ikuti sistem') },
    { value: 'light', label: _('Terang') },
    { value: 'dark', label: _('Gelap') },
  ];
  const LANGS: { value: Lang; label: string }[] = [
    { value: 'id', label: 'Indonesia' },
    { value: 'en', label: 'English' },
  ];
  // Kamus dipasang saat aplikasi mulai (hooks.client.ts), jadi ganti bahasa = muat ulang.
  function switchLang(value: Lang) {
    if (value === settings.lang) return;
    settings.setLang(value);
    location.reload();
  }
  const DAYS = Array.from({ length: 28 }, (_x, i) => i + 1);

  let message = $state('');
  let error = $state('');
  const fail = (e: unknown) => {
    message = '';
    error = e instanceof Error ? e.message : _('Terjadi kesalahan');
  };
  const ok = (m: string) => {
    error = '';
    message = m;
  };

  const today = () => dayKey(Date.now());

  // Bagian keamanan (PIN) dan penulis XLSX/PDF dimuat lazy: tidak menambah JS awal.
  let Security = $state<Component | null>(null);
  let AutoCapture = $state<Component | null>(null);
  let Phone = $state<Component | null>(null);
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
      void import('#lib/components/PhoneSection.svelte').then((m) => (Phone = m.default));
    }
  });
  async function exportExcel() {
    try {
      const m = await import('#lib/exporters');
      const n = await m.exportXlsx({
        txs: txs.current,
        wallets: wallets.current,
        categories: categories.current,
      });
      if (n !== null) ok(_('{0} transaksi diekspor ke Excel.', n));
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
      ok(_('Dialog cetak dibuka. Pilih "Simpan sebagai PDF".'));
    } catch (e) {
      fail(e);
    }
  }

  async function exportCsv() {
    try {
      const csv = transactionsToCsv(txs.current, wallets.current, categories.current);
      const n = txs.current.length;
      if (await downloadText(`transaksi-${today()}.csv`, csv, 'text/csv;charset=utf-8'))
        ok(_('{0} transaksi diekspor.', n));
    } catch (e) {
      fail(e);
    }
  }
  async function backup() {
    try {
      const saved = await downloadText(
        `cadangan-${today()}.json`,
        await (await backupLib()).exportBackup(),
        'application/json',
      );
      if (!saved) return;
      ok(
        _(
          'Cadangan diunduh. Simpan di tempat yang aman: berkas ini berisi seluruh data keuangan Anda.',
        ),
      );
    } catch (e) {
      fail(e);
    }
  }
  async function restore(file: File) {
    try {
      const r = await (await backupLib()).importBackup(await file.text());
      await (await import('#lib/prefs')).applyStartDay();
      ok(
        _(
          'Dipulihkan: {0} baru, {1} diperbarui, {2} sudah terbaru',
          r.added,
          r.updated,
          r.unchanged,
        ) + (r.invalid ? _(', {0} dilewati karena tidak valid.', r.invalid) : '.'),
      );
    } catch (err) {
      fail(err);
    }
  }
  const restorePicker = filePicker(['application/json'], restore, fail);
  async function wipe() {
    if (!confirm(_('Hapus SEMUA transaksi di perangkat ini? Dompet dan kategori tetap ada.')))
      return;
    if (!confirm(_('Yakin? Sebaiknya unduh cadangan dulu. Tindakan ini ikut tersinkron ke akun.')))
      return;
    try {
      ok(_('{0} transaksi dihapus.', await (await backupLib()).deleteAllTransactions()));
    } catch (e) {
      fail(e);
    }
  }
</script>

<svelte:head>
  <title>{_('Profil')}</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <h1>{_('Profil')}</h1>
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

      <nav class="card divide-y divide-line lg:hidden" aria-label={_('Kelola')}>
        {#each [{ href: '/categories', label: _('Kategori'), icon: icons.tag }, { href: '/recurring', label: _('Tagihan & berulang'), icon: icons.repeat }, { href: '/budget', label: _('Anggaran'), icon: icons.target }, { href: '/split', label: _('Bagi tagihan'), icon: icons.people }] as l (l.href)}
          <a href={l.href} class="flex min-h-13 items-center gap-3 px-4">
            <Icon svg={l.icon} class="text-muted" />
            <span class="flex-1 font-medium">{l.label}</span>
            <Icon svg={icons.right} size={18} class="text-muted" />
          </a>
        {/each}
      </nav>

      <section class="card flex flex-col gap-4 p-4 lg:p-5" aria-labelledby="look-title">
        <h2 id="look-title" class="section-title">{_('Tampilan')}</h2>
        <div class="field-label">
          {_('Tema')}
          <div class="seg" role="radiogroup" aria-label={_('Tema')}>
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
        <div class="flex flex-col gap-2">
          <span class="field-label">{_('Bahasa')}</span>
          <!-- Nama bahasa sengaja tidak diterjemahkan: selalu terbaca oleh penuturnya. -->
          <div class="seg" role="radiogroup" aria-label={_('Bahasa')}>
            {#each LANGS as l (l.value)}
              <button
                role="radio"
                lang={l.value}
                aria-checked={settings.lang === l.value}
                onclick={() => switchLang(l.value)}
              >
                {l.label}
              </button>
            {/each}
          </div>
        </div>
        <label class="field-label">
          {_('Awal bulan keuangan (tanggal gajian)')}
          <select
            class="field px-2"
            value={settings.startDay}
            onchange={async (e) => {
              const day = Number(e.currentTarget.value);
              await (await import('#lib/prefs')).saveStartDay(day);
            }}
          >
            {#each DAYS as d (d)}
              <option value={d}>
                {d === 1 ? _('Tanggal 1 (bulan kalender)') : _('Tanggal {0}', d)}
              </option>
            {/each}
          </select>
          <span class="text-xs font-normal">
            {_(
              'Berlaku untuk Hari ini, Riwayat, Anggaran, dan Ringkasan, di semua perangkat dengan akun Anda.',
            )}
          </span>
        </label>
      </section>
    </div>

    <div class="flex flex-col gap-4 lg:gap-6">
      {#if Phone}<Phone />{/if}
      {#if AutoCapture}<AutoCapture />{/if}
      {#if Security}<Security />{/if}
      <section class="card flex flex-col gap-3 p-4 lg:p-5" aria-labelledby="data-title">
        <h2 id="data-title" class="section-title">{_('Data')}</h2>
        <div class="grid grid-cols-1 gap-2">
          <button class="btn btn-secondary justify-start" onclick={exportCsv}>
            <Icon svg={icons.download} size={18} class="text-muted" />{_('Ekspor transaksi (CSV)')}
          </button>
          <button class="btn btn-secondary justify-start" onclick={exportExcel}>
            <Icon svg={icons.download} size={18} class="text-muted" />{_(
              'Ekspor transaksi (Excel)',
            )}
          </button>
          <button class="btn btn-secondary justify-start" onclick={exportPdf}>
            <Icon svg={icons.download} size={18} class="text-muted" />{_(
              'Laporan periode ini (PDF)',
            )}
          </button>
          <button class="btn btn-secondary justify-start" onclick={backup}>
            <Icon svg={icons.download} size={18} class="text-muted" />{_(
              'Unduh cadangan lengkap (JSON)',
            )}
          </button>
          <label class="btn btn-secondary cursor-pointer justify-start">
            <Icon svg={icons.archive} size={18} class="text-muted" />{_(
              'Pulihkan dari cadangan (JSON)',
            )}
            <input
              type="file"
              accept=".json,application/json"
              class="sr-only"
              onclick={restorePicker.onclick}
              onchange={restorePicker.onchange}
            />
          </label>
          <a href="/import" class="btn btn-secondary justify-start">
            <Icon svg={icons.archive} size={18} class="text-muted" />{_(
              'Impor transaksi (CSV / Excel)',
            )}
          </a>
        </div>
        <p class="text-xs text-muted">
          {_(
            'Impor menerima ekspor aplikasi ini, Money Manager, Money Lover, mutasi bank, atau spreadsheet sendiri; kolom dicocokkan sebelum disimpan. Mengimpor berkas yang sama dua kali tidak menggandakan data.',
          )}
        </p>
        <div class="border-t border-line pt-3">
          <button class="btn btn-danger w-full justify-start" onclick={wipe}>
            <Icon svg={icons.trash} size={18} />{_('Hapus semua transaksi')}
          </button>
        </div>
      </section>
    </div>
  </div>

  <p class="text-center text-xs text-muted lg:text-left">
    {_('{0} oleh {1} · data tersimpan di perangkat Anda', BRAND.name, BRAND.owner)}
    · <a class="inline-block py-3 underline" href="/privacy">{_('Kebijakan privasi')}</a>
  </p>
</main>
