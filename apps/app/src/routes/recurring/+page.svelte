<script lang="ts">
  import { nameOf, t as _, dateLocale } from '@tl/core';
  import {
    BASE_CURRENCY,
    billsForMonth,
    formatMoney,
    monthOf,
    parseMoneyInput,
    editableAmount,
  } from '@tl/core';
  import type { Recurring } from '@tl/shared';
  import { onMount, type Component } from 'svelte';
  import { isNative } from '#lib/native';
  import { moneyInput } from '#lib/moneyinput';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import CategoryOptions from '#lib/components/CategoryOptions.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';
  import MonthPicker from '#lib/components/MonthPicker.svelte';

  // Penulis jadwal menyeret skema Zod (±24 KB): dimuat saat dipakai, bukan di JS awal halaman.
  const lib = () => import('#lib/recurring');

  const items = live(() => db.recurrings.filter((r) => r.deletedAt === null).toArray(), []);
  const txs = live(() => db.transactions.filter((t) => t.deletedAt === null).toArray(), []);
  const wallets = live(
    () => db.wallets.filter((w) => w.deletedAt === null && !w.archived).sortBy('sortOrder'),
    [],
  );
  const categories = live(
    () => db.categories.filter((c) => c.deletedAt === null && !c.archived).toArray(),
    [],
  );

  const now = Date.now();
  let month = $state(monthOf(now));
  const bills = $derived(billsForMonth(items.current, txs.current, month, now));
  const walletName = $derived(new Map(wallets.current.map((w) => [w.id, nameOf(w)])));
  const currencyOf = $derived(new Map(wallets.current.map((w) => [w.id, w.currency])));
  /** Nominal jadwal dalam mata uang dompetnya. */
  const money = (r: Recurring) =>
    formatMoney(r.amount, currencyOf.get(r.walletId) ?? BASE_CURRENCY);
  const sorted = $derived(
    [...items.current].sort((a, b) => a.dayOfMonth - b.dayOfMonth || a.name.localeCompare(b.name)),
  );

  let error = $state('');
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : _('Terjadi kesalahan'));

  async function toggle(item: Recurring, key: string, paid: boolean) {
    try {
      await (await lib()).setBillPaid(item, key, paid);
      error = '';
    } catch (e) {
      fail(e);
    }
  }

  // Form
  let formOpen = $state(false);
  let editingId = $state<string | null>(null);
  let name = $state('');
  let kind = $state<'expense' | 'income' | 'transfer'>('expense');
  let toWalletId = $state('');
  /** Gabungan frekuensi untuk satu select: "m1|m3|m6|m12" (bulanan) atau "w1|w2" (mingguan). */
  type Repeat = 'm1' | 'm3' | 'm6' | 'm12' | 'w1' | 'w2';
  let repeat = $state<Repeat>('m1');
  const weekly = $derived(repeat.startsWith('w'));
  const today = new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);
  let startDate = $state(today);
  let amountText = $state('');
  let walletId = $state('');
  let categoryId = $state('');
  let day = $state(1);
  let mode = $state<'bill' | 'auto'>('bill');
  let note = $state('');
  let startMonth = $state(monthOf(now));

  /** Pengingat hanya ada di APK. */
  let Reminders = $state<Component | null>(null);
  onMount(() => {
    if (isNative()) {
      void import('#lib/components/RemindersToggle.svelte').then((m) => (Reminders = m.default));
    }
  });

  const kindCategories = $derived(categories.current.filter((c) => c.kind === kind));
  const activeToId = $derived(
    wallets.current.find((w) => w.id === toWalletId && w.id !== activeWalletId)?.id ??
      wallets.current.find((w) => w.id !== activeWalletId)?.id ??
      '',
  );
  const activeWalletId = $derived(walletId || wallets.current[0]?.id || '');
  const activeCategoryId = $derived(
    kindCategories.some((c) => c.id === categoryId) ? categoryId : '',
  );

  function startAdd() {
    editingId = null;
    name = '';
    kind = 'expense';
    toWalletId = '';
    repeat = 'm1';
    startDate = today;
    amountText = '';
    walletId = '';
    categoryId = '';
    day = Number(today.slice(8, 10));
    mode = 'bill';
    note = '';
    startMonth = monthOf(now);
    formOpen = true;
    error = '';
  }
  function startEdit(r: Recurring) {
    editingId = r.id;
    name = r.name;
    kind = r.kind;
    toWalletId = r.toWalletId ?? '';
    repeat = r.freq === 'weekly' ? `w${r.everyWeeks}` : `m${r.everyMonths}`;
    startDate = r.startDate ?? today;
    amountText = editableAmount(r.amount, currencyOf.get(r.walletId) ?? BASE_CURRENCY);
    walletId = r.walletId;
    categoryId = r.categoryId ?? '';
    day = r.dayOfMonth;
    mode = r.autoPost ? 'auto' : 'bill';
    note = r.note;
    startMonth = r.startMonth;
    formOpen = true;
    error = '';
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const amount = parseMoneyInput(
      amountText,
      wallets.current.find((w) => w.id === activeWalletId)?.currency ?? BASE_CURRENCY,
    );
    if (amount === null) {
      error = _('Nominal tidak valid. Contoh: 800000, 800rb, 1,5jt');
      return;
    }
    const n = Number(repeat.slice(1));
    const data = {
      name,
      kind,
      amount,
      walletId: activeWalletId,
      toWalletId: kind === 'transfer' ? activeToId : null,
      categoryId: kind === 'transfer' ? null : activeCategoryId || null,
      note,
      autoPost: mode === 'auto',
      ...(weekly
        ? {
            freq: 'weekly' as const,
            everyWeeks: n as 1 | 2,
            everyMonths: 1 as const,
            startDate,
            startMonth: startDate.slice(0, 7),
            dayOfMonth: Number(startDate.slice(8, 10)),
          }
        : {
            freq: 'monthly' as const,
            everyMonths: n as 1 | 3 | 6 | 12,
            everyWeeks: 1 as const,
            startDate: null,
            startMonth,
            dayOfMonth: Math.trunc(day),
          }),
    };
    try {
      const { addRecurring, runDueRecurring, updateRecurring } = await lib();
      if (editingId) await updateRecurring(editingId, data);
      else await addRecurring(data);
      formOpen = false;
      error = '';
      if (data.autoPost) await runDueRecurring(); // jadwal otomatis yang sudah lewat langsung tercatat
    } catch (err) {
      fail(err);
    }
  }

  async function toggleActive(r: Recurring) {
    try {
      await (await lib()).updateRecurring(r.id, { archived: !r.archived });
    } catch (e) {
      fail(e);
    }
  }
  async function remove(r: Recurring) {
    if (!confirm(_('Hapus jadwal "{0}"? Transaksi yang sudah tercatat tetap ada.', r.name))) return;
    await (await lib()).deleteRecurring(r.id);
  }

  const weekday = new Intl.DateTimeFormat(dateLocale(), { weekday: 'long', timeZone: 'UTC' });
  const weekdayOf = (date: string) => weekday.format(new Date(`${date}T00:00:00Z`));

  const dueText = (r: Recurring) => {
    if (r.freq === 'weekly' && r.startDate) {
      return r.everyWeeks === 2
        ? _('tiap 2 minggu, {0}', weekdayOf(r.startDate))
        : _('tiap {0}', weekdayOf(r.startDate));
    }
    const base =
      r.dayOfMonth > 28
        ? _('tgl {0} (akhir bulan bila lebih pendek)', r.dayOfMonth)
        : `tgl ${r.dayOfMonth}`;
    return r.everyMonths === 1
      ? base
      : r.everyMonths === 12
        ? _('{0} · tiap tahun', base)
        : _('{0} · tiap {1} bulan', base, r.everyMonths);
  };
</script>

<svelte:head>
  <title>{_('Tagihan & Berulang')}</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <h1>{_('Tagihan & berulang')}</h1>
    <button class="btn btn-primary" onclick={startAdd}>
      <Icon svg={icons.plus} size={18} />{_('Tambah jadwal')}
    </button>
  </header>

  {#if Reminders}<div class="card px-4 py-2"><Reminders /></div>{/if}

  {#if error}
    <p class="notice notice-error" role="alert">{error}</p>
  {/if}

  {#if formOpen}
    <form onsubmit={save} class="card flex flex-col gap-3 p-4 lg:p-6">
      <h2 class="section-title">{editingId ? _('Ubah jadwal') : _('Jadwal baru')}</h2>
      <div class="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <label class="field-label">
          {_('Nama')}
          <input
            class="field"
            maxlength="60"
            required
            placeholder={_('Kos, Gaji, Cicilan…')}
            bind:value={name}
          />
        </label>
        <div class="field-label">
          {_('Jenis')}
          <div class="seg" role="group" aria-label={_('Jenis')}>
            {#each [['expense', _('Pengeluaran')], ['income', _('Pemasukan')], ['transfer', _('Transfer')]] as const as [k, label] (k)}
              <button
                type="button"
                data-tone={k}
                aria-pressed={kind === k}
                onclick={() => (kind = k)}
              >
                {label}
              </button>
            {/each}
          </div>
        </div>
        <label class="field-label">
          {_('Nominal')}
          <input
            class="field num text-lg font-bold"
            inputmode="decimal"
            autocomplete="off"
            placeholder={_('800rb')}
            {@attach moneyInput(currencyOf.get(activeWalletId) ?? BASE_CURRENCY)}
            bind:value={amountText}
          />
        </label>
        <label class="field-label">
          {_('Dompet')}
          <select
            class="field px-2"
            value={activeWalletId}
            onchange={(e) => (walletId = e.currentTarget.value)}
          >
            {#each wallets.current as w (w.id)}<option value={w.id}>{nameOf(w)}</option>{/each}
          </select>
        </label>
        {#if kind === 'transfer'}
          <label class="field-label">
            {_('Ke dompet')}
            <select
              class="field px-2"
              value={activeToId}
              onchange={(e) => (toWalletId = e.currentTarget.value)}
            >
              {#each wallets.current.filter((w) => w.id !== activeWalletId && w.currency === currencyOf.get(activeWalletId)) as w (w.id)}
                <option value={w.id}>{nameOf(w)}</option>
              {/each}
            </select>
          </label>
        {:else}
          <label class="field-label">
            {_('Kategori')}
            <select
              class="field px-2"
              value={activeCategoryId}
              onchange={(e) => (categoryId = e.currentTarget.value)}
            >
              <option value="">{_('Tanpa kategori')}</option>
              <CategoryOptions categories={kindCategories} />
            </select>
          </label>
        {/if}
        <label class="field-label">
          {_('Berulang')}
          <select class="field px-2" bind:value={repeat}>
            <option value="w1">{_('Tiap minggu')}</option>
            <option value="w2">{_('Tiap 2 minggu')}</option>
            <option value="m1">{_('Tiap bulan')}</option>
            <option value="m3">{_('Tiap 3 bulan')}</option>
            <option value="m6">{_('Tiap 6 bulan')}</option>
            <option value="m12">{_('Tiap tahun')}</option>
          </select>
        </label>
        {#if weekly}
          <label class="field-label">
            {_('Mulai tanggal')}
            <input type="date" required class="field px-2" bind:value={startDate} />
            <span class="text-xs font-normal text-muted">
              {startDate ? _('Berulang tiap hari {0}', weekdayOf(startDate)) : ''}
            </span>
          </label>
        {:else}
          <div class="grid grid-cols-2 gap-2">
            <label class="field-label">
              {_('Tanggal tiap bulan')}
              <input type="number" min="1" max="31" required class="field num" bind:value={day} />
            </label>
            <label class="field-label">
              {_('Mulai bulan')}
              <input type="month" required class="field px-2" bind:value={startMonth} />
            </label>
          </div>
        {/if}
        <label class="field-label lg:col-span-2">
          {_('Cara')}
          <select class="field px-2" bind:value={mode}>
            <option value="bill">{_('Pengingat tagihan (saya tandai sudah bayar)')}</option>
            <option value="auto">{_('Catat otomatis saat jatuh tempo')}</option>
          </select>
        </label>
        <label class="field-label">
          {_('Catatan (opsional)')}
          <input class="field" maxlength="400" bind:value={note} />
        </label>
      </div>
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

  <div class="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start lg:gap-8">
    <section class="flex flex-col gap-3" aria-labelledby="bills-title">
      <h2 id="bills-title" class="section-title">{_('Tagihan')}</h2>
      <MonthPicker bind:month />
      {#if bills.length}
        <ul class="card divide-y divide-line">
          {#each bills as b (`${b.item.id}:${b.key}`)}
            <li>
              <label class="flex min-h-15 cursor-pointer items-center gap-3 p-3 lg:px-4">
                <input
                  type="checkbox"
                  class="size-5 shrink-0 accent-[var(--accent-bright)]"
                  checked={b.paid}
                  aria-label={_('Sudah bayar {0}', b.item.name)}
                  onchange={(e) => toggle(b.item, b.key, e.currentTarget.checked)}
                />
                <span class="min-w-0 flex-1">
                  <span
                    class="block truncate font-semibold {b.paid ? 'text-muted line-through' : ''}"
                  >
                    {b.item.name}
                  </span>
                  <span class="block text-xs text-muted">
                    {b.item.freq === 'weekly'
                      ? `${weekdayOf(b.dueDate)}, ${Number(b.dueDate.slice(8))}`
                      : _('Tgl {0}', Number(b.dueDate.slice(8)))} · {walletName.get(
                      b.item.walletId,
                    ) ?? _('Dompet?')}
                  </span>
                </span>
                <span class="text-right">
                  <span class="num block text-sm font-bold">{money(b.item)}</span>
                  <span
                    class="block text-xs {b.paid
                      ? 'text-income'
                      : b.overdue
                        ? 'font-semibold text-expense'
                        : 'text-muted'}"
                  >
                    {b.paid ? _('Sudah dibayar') : b.overdue ? _('Terlambat') : _('Belum dibayar')}
                  </span>
                </span>
              </label>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="empty">
          {_('Tidak ada tagihan bulan ini. Tambahkan dengan cara "Pengingat tagihan".')}
        </p>
      {/if}
    </section>

    <section class="flex flex-col gap-3" aria-labelledby="all-title">
      <h2 id="all-title" class="section-title">{_('Semua jadwal')}</h2>
      {#if sorted.length}
        <ul class="card divide-y divide-line">
          {#each sorted as r (r.id)}
            <li class="flex items-center gap-3 p-3 lg:px-4 {r.archived ? 'opacity-60' : ''}">
              <div class="min-w-0 flex-1">
                <p class="truncate font-semibold">
                  {r.name}{#if r.archived}<span class="ml-2 text-xs font-normal text-muted">
                      {_('(dihentikan)')}
                    </span>{/if}
                </p>
                <p class="text-xs text-muted">
                  {r.autoPost ? _('Otomatis') : _('Tagihan')} · {dueText(r)} · {walletName.get(
                    r.walletId,
                  ) ?? _('Dompet?')}
                </p>
                <p class="num text-sm font-bold {r.kind === 'income' ? 'text-income' : ''}">
                  {r.kind === 'income' ? '+' : r.kind === 'transfer' ? '⇄ ' : '−'}{money(r)}
                </p>
              </div>
              <div class="flex shrink-0">
                <button
                  class="btn btn-ghost btn-icon"
                  aria-label={_('Ubah {0}', r.name)}
                  title={_('Ubah')}
                  onclick={() => startEdit(r)}
                >
                  <Icon svg={icons.pencil} size={18} />
                </button>
                <button class="btn btn-ghost px-2 text-xs" onclick={() => toggleActive(r)}>
                  {r.archived ? _('Aktifkan') : _('Hentikan')}
                </button>
                <button
                  class="btn btn-ghost btn-icon hover:text-expense"
                  aria-label={_('Hapus {0}', r.name)}
                  title={_('Hapus')}
                  onclick={() => remove(r)}
                >
                  <Icon svg={icons.trash} size={18} />
                </button>
              </div>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="empty">
          {_('Belum ada jadwal. Contoh: gaji tiap tanggal 25, kos tiap tanggal 5.')}
        </p>
      {/if}
    </section>
  </div>
</main>
