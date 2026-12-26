<script lang="ts">
  import { nameOf, storedName, t as _ } from '@tl/core';
  import {
    BASE_CURRENCY,
    CURRENCIES,
    billsForMonth,
    formatMoney,
    monthOf,
    parseBalance,
    parseMoneyInput,
    editableAmount,
    walletBalance,
  } from '@tl/core';
  import type { Category, Wallet } from '@tl/shared';
  import { moneyInput } from '#lib/moneyinput';
  import { db } from '#lib/db';
  import { loadDebtMoves } from '#lib/debtmoves';
  import { live } from '#lib/live.svelte';
  import CategoryOptions from '#lib/components/CategoryOptions.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';

  /** Penulis data (menyeret Zod) dimuat saat dipakai: halaman ini mepet batas JS awal. */
  const manage = () => import('#lib/manage');

  const wallets = live(
    () => db.wallets.filter((w) => w.deletedAt === null).sortBy('sortOrder'),
    [],
  );
  const txs = live(() => db.transactions.filter((t) => t.deletedAt === null).toArray(), []);

  const moves = live(loadDebtMoves, []);
  const categories = live<Category[]>(
    () => db.categories.filter((c) => c.deletedAt === null).toArray(),
    [],
  );
  const recurrings = live(() => db.recurrings.filter((r) => r.deletedAt === null).toArray(), []);
  const unpaidBills = $derived(
    billsForMonth(recurrings.current, txs.current, monthOf(Date.now()), Date.now()).filter(
      (b) => !b.paid,
    ).length,
  );

  const KINDS: { value: Wallet['kind']; label: string }[] = [
    { value: 'cash', label: _('Tunai') },
    { value: 'bank', label: _('Bank') },
    { value: 'ewallet', label: _('E-wallet') },
    { value: 'other', label: _('Lainnya') },
  ];

  const active = $derived(wallets.current.filter((w) => !w.archived));
  const archived = $derived(wallets.current.filter((w) => w.archived));
  /** Total hanya Rupiah; dompet mata uang lain dijumlahkan per mata uangnya sendiri (tanpa kurs). */
  const total = $derived(
    active
      .filter((w) => w.currency === BASE_CURRENCY)
      .reduce((s, w) => s + walletBalance(w, txs.current, moves.current), 0),
  );
  const foreignTotals = $derived.by(() => {
    const m = new Map<string, number>();
    for (const w of active) {
      if (w.currency === BASE_CURRENCY) continue;
      m.set(w.currency, (m.get(w.currency) ?? 0) + walletBalance(w, txs.current, moves.current));
    }
    return [...m.entries()];
  });
  const balanceOf = (w: Wallet) =>
    formatMoney(walletBalance(w, txs.current, moves.current), w.currency);

  let error = $state('');
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : _('Terjadi kesalahan'));

  // Form tambah / ubah
  let editingId = $state<string | null>(null);
  let name = $state('');
  let kind = $state<Wallet['kind']>('cash');
  /** Dompet baru: saldo awal. Ubah dompet: saldo sekarang, karena itu yang dilihat pengguna. */
  let balanceText = $state('');
  let startText = '';
  let record = $state(true);
  let categoryId = $state('');
  let currency = $state(BASE_CURRENCY);
  let formOpen = $state(false);
  const editing = $derived(wallets.current.find((w) => w.id === editingId));
  const formCurrency = $derived(editing?.currency ?? currency);
  /** Selisih saldo yang diketik dengan saldo sekarang; null = isian tidak valid. */
  const diff = $derived.by(() => {
    if (!editing || balanceText === startText) return 0;
    const next = parseBalance(balanceText, formCurrency);
    return next === null ? null : next - walletBalance(editing, txs.current, moves.current);
  });
  const diffKind = $derived((diff ?? 0) < 0 ? 'expense' : 'income');
  const diffCategories = $derived(
    categories.current.filter((c) => c.kind === diffKind && !c.archived),
  );

  function startAdd() {
    editingId = null;
    name = '';
    kind = 'cash';
    balanceText = '';
    currency = BASE_CURRENCY;
    formOpen = true;
    error = '';
  }
  function startEdit(w: Wallet) {
    editingId = w.id;
    name = nameOf(w);
    kind = w.kind;
    balanceText = startText = editableAmount(
      walletBalance(w, txs.current, moves.current),
      w.currency,
    );
    record = true;
    categoryId = '';
    formOpen = true;
    error = '';
  }
  async function save(e: SubmitEvent) {
    e.preventDefault();
    const opening = balanceText.trim() === '' ? 0 : parseBalance(balanceText, formCurrency);
    const change = diff;
    if (opening === null || change === null) {
      error = _('Saldo tidak valid. Contoh: 150000, 150rb, 1,5jt');
      return;
    }
    try {
      const { addWallet, editWallet } = await manage();
      if (editing) {
        await editWallet(
          editing.id,
          { name: storedName(editing, name), kind },
          {
            diff: change,
            record,
            categoryId: diffCategories.some((c) => c.id === categoryId) ? categoryId : null,
          },
        );
      } else await addWallet({ name, kind, openingBalance: opening, currency });
      formOpen = false;
      error = '';
    } catch (err) {
      fail(err);
    }
  }
  async function archive(w: Wallet, value: boolean) {
    try {
      await (await manage()).updateWallet(w.id, { archived: value });
      error = '';
    } catch (err) {
      fail(err);
    }
  }
  async function remove(w: Wallet) {
    if (!confirm(_('Hapus dompet "{0}"?', nameOf(w)))) return;
    try {
      await (await manage()).deleteWallet(w.id);
      error = '';
    } catch (err) {
      fail(err);
    }
  }

  // Transfer
  let from = $state('');
  let to = $state('');
  let transferText = $state('');
  let transferNote = $state('');
  let transferOk = $state('');
  const fromId = $derived(from || active[0]?.id || '');
  const fromCurrency = $derived(active.find((w) => w.id === fromId)?.currency ?? BASE_CURRENCY);
  /** Tujuan transfer: hanya dompet bermata uang sama (transfer lintas mata uang butuh kurs). */
  const targets = $derived(active.filter((w) => w.id !== fromId && w.currency === fromCurrency));
  const toId = $derived(to && targets.some((w) => w.id === to) ? to : (targets[0]?.id ?? ''));

  async function transfer(e: SubmitEvent) {
    e.preventDefault();
    transferOk = '';
    const amount = parseMoneyInput(transferText, fromCurrency);
    if (amount === null) {
      error = _('Nominal transfer tidak valid.');
      return;
    }
    try {
      const { addTransaction } = await import('#lib/repo');
      await addTransaction({
        kind: 'transfer',
        amount,
        walletId: fromId,
        toWalletId: toId,
        note: transferNote,
      });
      transferText = '';
      transferNote = '';
      error = '';
      transferOk = _('Transfer dicatat.');
    } catch (err) {
      fail(err);
    }
  }
</script>

<svelte:head>
  <title>{_('Dompet')}</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <h1>{_('Dompet')}</h1>
    <button class="btn btn-primary" onclick={startAdd}>
      <Icon svg={icons.plus} size={18} />{_('Tambah dompet')}
    </button>
  </header>

  {#if error}
    <p class="notice notice-error" role="alert">{error}</p>
  {/if}

  <div class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-8">
    <div class="flex flex-col gap-4">
      <section class="hero p-5 lg:hidden" aria-label={_('Total saldo')}>
        <p class="text-sm text-white/75">{_('Total saldo dompet aktif')}</p>
        <p class="num text-3xl font-extrabold">{formatMoney(total)}</p>
        {#each foreignTotals as [cur, sum] (cur)}
          <p class="num text-sm font-semibold text-white/85">{formatMoney(sum, cur)}</p>
        {/each}
      </section>

      {#if formOpen}
        <form onsubmit={save} class="card flex flex-col gap-3 p-4 lg:p-5">
          <h2 class="section-title">{editingId ? _('Ubah dompet') : _('Dompet baru')}</h2>
          <div class="grid grid-cols-1 gap-3 lg:grid-cols-4">
            <label class="field-label">
              {_('Nama')}
              <input class="field" maxlength="60" required bind:value={name} />
            </label>
            <label class="field-label">
              {_('Jenis')}
              <select class="field px-2" bind:value={kind}>
                {#each KINDS as k (k.value)}
                  <option value={k.value}>{k.label}</option>
                {/each}
              </select>
            </label>
            <label class="field-label">
              {_('Mata uang')}
              <select class="field px-2" bind:value={currency} disabled={editingId !== null}>
                {#each Object.entries(CURRENCIES) as [code, c] (code)}
                  <option value={code}>{c.label}</option>
                {/each}
              </select>
            </label>
            <label class="field-label">
              {editingId ? _('Saldo saat ini') : _('Saldo awal')}
              <input
                class="field num"
                inputmode="decimal"
                autocomplete="off"
                placeholder={formCurrency === BASE_CURRENCY ? '0' : '0.00'}
                {@attach moneyInput(formCurrency)}
                bind:value={balanceText}
              />
            </label>
          </div>
          {#if diff}
            <div class="flex flex-col gap-3 rounded-lg border border-line p-3">
              <p class="text-sm">
                {_('Selisih')}
                <b class="num">{diff < 0 ? '−' : '+'}{formatMoney(Math.abs(diff), formCurrency)}</b>
              </p>
              <div class="seg" role="radiogroup" aria-label={_('Selisih saldo')}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={record}
                  onclick={() => (record = true)}
                >
                  {diffKind === 'expense' ? _('Catat pengeluaran') : _('Catat pemasukan')}
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={!record}
                  onclick={() => (record = false)}
                >
                  {_('Betulkan saja')}
                </button>
              </div>
              {#if record}
                <label class="field-label">
                  {_('Kategori')}
                  <select class="field px-2" bind:value={categoryId}>
                    <option value="">{_('Tanpa kategori')}</option>
                    <CategoryOptions categories={diffCategories} />
                  </select>
                </label>
              {/if}
              <p class="text-xs text-muted">
                {record
                  ? _('Selisihnya masuk Riwayat dan laporan sebagai transaksi hari ini.')
                  : _('Saldo berubah tanpa transaksi, jadi laporan tidak berubah.')}
              </p>
            </div>
          {/if}
          <div class="flex gap-2 lg:justify-end">
            <button
              type="button"
              class="btn btn-secondary flex-1 lg:flex-none"
              onclick={() => (formOpen = false)}
            >
              {_('Batal')}
            </button>
            <button class="btn btn-primary flex-1 lg:flex-none lg:px-8">{_('Simpan')}</button>
          </div>
        </form>
      {/if}

      <section aria-label={_('Daftar dompet')}>
        <ul
          class="card divide-y divide-line lg:grid lg:grid-cols-2 lg:gap-4 lg:divide-y-0 lg:border-0 lg:bg-transparent lg:shadow-none xl:grid-cols-3"
        >
          {#each active as w (w.id)}
            <li
              class="flex items-center gap-2 p-3 lg:flex-col lg:items-stretch lg:gap-4 lg:rounded-xl lg:border lg:border-line lg:bg-surface lg:p-5 lg:shadow-[var(--shadow)]"
            >
              <span
                class="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"
                aria-hidden="true"
              >
                <Icon svg={icons.wallet} size={19} />
              </span>
              <div class="min-w-0 flex-1">
                <p class="font-semibold wrap-break-word lg:truncate">{nameOf(w)}</p>
                <p class="text-xs text-muted">
                  {KINDS.find((k) => k.value === w.kind)?.label}{w.currency === BASE_CURRENCY
                    ? ''
                    : ` · ${w.currency}`}
                </p>
                <!-- HP: saldo di bawah nama; sebaris dengan tiga tombol membuat nama terpotong. -->
                <p class="num text-[0.9375rem] font-bold lg:mt-2 lg:text-2xl lg:font-extrabold">
                  {balanceOf(w)}
                </p>
              </div>
              <div class="-mr-2 flex shrink-0 lg:-mx-2 lg:-mb-2 lg:border-t lg:border-line lg:pt-2">
                <button
                  class="btn btn-ghost btn-icon"
                  aria-label={_('Ubah {0}', nameOf(w))}
                  title={_('Ubah')}
                  onclick={() => startEdit(w)}
                >
                  <Icon svg={icons.pencil} size={18} />
                </button>
                <button
                  class="btn btn-ghost btn-icon"
                  aria-label={_('Arsipkan {0}', nameOf(w))}
                  title={_('Arsipkan')}
                  onclick={() => archive(w, true)}
                >
                  <Icon svg={icons.archive} size={18} />
                </button>
                <button
                  class="btn btn-ghost btn-icon hover:text-expense"
                  aria-label={_('Hapus {0}', nameOf(w))}
                  title={_('Hapus')}
                  onclick={() => remove(w)}
                >
                  <Icon svg={icons.trash} size={18} />
                </button>
              </div>
            </li>
          {/each}
        </ul>
      </section>

      <!-- HP: halaman lain yang tidak ada di tab bawah. Di web semuanya ada di sidebar. -->
      <nav class="card divide-y divide-line lg:hidden" aria-label={_('Kelola uang')}>
        {#each [{ href: '/debts', label: _('Utang piutang'), icon: icons.people }, { href: '/split', label: _('Bagi tagihan'), icon: icons.people }] as l (l.href)}
          <a href={l.href} class="flex min-h-13 items-center gap-3 px-4">
            <Icon svg={l.icon} class="text-muted" />
            <span class="flex-1 font-medium">{l.label}</span>
            <Icon svg={icons.right} size={18} class="text-muted" />
          </a>
        {/each}
      </nav>

      {#if archived.length}
        <section class="flex flex-col gap-2" aria-labelledby="arch-title">
          <h2 id="arch-title" class="text-sm font-semibold text-muted">{_('Diarsipkan')}</h2>
          <ul class="card divide-y divide-line">
            {#each archived as w (w.id)}
              <li class="flex items-center justify-between gap-2 p-3">
                <div class="min-w-0">
                  <p class="truncate font-medium text-muted">{nameOf(w)}</p>
                  <p class="num text-xs text-muted">
                    {balanceOf(w)}
                  </p>
                </div>
                <div class="flex gap-2">
                  <button class="btn btn-secondary" onclick={() => archive(w, false)}>
                    {_('Pulihkan')}
                  </button>
                  <button class="btn btn-danger" onclick={() => remove(w)}>{_('Hapus')}</button>
                </div>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    </div>

    <aside class="flex flex-col gap-4 lg:sticky lg:top-10">
      <section class="hero hidden p-6 lg:block" aria-label={_('Total saldo')}>
        <p class="text-sm text-white/75">{_('Total saldo dompet aktif')}</p>
        <p class="num mt-1 text-[2.25rem] leading-tight font-extrabold">{formatMoney(total)}</p>
        {#each foreignTotals as [cur, sum] (cur)}
          <p class="num font-semibold text-white/85">{formatMoney(sum, cur)}</p>
        {/each}
        <p class="mt-3 border-t border-white/15 pt-3 text-sm text-white/75">
          {_(
            '{0} dompet aktif{1}',
            active.length,
            unpaidBills ? _(' · {0} tagihan belum dibayar', unpaidBills) : '',
          )}
        </p>
      </section>

      {#if active.length >= 2}
        <!-- Tujuan kosong bila tak ada dompet lain bermata uang sama. -->
        <form onsubmit={transfer} class="card flex flex-col gap-3 p-4 lg:p-5">
          <h2 class="section-title flex items-center gap-2">
            <Icon svg={icons.transfer} size={18} class="text-accent" />{_('Transfer antar dompet')}
          </h2>
          <div class="grid grid-cols-2 gap-2">
            <label class="field-label">
              {_('Dari')}
              <select
                class="field px-2"
                value={fromId}
                onchange={(e) => (from = e.currentTarget.value)}
              >
                {#each active as w (w.id)}<option value={w.id}>{nameOf(w)}</option>{/each}
              </select>
            </label>
            <label class="field-label">
              {_('Ke')}
              <select
                class="field px-2"
                value={toId}
                onchange={(e) => (to = e.currentTarget.value)}
              >
                {#each targets as w (w.id)}
                  <option value={w.id}>{nameOf(w)}</option>
                {/each}
              </select>
            </label>
          </div>
          <label class="field-label">
            {_('Nominal')}
            <input
              class="field num"
              inputmode="decimal"
              autocomplete="off"
              placeholder={fromCurrency === BASE_CURRENCY ? '50rb' : '10.00'}
              {@attach moneyInput(fromCurrency)}
              bind:value={transferText}
            />
          </label>
          <label class="field-label">
            {_('Catatan (opsional)')}
            <input class="field" maxlength="500" bind:value={transferNote} />
          </label>
          {#if transferOk}<p class="text-sm text-income" role="status">{transferOk}</p>{/if}
          <button class="btn btn-primary min-h-12">{_('Transfer')}</button>
        </form>
      {/if}
    </aside>
  </div>
</main>
