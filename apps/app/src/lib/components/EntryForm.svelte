<script lang="ts">
  import { nameOf, t as _ } from '@tl/core';
  import { BASE_CURRENCY, parseMoneyInput } from '@tl/core';
  import { moneyInput } from '#lib/moneyinput';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import { addTransaction } from '#lib/repo';

  /** Formulir rinci: jenis, nominal, kategori, dompet, catatan. */
  let { onsaved }: { onsaved?: () => void } = $props();

  const wallets = live(
    () => db.wallets.filter((w) => w.deletedAt === null && !w.archived).sortBy('sortOrder'),
    [],
  );
  const categories = live(
    () => db.categories.filter((c) => c.deletedAt === null && !c.archived).toArray(),
    [],
  );

  let kind = $state<'expense' | 'income'>('expense');
  let amountText = $state('');
  let categoryId = $state('');
  let walletId = $state('');
  let note = $state('');
  let error = $state('');

  const kindCategories = $derived(categories.current.filter((c) => c.kind === kind));
  const activeWalletId = $derived(walletId || wallets.current[0]?.id || '');
  /** Nominal diurai menurut mata uang dompet terpilih (USD: "12.50" = 1250 sen). */
  const walletCurrency = $derived(
    wallets.current.find((w) => w.id === activeWalletId)?.currency ?? BASE_CURRENCY,
  );
  const activeCategoryId = $derived(
    kindCategories.some((c) => c.id === categoryId) ? categoryId : (kindCategories[0]?.id ?? ''),
  );

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    const amount = parseMoneyInput(amountText, walletCurrency);
    if (amount === null) {
      error = _('Nominal tidak valid. Contoh: 15000, 15rb, 1,5jt');
      return;
    }
    if (!activeWalletId) {
      error = _('Belum ada dompet.');
      return;
    }
    error = '';
    try {
      await addTransaction({
        kind,
        amount,
        walletId: activeWalletId,
        categoryId: activeCategoryId || null,
        note,
      });
      amountText = '';
      note = '';
      onsaved?.();
    } catch (err) {
      error = err instanceof Error ? err.message : _('Terjadi kesalahan');
    }
  }
</script>

<form onsubmit={submit} class="flex flex-col gap-3">
  <div class="seg" role="group" aria-label={_('Jenis transaksi')}>
    <button
      type="button"
      data-tone="expense"
      aria-pressed={kind === 'expense'}
      onclick={() => (kind = 'expense')}
    >
      {_('Pengeluaran')}
    </button>
    <button
      type="button"
      data-tone="income"
      aria-pressed={kind === 'income'}
      onclick={() => (kind = 'income')}
    >
      {_('Pemasukan')}
    </button>
  </div>

  <label class="field-label">
    {_('Nominal')}
    <input
      class="field num min-h-13 text-xl font-bold"
      inputmode="decimal"
      autocomplete="off"
      placeholder={walletCurrency === BASE_CURRENCY
        ? _('15rb / 15000 / 1,5jt')
        : `${walletCurrency} 12.50`}
      {@attach moneyInput(walletCurrency)}
      bind:value={amountText}
    />
  </label>

  <div class="grid grid-cols-2 gap-2">
    <label class="field-label">
      {_('Kategori')}
      <select
        class="field px-2"
        value={activeCategoryId}
        onchange={(e) => (categoryId = e.currentTarget.value)}
      >
        {#each kindCategories as c (c.id)}
          <option value={c.id}>{c.icon} {nameOf(c)}</option>
        {/each}
      </select>
    </label>
    <label class="field-label">
      {_('Dompet')}
      <select
        class="field px-2"
        value={activeWalletId}
        onchange={(e) => (walletId = e.currentTarget.value)}
      >
        {#each wallets.current as w (w.id)}
          <option value={w.id}>{nameOf(w)}</option>
        {/each}
      </select>
    </label>
  </div>

  <label class="field-label">
    {_('Catatan (opsional)')}
    <input class="field" maxlength="500" bind:value={note} />
  </label>

  {#if error}<p class="text-sm text-expense" role="alert">{error}</p>{/if}

  <button class="btn btn-primary min-h-12 text-base" type="submit">{_('Simpan')}</button>
</form>
