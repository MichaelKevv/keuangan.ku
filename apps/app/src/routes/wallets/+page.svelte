<script lang="ts">
  import {
    BASE_CURRENCY,
    CURRENCIES,
    billsForMonth,
    formatMoney,
    monthOf,
    parseMoneyInput,
    plainAmount,
    walletBalance,
  } from '@tl/core';
  import type { Wallet } from '@tl/shared';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import { addTransaction } from '#lib/repo';
  import { addWallet, deleteWallet, updateWallet } from '#lib/manage';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';

  const wallets = live(
    () => db.wallets.filter((w) => w.deletedAt === null).sortBy('sortOrder'),
    [],
  );
  const txs = live(() => db.transactions.filter((t) => t.deletedAt === null).toArray(), []);

  const recurrings = live(() => db.recurrings.filter((r) => r.deletedAt === null).toArray(), []);
  const unpaidBills = $derived(
    billsForMonth(recurrings.current, txs.current, monthOf(Date.now()), Date.now()).filter(
      (b) => !b.paid,
    ).length,
  );

  const KINDS: { value: Wallet['kind']; label: string }[] = [
    { value: 'cash', label: 'Tunai' },
    { value: 'bank', label: 'Bank' },
    { value: 'ewallet', label: 'E-wallet' },
    { value: 'other', label: 'Lainnya' },
  ];

  const active = $derived(wallets.current.filter((w) => !w.archived));
  const archived = $derived(wallets.current.filter((w) => w.archived));
  /** Total hanya Rupiah; dompet mata uang lain dijumlahkan per mata uangnya sendiri (tanpa kurs). */
  const total = $derived(
    active
      .filter((w) => w.currency === BASE_CURRENCY)
      .reduce((s, w) => s + walletBalance(w, txs.current), 0),
  );
  const foreignTotals = $derived.by(() => {
    const m = new Map<string, number>();
    for (const w of active) {
      if (w.currency === BASE_CURRENCY) continue;
      m.set(w.currency, (m.get(w.currency) ?? 0) + walletBalance(w, txs.current));
    }
    return [...m.entries()];
  });
  const balanceOf = (w: Wallet) => formatMoney(walletBalance(w, txs.current), w.currency);

  let error = $state('');
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : 'Terjadi kesalahan');

  // Form tambah / ubah
  let editingId = $state<string | null>(null);
  let name = $state('');
  let kind = $state<Wallet['kind']>('cash');
  let openingText = $state('');
  let currency = $state(BASE_CURRENCY);
  let formOpen = $state(false);
  const formCurrency = $derived(
    editingId ? (wallets.current.find((w) => w.id === editingId)?.currency ?? currency) : currency,
  );

  function startAdd() {
    editingId = null;
    name = '';
    kind = 'cash';
    openingText = '';
    currency = BASE_CURRENCY;
    formOpen = true;
    error = '';
  }
  function startEdit(w: Wallet) {
    editingId = w.id;
    name = w.name;
    kind = w.kind;
    openingText = w.openingBalance ? plainAmount(w.openingBalance, w.currency) : '';
    formOpen = true;
    error = '';
  }
  async function save(e: SubmitEvent) {
    e.preventDefault();
    const opening = openingText.trim() === '' ? 0 : parseMoneyInput(openingText, formCurrency);
    if (opening === null) {
      error = 'Saldo awal tidak valid. Contoh: 150000, 150rb, 1,5jt';
      return;
    }
    try {
      if (editingId) await updateWallet(editingId, { name, kind, openingBalance: opening });
      else await addWallet({ name, kind, openingBalance: opening, currency });
      formOpen = false;
      error = '';
    } catch (err) {
      fail(err);
    }
  }
  async function archive(w: Wallet, value: boolean) {
    try {
      await updateWallet(w.id, { archived: value });
      error = '';
    } catch (err) {
      fail(err);
    }
  }
  async function remove(w: Wallet) {
    if (!confirm(`Hapus dompet "${w.name}"?`)) return;
    try {
      await deleteWallet(w.id);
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
      error = 'Nominal transfer tidak valid.';
      return;
    }
    try {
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
      transferOk = 'Transfer dicatat.';
    } catch (err) {
      fail(err);
    }
  }
</script>

<svelte:head>
  <title>Dompet</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <h1>Dompet</h1>
    <button class="btn btn-primary" onclick={startAdd}>
      <Icon svg={icons.plus} size={18} />Tambah dompet
    </button>
  </header>

  {#if error}
    <p class="notice notice-error" role="alert">{error}</p>
  {/if}

  <div class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-8">
    <div class="flex flex-col gap-4">
      <section class="hero p-5 lg:hidden" aria-label="Total saldo">
        <p class="text-sm text-white/75">Total saldo dompet aktif</p>
        <p class="num text-3xl font-extrabold">{formatMoney(total)}</p>
        {#each foreignTotals as [cur, sum] (cur)}
          <p class="num text-sm font-semibold text-white/85">{formatMoney(sum, cur)}</p>
        {/each}
      </section>

      {#if formOpen}
        <form onsubmit={save} class="card flex flex-col gap-3 p-4 lg:p-5">
          <h2 class="section-title">{editingId ? 'Ubah dompet' : 'Dompet baru'}</h2>
          <div class="grid grid-cols-1 gap-3 lg:grid-cols-4">
            <label class="field-label">
              Nama
              <input class="field" maxlength="60" required bind:value={name} />
            </label>
            <label class="field-label">
              Jenis
              <select class="field px-2" bind:value={kind}>
                {#each KINDS as k (k.value)}
                  <option value={k.value}>{k.label}</option>
                {/each}
              </select>
            </label>
            <label class="field-label">
              Mata uang
              <select class="field px-2" bind:value={currency} disabled={editingId !== null}>
                {#each Object.entries(CURRENCIES) as [code, c] (code)}
                  <option value={code}>{c.label}</option>
                {/each}
              </select>
            </label>
            <label class="field-label">
              Saldo awal
              <input
                class="field num"
                inputmode="decimal"
                autocomplete="off"
                placeholder={formCurrency === BASE_CURRENCY ? '0' : '0.00'}
                bind:value={openingText}
              />
            </label>
          </div>
          <div class="flex gap-2 lg:justify-end">
            <button
              type="button"
              class="btn btn-secondary flex-1 lg:flex-none"
              onclick={() => (formOpen = false)}
            >
              Batal
            </button>
            <button class="btn btn-primary flex-1 lg:flex-none lg:px-8">Simpan</button>
          </div>
        </form>
      {/if}

      <section aria-label="Daftar dompet">
        <ul
          class="card divide-y divide-line lg:grid lg:grid-cols-2 lg:gap-4 lg:divide-y-0 lg:border-0 lg:bg-transparent lg:shadow-none xl:grid-cols-3"
        >
          {#each active as w (w.id)}
            <li
              class="flex items-center gap-3 p-3 lg:flex-col lg:items-stretch lg:gap-4 lg:rounded-xl lg:border lg:border-line lg:bg-surface lg:p-5 lg:shadow-[var(--shadow)]"
            >
              <span
                class="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"
                aria-hidden="true"
              >
                <Icon svg={icons.wallet} size={19} />
              </span>
              <div class="min-w-0 flex-1">
                <p class="truncate font-semibold">{w.name}</p>
                <p class="text-xs text-muted">
                  {KINDS.find((k) => k.value === w.kind)?.label}{w.currency === BASE_CURRENCY
                    ? ''
                    : ` · ${w.currency}`}
                </p>
                <p class="num mt-2 hidden text-2xl font-extrabold lg:block">
                  {balanceOf(w)}
                </p>
              </div>
              <p class="num font-bold lg:hidden">{balanceOf(w)}</p>
              <div class="flex shrink-0 lg:-mx-2 lg:-mb-2 lg:border-t lg:border-line lg:pt-2">
                <button
                  class="btn btn-ghost btn-icon"
                  aria-label="Ubah {w.name}"
                  title="Ubah"
                  onclick={() => startEdit(w)}
                >
                  <Icon svg={icons.pencil} size={18} />
                </button>
                <button
                  class="btn btn-ghost btn-icon"
                  aria-label="Arsipkan {w.name}"
                  title="Arsipkan"
                  onclick={() => archive(w, true)}
                >
                  <Icon svg={icons.archive} size={18} />
                </button>
                <button
                  class="btn btn-ghost btn-icon hover:text-expense"
                  aria-label="Hapus {w.name}"
                  title="Hapus"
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
      <nav class="card divide-y divide-line lg:hidden" aria-label="Kelola uang">
        {#each [{ href: '/budget', label: 'Anggaran', icon: icons.target }, { href: '/recurring', label: 'Tagihan & berulang', icon: icons.repeat }, { href: '/goals', label: 'Tujuan tabungan', icon: icons.piggy }, { href: '/debts', label: 'Utang piutang', icon: icons.people }, { href: '/split', label: 'Bagi tagihan', icon: icons.people }] as l (l.href)}
          <a href={l.href} class="flex min-h-13 items-center gap-3 px-4">
            <Icon svg={l.icon} class="text-muted" />
            <span class="flex-1 font-medium">{l.label}</span>
            {#if l.href === '/recurring' && unpaidBills}
              <span class="text-sm font-semibold text-expense">{unpaidBills} belum dibayar</span>
            {/if}
            <Icon svg={icons.right} size={18} class="text-muted" />
          </a>
        {/each}
      </nav>

      {#if archived.length}
        <section class="flex flex-col gap-2" aria-labelledby="arch-title">
          <h2 id="arch-title" class="text-sm font-semibold text-muted">Diarsipkan</h2>
          <ul class="card divide-y divide-line">
            {#each archived as w (w.id)}
              <li class="flex items-center justify-between gap-2 p-3">
                <div class="min-w-0">
                  <p class="truncate font-medium text-muted">{w.name}</p>
                  <p class="num text-xs text-muted">
                    {balanceOf(w)}
                  </p>
                </div>
                <div class="flex gap-2">
                  <button class="btn btn-secondary" onclick={() => archive(w, false)}>
                    Pulihkan
                  </button>
                  <button class="btn btn-danger" onclick={() => remove(w)}>Hapus</button>
                </div>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    </div>

    <aside class="flex flex-col gap-4 lg:sticky lg:top-10">
      <section class="hero hidden p-6 lg:block" aria-label="Total saldo">
        <p class="text-sm text-white/75">Total saldo dompet aktif</p>
        <p class="num mt-1 text-[2.25rem] leading-tight font-extrabold">{formatMoney(total)}</p>
        {#each foreignTotals as [cur, sum] (cur)}
          <p class="num font-semibold text-white/85">{formatMoney(sum, cur)}</p>
        {/each}
        <p class="mt-3 border-t border-white/15 pt-3 text-sm text-white/75">
          {active.length} dompet aktif{unpaidBills ? ` · ${unpaidBills} tagihan belum dibayar` : ''}
        </p>
      </section>

      {#if active.length >= 2}
        <!-- Tujuan kosong bila tak ada dompet lain bermata uang sama. -->
        <form onsubmit={transfer} class="card flex flex-col gap-3 p-4 lg:p-5">
          <h2 class="section-title flex items-center gap-2">
            <Icon svg={icons.transfer} size={18} class="text-accent" />Transfer antar dompet
          </h2>
          <div class="grid grid-cols-2 gap-2">
            <label class="field-label">
              Dari
              <select
                class="field px-2"
                value={fromId}
                onchange={(e) => (from = e.currentTarget.value)}
              >
                {#each active as w (w.id)}<option value={w.id}>{w.name}</option>{/each}
              </select>
            </label>
            <label class="field-label">
              Ke
              <select
                class="field px-2"
                value={toId}
                onchange={(e) => (to = e.currentTarget.value)}
              >
                {#each targets as w (w.id)}
                  <option value={w.id}>{w.name}</option>
                {/each}
              </select>
            </label>
          </div>
          <label class="field-label">
            Nominal
            <input
              class="field num"
              inputmode="decimal"
              autocomplete="off"
              placeholder={fromCurrency === BASE_CURRENCY ? '50rb' : '10.00'}
              bind:value={transferText}
            />
          </label>
          <label class="field-label">
            Catatan (opsional)
            <input class="field" maxlength="500" bind:value={transferNote} />
          </label>
          {#if transferOk}<p class="text-sm text-income" role="status">{transferOk}</p>{/if}
          <button class="btn btn-primary min-h-12">Transfer</button>
        </form>
      {/if}
    </aside>
  </div>
</main>
