<script lang="ts">
  import { nameOf, t as _ } from '@tl/core';
  import { dayKey, moveToDay, parseMoneyInput, editableAmount } from '@tl/core';
  import type { Category, Transaction, Wallet } from '@tl/shared';
  import { moneyInput } from '#lib/moneyinput';
  import { softDelete, updateTransaction } from '#lib/repo';
  import Icon from './Icon.svelte';
  import * as icons from '#lib/icons';
  import { onMount } from 'svelte';
  import { deletePhoto, getPhoto, savePhoto } from '#lib/photos';
  import CategoryOptions from './CategoryOptions.svelte';
  import PhotoField from './PhotoField.svelte';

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
  let amountText = $state(editableAmount(tx.amount, tx.currency));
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
  let photo = $state<Blob | null>(null);
  let savedPhoto: Blob | null = null;
  onMount(async () => {
    photo = savedPhoto = await getPhoto(tx.id);
  });

  /** Pindah dompet hanya ke dompet bermata uang sama (nominal tersimpan dalam satuan mata uangnya). */
  const sameCurrency = $derived(
    wallets.filter((w) => w.currency === tx.currency || w.id === tx.walletId),
  );

  // Kategori: yang aktif + kategori transaksi ini sendiri (walau sudah diarsipkan).
  const options = $derived(
    categories.filter((c) => c.kind === tx.kind && (!c.archived || c.id === tx.categoryId)),
  );

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const amount = parseMoneyInput(amountText, tx.currency);
    if (amount === null) {
      error = _('Nominal tidak valid. Contoh: 15000, 15rb, 1,5jt');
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
      if (photo && photo !== savedPhoto) await savePhoto(tx.id, photo);
      else if (!photo && savedPhoto) await deletePhoto(tx.id);
      onclose();
    } catch (err) {
      error = err instanceof Error ? err.message : _('Terjadi kesalahan');
    }
  }

  async function remove() {
    if (!confirm(_('Hapus transaksi ini?'))) return;
    await softDelete('transaction', tx.id);
    onclose();
  }
</script>

<form
  onsubmit={save}
  class="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3 ring-2 ring-accent-bright lg:p-4"
>
  <label class="field-label">
    {_('Nominal')}
    <input
      class="field num text-lg font-bold"
      inputmode="decimal"
      autocomplete="off"
      {@attach moneyInput(tx.currency)}
      bind:value={amountText}
    />
  </label>
  <div class="grid grid-cols-2 gap-2">
    {#if tx.kind === 'transfer'}
      <label class="field-label">
        {_('Dari')}
        <select class="field px-2" bind:value={walletId}>
          {#each sameCurrency as w (w.id)}<option value={w.id}>{nameOf(w)}</option>{/each}
        </select>
      </label>
      <label class="field-label">
        {_('Ke')}
        <select class="field px-2" bind:value={toWalletId}>
          {#each sameCurrency.filter((w) => w.id !== walletId) as w (w.id)}
            <option value={w.id}>{nameOf(w)}</option>
          {/each}
        </select>
      </label>
    {:else}
      <label class="field-label">
        {_('Kategori')}
        <select class="field px-2" bind:value={categoryId}>
          <option value="">{_('Tanpa kategori')}</option>
          <CategoryOptions categories={options} />
        </select>
      </label>
      <label class="field-label">
        {_('Dompet')}
        <select class="field px-2" bind:value={walletId}>
          {#each sameCurrency as w (w.id)}<option value={w.id}>{nameOf(w)}</option>{/each}
        </select>
      </label>
    {/if}
  </div>
  <div class="grid grid-cols-2 gap-2">
    <label class="field-label">
      {_('Tanggal')}
      <input type="date" required class="field px-2" bind:value={day} />
    </label>
    <label class="field-label">
      {_('Catatan')}
      <input class="field" maxlength="500" bind:value={note} />
    </label>
  </div>
  <PhotoField bind:photo />
  {#if error}<p class="text-sm text-expense" role="alert">{error}</p>{/if}
  <div class="flex gap-2">
    <button
      type="button"
      class="btn btn-danger btn-icon"
      aria-label={_('Hapus transaksi')}
      title={_('Hapus')}
      onclick={remove}
    >
      <Icon svg={icons.trash} size={18} />
    </button>
    <button type="button" class="btn btn-secondary flex-1" onclick={onclose}>{_('Batal')}</button>
    <button class="btn btn-primary flex-1">{_('Simpan')}</button>
  </div>
</form>
