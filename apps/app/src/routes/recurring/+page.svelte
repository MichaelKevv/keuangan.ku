<script lang="ts">
  import {
    BASE_CURRENCY,
    billsForMonth,
    formatMoney,
    monthOf,
    parseMoneyInput,
    plainAmount,
  } from '@tl/core';
  import type { Recurring } from '@tl/shared';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';
  import {
    addRecurring,
    deleteRecurring,
    runDueRecurring,
    setBillPaid,
    updateRecurring,
  } from '#lib/recurring';
  import MonthPicker from '#lib/components/MonthPicker.svelte';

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
  const walletName = $derived(new Map(wallets.current.map((w) => [w.id, w.name])));
  const currencyOf = $derived(new Map(wallets.current.map((w) => [w.id, w.currency])));
  /** Nominal jadwal dalam mata uang dompetnya. */
  const money = (r: Recurring) =>
    formatMoney(r.amount, currencyOf.get(r.walletId) ?? BASE_CURRENCY);
  const sorted = $derived(
    [...items.current].sort((a, b) => a.dayOfMonth - b.dayOfMonth || a.name.localeCompare(b.name)),
  );

  let error = $state('');
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : 'Terjadi kesalahan');

  async function toggle(item: Recurring, key: string, paid: boolean) {
    try {
      await setBillPaid(item, key, paid);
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
    amountText = plainAmount(r.amount, currencyOf.get(r.walletId) ?? BASE_CURRENCY);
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
      error = 'Nominal tidak valid. Contoh: 800000, 800rb, 1,5jt';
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
      await updateRecurring(r.id, { archived: !r.archived });
    } catch (e) {
      fail(e);
    }
  }
  async function remove(r: Recurring) {
    if (!confirm(`Hapus jadwal "${r.name}"? Transaksi yang sudah tercatat tetap ada.`)) return;
    await deleteRecurring(r.id);
  }

  const WEEKDAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const weekdayOf = (date: string) => WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]!;

  const dueText = (r: Recurring) => {
    if (r.freq === 'weekly' && r.startDate) {
      return r.everyWeeks === 2
        ? `tiap 2 minggu, ${weekdayOf(r.startDate)}`
        : `tiap ${weekdayOf(r.startDate)}`;
    }
    const base =
      r.dayOfMonth > 28
        ? `tgl ${r.dayOfMonth} (akhir bulan bila lebih pendek)`
        : `tgl ${r.dayOfMonth}`;
    return r.everyMonths === 1
      ? base
      : r.everyMonths === 12
        ? `${base} · tiap tahun`
        : `${base} · tiap ${r.everyMonths} bulan`;
  };
</script>

<svelte:head>
  <title>Tagihan & Berulang</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <h1>Tagihan & berulang</h1>
    <button class="btn btn-primary" onclick={startAdd}>
      <Icon svg={icons.plus} size={18} />Tambah jadwal
    </button>
  </header>

  {#if error}
    <p class="notice notice-error" role="alert">{error}</p>
  {/if}

  {#if formOpen}
    <form onsubmit={save} class="card flex flex-col gap-3 p-4 lg:p-6">
      <h2 class="section-title">{editingId ? 'Ubah jadwal' : 'Jadwal baru'}</h2>
      <div class="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <label class="field-label">
          Nama
          <input
            class="field"
            maxlength="60"
            required
            placeholder="Kos, Gaji, Cicilan…"
            bind:value={name}
          />
        </label>
        <div class="field-label">
          Jenis
          <div class="seg" role="group" aria-label="Jenis">
            {#each [['expense', 'Pengeluaran'], ['income', 'Pemasukan'], ['transfer', 'Transfer']] as const as [k, label] (k)}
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
          Nominal
          <input
            class="field num text-lg font-bold"
            inputmode="decimal"
            autocomplete="off"
            placeholder="800rb"
            bind:value={amountText}
          />
        </label>
        <label class="field-label">
          Dompet
          <select
            class="field px-2"
            value={activeWalletId}
            onchange={(e) => (walletId = e.currentTarget.value)}
          >
            {#each wallets.current as w (w.id)}<option value={w.id}>{w.name}</option>{/each}
          </select>
        </label>
        {#if kind === 'transfer'}
          <label class="field-label">
            Ke dompet
            <select
              class="field px-2"
              value={activeToId}
              onchange={(e) => (toWalletId = e.currentTarget.value)}
            >
              {#each wallets.current.filter((w) => w.id !== activeWalletId && w.currency === currencyOf.get(activeWalletId)) as w (w.id)}
                <option value={w.id}>{w.name}</option>
              {/each}
            </select>
          </label>
        {:else}
          <label class="field-label">
            Kategori
            <select
              class="field px-2"
              value={activeCategoryId}
              onchange={(e) => (categoryId = e.currentTarget.value)}
            >
              <option value="">Tanpa kategori</option>
              {#each kindCategories as c (c.id)}<option value={c.id}>
                  {c.icon}
                  {c.name}
                </option>{/each}
            </select>
          </label>
        {/if}
        <label class="field-label">
          Berulang
          <select class="field px-2" bind:value={repeat}>
            <option value="w1">Tiap minggu</option>
            <option value="w2">Tiap 2 minggu</option>
            <option value="m1">Tiap bulan</option>
            <option value="m3">Tiap 3 bulan</option>
            <option value="m6">Tiap 6 bulan</option>
            <option value="m12">Tiap tahun</option>
          </select>
        </label>
        {#if weekly}
          <label class="field-label">
            Mulai tanggal
            <input type="date" required class="field px-2" bind:value={startDate} />
            <span class="text-xs font-normal text-muted">
              {startDate ? `Berulang tiap hari ${weekdayOf(startDate)}` : ''}
            </span>
          </label>
        {:else}
          <div class="grid grid-cols-2 gap-2">
            <label class="field-label">
              Tanggal tiap bulan
              <input type="number" min="1" max="31" required class="field num" bind:value={day} />
            </label>
            <label class="field-label">
              Mulai bulan
              <input type="month" required class="field px-2" bind:value={startMonth} />
            </label>
          </div>
        {/if}
        <label class="field-label lg:col-span-2">
          Cara
          <select class="field px-2" bind:value={mode}>
            <option value="bill">Pengingat tagihan (saya tandai sudah bayar)</option>
            <option value="auto">Catat otomatis saat jatuh tempo</option>
          </select>
        </label>
        <label class="field-label">
          Catatan (opsional)
          <input class="field" maxlength="400" bind:value={note} />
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

  <div class="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start lg:gap-8">
    <section class="flex flex-col gap-3" aria-labelledby="bills-title">
      <h2 id="bills-title" class="section-title">Tagihan</h2>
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
                  aria-label="Sudah bayar {b.item.name}"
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
                      : `Tgl ${Number(b.dueDate.slice(8))}`} · {walletName.get(b.item.walletId) ??
                      'Dompet?'}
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
                    {b.paid ? 'Sudah dibayar' : b.overdue ? 'Terlambat' : 'Belum dibayar'}
                  </span>
                </span>
              </label>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="empty">Tidak ada tagihan bulan ini. Tambahkan dengan cara "Pengingat tagihan".</p>
      {/if}
    </section>

    <section class="flex flex-col gap-3" aria-labelledby="all-title">
      <h2 id="all-title" class="section-title">Semua jadwal</h2>
      {#if sorted.length}
        <ul class="card divide-y divide-line">
          {#each sorted as r (r.id)}
            <li class="flex items-center gap-3 p-3 lg:px-4 {r.archived ? 'opacity-60' : ''}">
              <div class="min-w-0 flex-1">
                <p class="truncate font-semibold">
                  {r.name}{#if r.archived}<span class="ml-2 text-xs font-normal text-muted">
                      (dihentikan)
                    </span>{/if}
                </p>
                <p class="text-xs text-muted">
                  {r.autoPost ? 'Otomatis' : 'Tagihan'} · {dueText(r)} · {walletName.get(
                    r.walletId,
                  ) ?? 'Dompet?'}
                </p>
                <p class="num text-sm font-bold {r.kind === 'income' ? 'text-income' : ''}">
                  {r.kind === 'income' ? '+' : r.kind === 'transfer' ? '⇄ ' : '−'}{money(r)}
                </p>
              </div>
              <div class="flex shrink-0">
                <button
                  class="btn btn-ghost btn-icon"
                  aria-label="Ubah {r.name}"
                  title="Ubah"
                  onclick={() => startEdit(r)}
                >
                  <Icon svg={icons.pencil} size={18} />
                </button>
                <button class="btn btn-ghost px-2 text-xs" onclick={() => toggleActive(r)}>
                  {r.archived ? 'Aktifkan' : 'Hentikan'}
                </button>
                <button
                  class="btn btn-ghost btn-icon hover:text-expense"
                  aria-label="Hapus {r.name}"
                  title="Hapus"
                  onclick={() => remove(r)}
                >
                  <Icon svg={icons.trash} size={18} />
                </button>
              </div>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="empty">Belum ada jadwal. Contoh: gaji tiap tanggal 25, kos tiap tanggal 5.</p>
      {/if}
    </section>
  </div>
</main>
