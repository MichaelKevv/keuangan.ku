<script lang="ts">
  import { billsForMonth, formatRupiah, monthOf, parseAmount, walletBalance } from '@tl/core';
  import type { Wallet } from '@tl/shared';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import { addTransaction } from '#lib/repo';
  import { addWallet, deleteWallet, updateWallet } from '#lib/manage';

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
  const total = $derived(active.reduce((s, w) => s + walletBalance(w, txs.current), 0));

  let error = $state('');
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : 'Terjadi kesalahan');

  // Form tambah / ubah
  let editingId = $state<string | null>(null);
  let name = $state('');
  let kind = $state<Wallet['kind']>('cash');
  let openingText = $state('');
  let formOpen = $state(false);

  function startAdd() {
    editingId = null;
    name = '';
    kind = 'cash';
    openingText = '';
    formOpen = true;
    error = '';
  }
  function startEdit(w: Wallet) {
    editingId = w.id;
    name = w.name;
    kind = w.kind;
    openingText = w.openingBalance ? String(w.openingBalance) : '';
    formOpen = true;
    error = '';
  }
  async function save(e: SubmitEvent) {
    e.preventDefault();
    const opening = openingText.trim() === '' ? 0 : parseAmount(openingText);
    if (opening === null) {
      error = 'Saldo awal tidak valid. Contoh: 150000, 150rb, 1,5jt';
      return;
    }
    try {
      if (editingId) await updateWallet(editingId, { name, kind, openingBalance: opening });
      else await addWallet({ name, kind, openingBalance: opening });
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
  const toId = $derived(to && to !== fromId ? to : (active.find((w) => w.id !== fromId)?.id ?? ''));

  async function transfer(e: SubmitEvent) {
    e.preventDefault();
    transferOk = '';
    const amount = parseAmount(transferText);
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

<main class="mx-auto flex min-h-dvh max-w-md flex-col gap-4 bg-slate-50 p-4 text-slate-900">
  <header class="flex items-center justify-between">
    <h1 class="text-xl font-bold">Dompet</h1>
    <button
      class="min-h-11 rounded-lg bg-emerald-600 px-4 font-medium text-white"
      onclick={startAdd}
    >
      + Tambah
    </button>
  </header>

  <section class="rounded-2xl bg-emerald-600 p-4 text-white" aria-label="Total saldo">
    <p class="text-sm opacity-80">Total saldo (dompet aktif)</p>
    <p class="text-2xl font-bold">{formatRupiah(total)}</p>
  </section>

  {#if error}
    <p class="rounded-lg bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>
  {/if}

  {#if formOpen}
    <form onsubmit={save} class="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
      <h2 class="font-semibold">{editingId ? 'Ubah dompet' : 'Dompet baru'}</h2>
      <label class="flex flex-col gap-1 text-sm">
        Nama
        <input
          class="min-h-11 rounded-lg border border-slate-300 px-3"
          maxlength="60"
          required
          bind:value={name}
        />
      </label>
      <label class="flex flex-col gap-1 text-sm">
        Jenis
        <select class="min-h-11 rounded-lg border border-slate-300 px-2" bind:value={kind}>
          {#each KINDS as k (k.value)}
            <option value={k.value}>{k.label}</option>
          {/each}
        </select>
      </label>
      <label class="flex flex-col gap-1 text-sm">
        Saldo awal
        <input
          class="min-h-11 rounded-lg border border-slate-300 px-3"
          inputmode="decimal"
          autocomplete="off"
          placeholder="0"
          bind:value={openingText}
        />
      </label>
      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          class="min-h-11 rounded-lg border border-slate-300"
          onclick={() => (formOpen = false)}
        >
          Batal
        </button>
        <button class="min-h-11 rounded-lg bg-emerald-600 font-semibold text-white">Simpan</button>
      </div>
    </form>
  {/if}

  <section class="flex flex-col gap-2" aria-label="Daftar dompet">
    {#each active as w (w.id)}
      <article class="rounded-xl bg-white p-3 shadow-sm">
        <div class="flex items-center justify-between">
          <div>
            <p class="font-medium">{w.name}</p>
            <p class="text-xs text-slate-500">{KINDS.find((k) => k.value === w.kind)?.label}</p>
          </div>
          <p class="font-semibold">{formatRupiah(walletBalance(w, txs.current))}</p>
        </div>
        <div class="mt-2 flex gap-2 text-sm">
          <button
            class="min-h-11 flex-1 rounded-lg border border-slate-200"
            onclick={() => startEdit(w)}
          >
            Ubah
          </button>
          <button
            class="min-h-11 flex-1 rounded-lg border border-slate-200"
            onclick={() => archive(w, true)}
          >
            Arsipkan
          </button>
          <button
            class="min-h-11 flex-1 rounded-lg border border-rose-200 text-rose-700"
            onclick={() => remove(w)}
          >
            Hapus
          </button>
        </div>
      </article>
    {/each}
  </section>

  {#if active.length >= 2}
    <form onsubmit={transfer} class="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
      <h2 class="font-semibold">Transfer antar dompet</h2>
      <div class="grid grid-cols-2 gap-2">
        <label class="flex flex-col gap-1 text-sm">
          Dari
          <select
            class="min-h-11 rounded-lg border border-slate-300 px-2"
            value={fromId}
            onchange={(e) => (from = e.currentTarget.value)}
          >
            {#each active as w (w.id)}<option value={w.id}>{w.name}</option>{/each}
          </select>
        </label>
        <label class="flex flex-col gap-1 text-sm">
          Ke
          <select
            class="min-h-11 rounded-lg border border-slate-300 px-2"
            value={toId}
            onchange={(e) => (to = e.currentTarget.value)}
          >
            {#each active.filter((w) => w.id !== fromId) as w (w.id)}
              <option value={w.id}>{w.name}</option>
            {/each}
          </select>
        </label>
      </div>
      <label class="flex flex-col gap-1 text-sm">
        Nominal
        <input
          class="min-h-11 rounded-lg border border-slate-300 px-3"
          inputmode="decimal"
          autocomplete="off"
          placeholder="50rb"
          bind:value={transferText}
        />
      </label>
      <label class="flex flex-col gap-1 text-sm">
        Catatan (opsional)
        <input
          class="min-h-11 rounded-lg border border-slate-300 px-3"
          maxlength="500"
          bind:value={transferNote}
        />
      </label>
      {#if transferOk}<p class="text-sm text-emerald-700" role="status">{transferOk}</p>{/if}
      <button class="min-h-12 rounded-xl bg-emerald-600 font-semibold text-white">Transfer</button>
    </form>
  {/if}

  <a
    href="/budget"
    class="flex min-h-12 items-center justify-between rounded-xl bg-white p-3 shadow-sm"
  >
    <span class="font-medium">🎯 Anggaran</span>
    <span class="text-sm text-slate-500">Atur ›</span>
  </a>

  <a
    href="/goals"
    class="flex min-h-12 items-center justify-between rounded-xl bg-white p-3 shadow-sm"
  >
    <span class="font-medium">🐷 Tujuan tabungan</span>
    <span class="text-sm text-slate-500">Kelola ›</span>
  </a>

  <a
    href="/debts"
    class="flex min-h-12 items-center justify-between rounded-xl bg-white p-3 shadow-sm"
  >
    <span class="font-medium">🤝 Utang piutang</span>
    <span class="text-sm text-slate-500">Kelola ›</span>
  </a>

  <a
    href="/recurring"
    class="flex min-h-12 items-center justify-between rounded-xl bg-white p-3 shadow-sm"
  >
    <span class="font-medium">Tagihan & berulang</span>
    <span class="text-sm {unpaidBills ? 'font-semibold text-rose-600' : 'text-slate-500'}">
      {unpaidBills ? `${unpaidBills} belum dibayar` : 'Kelola'} ›
    </span>
  </a>

  {#if archived.length}
    <section class="flex flex-col gap-2" aria-label="Dompet diarsipkan">
      <h2 class="text-sm font-semibold text-slate-500">Diarsipkan</h2>
      {#each archived as w (w.id)}
        <article class="flex items-center justify-between rounded-xl bg-white p-3 opacity-80">
          <div>
            <p class="font-medium">{w.name}</p>
            <p class="text-xs text-slate-500">{formatRupiah(walletBalance(w, txs.current))}</p>
          </div>
          <div class="flex gap-2 text-sm">
            <button
              class="min-h-11 rounded-lg border border-slate-200 px-3"
              onclick={() => archive(w, false)}
            >
              Pulihkan
            </button>
            <button
              class="min-h-11 rounded-lg border border-rose-200 px-3 text-rose-700"
              onclick={() => remove(w)}
            >
              Hapus
            </button>
          </div>
        </article>
      {/each}
    </section>
  {/if}
</main>
