<script lang="ts">
  import { dayKey, moveToDay, parseAmount } from '@tl/core';
  import type { Category, Transaction, Wallet } from '@tl/shared';
  import { updateTransaction } from '#lib/repo';

  let {
    tx,
    wallets,
    categories,
    onclose,
  }: {
    tx: Transaction;
    wallets: Wallet[];
    categories: Category[];
    onclose: () => void;
  } = $props();

  // Nilai awal diambil sekali dari transaksi; editor dibuat ulang tiap dibuka.
  // svelte-ignore state_referenced_locally
  let amountText = $state(String(tx.amount));
  // svelte-ignore state_referenced_locally
  let walletId = $state(tx.walletId);
  // svelte-ignore state_referenced_locally
  let toWalletId = $state(tx.toWalletId ?? '');
  // svelte-ignore state_referenced_locally
  let categoryId = $state(tx.categoryId ?? '');
  // svelte-ignore state_referenced_locally
  let note = $state(tx.note);
  // svelte-ignore state_referenced_locally
  let day = $state(dayKey(tx.occurredAt));
  let error = $state('');

  // Kategori: yang aktif + kategori transaksi ini sendiri (walau sudah diarsipkan).
  const options = $derived(
    categories.filter((c) => c.kind === tx.kind && (!c.archived || c.id === tx.categoryId)),
  );

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const amount = parseAmount(amountText);
    if (amount === null) {
      error = 'Nominal tidak valid. Contoh: 15000, 15rb, 1,5jt';
      return;
    }
    let occurredAt = tx.occurredAt;
    try {
      occurredAt = moveToDay(tx.occurredAt, day);
      await updateTransaction(tx.id, {
        kind: tx.kind,
        amount,
        walletId,
        toWalletId: tx.kind === 'transfer' ? toWalletId : null,
        categoryId: tx.kind === 'transfer' ? null : categoryId || null,
        note,
        occurredAt,
      });
      onclose();
    } catch (err) {
      error = err instanceof Error ? err.message : 'Terjadi kesalahan';
    }
  }
</script>

<form
  onsubmit={save}
  class="flex flex-col gap-3 rounded-xl bg-white p-3 shadow-sm ring-2 ring-emerald-500"
>
  <label class="flex flex-col gap-1 text-sm">
    Nominal
    <input
      class="min-h-11 rounded-lg border border-slate-300 px-3 text-lg"
      inputmode="decimal"
      autocomplete="off"
      bind:value={amountText}
    />
  </label>
  <div class="grid grid-cols-2 gap-2">
    {#if tx.kind === 'transfer'}
      <label class="flex flex-col gap-1 text-sm">
        Dari
        <select class="min-h-11 rounded-lg border border-slate-300 px-2" bind:value={walletId}>
          {#each wallets as w (w.id)}<option value={w.id}>{w.name}</option>{/each}
        </select>
      </label>
      <label class="flex flex-col gap-1 text-sm">
        Ke
        <select class="min-h-11 rounded-lg border border-slate-300 px-2" bind:value={toWalletId}>
          {#each wallets.filter((w) => w.id !== walletId) as w (w.id)}
            <option value={w.id}>{w.name}</option>
          {/each}
        </select>
      </label>
    {:else}
      <label class="flex flex-col gap-1 text-sm">
        Kategori
        <select class="min-h-11 rounded-lg border border-slate-300 px-2" bind:value={categoryId}>
          <option value="">Tanpa kategori</option>
          {#each options as c (c.id)}<option value={c.id}>{c.icon} {c.name}</option>{/each}
        </select>
      </label>
      <label class="flex flex-col gap-1 text-sm">
        Dompet
        <select class="min-h-11 rounded-lg border border-slate-300 px-2" bind:value={walletId}>
          {#each wallets as w (w.id)}<option value={w.id}>{w.name}</option>{/each}
        </select>
      </label>
    {/if}
  </div>
  <div class="grid grid-cols-2 gap-2">
    <label class="flex flex-col gap-1 text-sm">
      Tanggal
      <input
        type="date"
        required
        class="min-h-11 rounded-lg border border-slate-300 px-2"
        bind:value={day}
      />
    </label>
    <label class="flex flex-col gap-1 text-sm">
      Catatan
      <input
        class="min-h-11 rounded-lg border border-slate-300 px-3"
        maxlength="500"
        bind:value={note}
      />
    </label>
  </div>
  {#if error}<p class="text-sm text-rose-600" role="alert">{error}</p>{/if}
  <div class="grid grid-cols-2 gap-2">
    <button type="button" class="min-h-11 rounded-lg border border-slate-300" onclick={onclose}>
      Batal
    </button>
    <button class="min-h-11 rounded-lg bg-emerald-600 font-semibold text-white">Simpan</button>
  </div>
</form>
