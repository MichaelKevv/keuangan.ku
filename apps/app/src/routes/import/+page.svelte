<script lang="ts">
  import { nameOf, t as _ } from '@tl/core';
  import {
    EMPTY_MAP,
    dayKey,
    formatRupiah,
    guessMapping,
    mapTableRows,
    type ColumnMap,
  } from '@tl/core';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';
  import { readTableFile } from '#lib/fileimport';
  import { filePicker } from '#lib/pickfile';

  // Penyedia berkas Android memberi label CSV berbeda-beda, jadi daftarnya sengaja longgar.
  const TABLE_TYPES = [
    'text/*',
    'application/csv',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/octet-stream',
  ];

  const wallets = live(
    // Impor bebas kolom membaca nominal sebagai Rupiah: hanya dompet Rupiah sebagai tujuan.
    () =>
      db.wallets
        .filter((w) => w.deletedAt === null && !w.archived && w.currency === 'IDR')
        .sortBy('sortOrder'),
    [],
  );

  let table = $state<string[][] | null>(null);
  let fileName = $state('');
  let map = $state<ColumnMap>({ ...EMPTY_MAP });
  let dateOrder = $state<'dmy' | 'mdy'>('dmy');
  let positiveAs = $state<'expense' | 'income'>('expense');
  let walletChoice = $state('');
  let busy = $state(false);
  let error = $state('');
  let done = $state('');

  const defaultWallet = $derived(walletChoice || wallets.current[0]?.name || 'Tunai');
  const header = $derived(table?.[0] ?? []);
  const parsed = $derived(
    table ? mapTableRows(table, map, { dateOrder, positiveAs, defaultWallet }) : null,
  );
  const preview = $derived(parsed?.rows.slice(0, 5) ?? []);
  const hasKindSource = $derived(map.kind !== null || map.income !== null || map.expense !== null);

  const FIELDS: { key: keyof ColumnMap; label: string }[] = [
    { key: 'date', label: _('Tanggal (wajib)') },
    { key: 'amount', label: _('Nominal') },
    { key: 'income', label: _('Kolom pemasukan') },
    { key: 'expense', label: _('Kolom pengeluaran') },
    { key: 'kind', label: _('Jenis (masuk/keluar)') },
    { key: 'category', label: _('Kategori') },
    { key: 'wallet', label: _('Dompet') },
    { key: 'toWallet', label: _('Dompet tujuan (transfer)') },
    { key: 'note', label: _('Catatan') },
  ];
  const KIND_LABEL = { income: _('Pemasukan'), expense: _('Pengeluaran'), transfer: _('Transfer') };

  const pickFailed = (err: unknown) => {
    table = null;
    error = err instanceof Error ? err.message : _('Berkas tidak bisa dibaca');
  };
  async function pick(file: File) {
    error = '';
    done = '';
    try {
      const t = await readTableFile(file);
      if (t.length < 2) throw new Error(_('Berkas kosong atau hanya berisi judul kolom.'));
      table = t;
      fileName = file.name;
      map = guessMapping(t[0]!);
    } catch (err) {
      pickFailed(err);
    }
  }

  const picker = filePicker(TABLE_TYPES, pick, pickFailed);

  function setColumn(key: keyof ColumnMap, value: string) {
    map = { ...map, [key]: value === '' ? null : Number(value) };
  }

  async function run() {
    if (!parsed || parsed.rows.length === 0 || busy) return;
    busy = true;
    try {
      // Penyimpan (menyeret semua skema Zod) dimuat saat tombol ditekan saja.
      const { importRows } = await import('#lib/backup');
      const r = await importRows(parsed.rows, parsed.errors);
      const extra = [
        r.duplicates ? _('{0} sudah ada (dilewati)', r.duplicates) : '',
        r.createdWallets.length ? _('dompet baru: {0}', r.createdWallets.join(', ')) : '',
        r.createdCategories.length ? _('kategori baru: {0}', r.createdCategories.join(', ')) : '',
        r.errors.length ? _('{0} baris dilewati', r.errors.length) : '',
      ].filter(Boolean);
      done = _('{0} transaksi masuk{1}.', r.added, extra.length ? '; ' + extra.join('; ') : '');
      table = null;
    } catch (err) {
      error = err instanceof Error ? err.message : _('Impor gagal');
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head>
  <title>{_('Impor transaksi')}</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <h1>{_('Impor transaksi')}</h1>
    <a href="/profile" class="btn btn-ghost">{_('Kembali')}</a>
  </header>

  {#if error}<p class="notice notice-error" role="alert">{error}</p>{/if}
  {#if done}
    <p class="notice" role="status">{_('Impor selesai: {0}', done)}</p>
  {/if}

  <section class="card flex flex-col gap-3 p-4 lg:p-6">
    <p class="text-sm text-muted">
      {_(
        'Pilih berkas CSV atau Excel (.xlsx): hasil ekspor aplikasi ini, Money Manager, Money Lover, mutasi bank, atau spreadsheet buatan sendiri. Berkas dibaca di perangkat ini saja, tidak dikirim ke mana pun.',
      )}
    </p>
    <label class="btn btn-primary cursor-pointer self-start">
      <Icon svg={icons.archive} size={18} />{table ? _('Ganti berkas') : _('Pilih berkas')}
      <input
        type="file"
        accept=".csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        class="sr-only"
        onclick={picker.onclick}
        onchange={picker.onchange}
      />
    </label>
    {#if table}
      <p class="text-sm">
        <span class="font-semibold">{fileName}</span>
        <span class="text-muted">{_('· {0} baris', table.length - 1)}</span>
      </p>
    {/if}
  </section>

  {#if table && parsed}
    <section class="card flex flex-col gap-3 p-4 lg:p-6" aria-labelledby="map-title">
      <h2 id="map-title" class="section-title">{_('Cocokkan kolom')}</h2>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {#each FIELDS as f (f.key)}
          <label class="field-label">
            {f.label}
            <select
              class="field px-2"
              value={map[f.key] === null ? '' : String(map[f.key])}
              onchange={(e) => setColumn(f.key, e.currentTarget.value)}
            >
              <option value="">{_('Tidak ada')}</option>
              {#each header as h, i (i)}
                <option value={String(i)}>{h || _('Kolom {0}', i + 1)}</option>
              {/each}
            </select>
          </label>
        {/each}
        <label class="field-label">
          {_('Urutan tanggal')}
          <select class="field px-2" bind:value={dateOrder}>
            <option value="dmy">{_('Hari/bulan/tahun (31/12/2026)')}</option>
            <option value="mdy">{_('Bulan/hari/tahun (12/31/2026)')}</option>
          </select>
        </label>
        {#if map.amount !== null && !hasKindSource}
          <label class="field-label">
            {_('Nominal positif berarti')}
            <select class="field px-2" bind:value={positiveAs}>
              <option value="expense">{_('Pengeluaran')}</option>
              <option value="income">{_('Pemasukan')}</option>
            </select>
          </label>
        {/if}
        {#if map.wallet === null}
          <label class="field-label">
            {_('Masukkan ke dompet')}
            <select
              class="field px-2"
              value={defaultWallet}
              onchange={(e) => (walletChoice = e.currentTarget.value)}
            >
              {#each wallets.current as w (w.id)}<option value={w.name}>{nameOf(w)}</option>{/each}
            </select>
          </label>
        {/if}
      </div>
    </section>

    <section class="card flex flex-col gap-3 p-4 lg:p-6" aria-labelledby="preview-title">
      <h2 id="preview-title" class="section-title">{_('Pratinjau')}</h2>
      {#if preview.length}
        <ul class="divide-y divide-line text-sm">
          {#each preview as r, i (i)}
            <li class="flex items-center gap-3 py-2">
              <span class="min-w-0 flex-1">
                <span class="block truncate font-semibold">
                  {r.note || r.category || KIND_LABEL[r.kind]}
                </span>
                <span class="block text-xs text-muted">
                  {dayKey(r.occurredAt)} · {r.wallet}{r.toWallet
                    ? ` → ${r.toWallet}`
                    : ''}{r.category ? ` · ${r.category}` : ''}
                </span>
              </span>
              <span
                class="num font-bold {r.kind === 'income'
                  ? 'text-income'
                  : r.kind === 'expense'
                    ? 'text-expense'
                    : ''}"
              >
                {r.kind === 'income' ? '+' : r.kind === 'expense' ? '−' : ''}{formatRupiah(
                  r.amount,
                )}
              </span>
            </li>
          {/each}
        </ul>
      {/if}
      {#if parsed.errors.length}
        <div class="notice notice-error text-sm">
          <p class="font-semibold">{_('{0} baris akan dilewati', parsed.errors.length)}</p>
          <ul class="list-disc pl-5">
            {#each parsed.errors.slice(0, 3) as e, i (i)}<li>{e}</li>{/each}
          </ul>
        </div>
      {/if}
      <button
        class="btn btn-primary lg:self-end lg:px-8"
        disabled={busy || parsed.rows.length === 0}
        onclick={run}
      >
        {busy ? _('Mengimpor…') : _('Impor {0} transaksi', parsed.rows.length)}
      </button>
      <p class="text-xs text-muted">
        {_(
          'Dompet dan kategori yang belum ada akan dibuat. Mengimpor berkas yang sama dua kali tidak menggandakan data.',
        )}
      </p>
    </section>
  {/if}
</main>
