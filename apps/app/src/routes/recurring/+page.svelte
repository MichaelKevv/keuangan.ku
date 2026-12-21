<script lang="ts">
  import { billsForMonth, dueDay, formatRupiah, monthOf, parseAmount } from '@tl/core';
  import type { Recurring } from '@tl/shared';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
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
  const sorted = $derived(
    [...items.current].sort((a, b) => a.dayOfMonth - b.dayOfMonth || a.name.localeCompare(b.name)),
  );

  let error = $state('');
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : 'Terjadi kesalahan');

  async function toggle(item: Recurring, paid: boolean) {
    try {
      await setBillPaid(item, month, paid);
      error = '';
    } catch (e) {
      fail(e);
    }
  }

  // Form
  let formOpen = $state(false);
  let editingId = $state<string | null>(null);
  let name = $state('');
  let kind = $state<'expense' | 'income'>('expense');
  let amountText = $state('');
  let walletId = $state('');
  let categoryId = $state('');
  let day = $state(1);
  let mode = $state<'bill' | 'auto'>('bill');
  let note = $state('');
  let startMonth = $state(monthOf(now));

  const kindCategories = $derived(categories.current.filter((c) => c.kind === kind));
  const activeWalletId = $derived(walletId || wallets.current[0]?.id || '');
  const activeCategoryId = $derived(
    kindCategories.some((c) => c.id === categoryId) ? categoryId : '',
  );

  function startAdd() {
    editingId = null;
    name = '';
    kind = 'expense';
    amountText = '';
    walletId = '';
    categoryId = '';
    day = Math.min(
      31,
      Math.max(1, Number(new Date(now + 7 * 3_600_000).toISOString().slice(8, 10))),
    );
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
    amountText = String(r.amount);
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
    const amount = parseAmount(amountText);
    if (amount === null) {
      error = 'Nominal tidak valid. Contoh: 800000, 800rb, 1,5jt';
      return;
    }
    const data = {
      name,
      kind,
      amount,
      walletId: activeWalletId,
      categoryId: activeCategoryId || null,
      note,
      dayOfMonth: Math.trunc(day),
      startMonth,
      autoPost: mode === 'auto',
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

  const dueText = (r: Recurring) =>
    r.dayOfMonth > 28
      ? `tgl ${r.dayOfMonth} (akhir bulan bila lebih pendek)`
      : `tgl ${r.dayOfMonth}`;
</script>

<svelte:head>
  <title>Tagihan & Berulang</title>
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-md flex-col gap-4 bg-slate-50 p-4 text-slate-900">
  <header class="flex items-center justify-between">
    <h1 class="text-xl font-bold">Tagihan & Berulang</h1>
    <button
      class="min-h-11 rounded-lg bg-emerald-600 px-4 font-medium text-white"
      onclick={startAdd}
    >
      + Tambah
    </button>
  </header>

  {#if error}
    <p class="rounded-lg bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>
  {/if}

  {#if formOpen}
    <form onsubmit={save} class="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
      <h2 class="font-semibold">{editingId ? 'Ubah jadwal' : 'Jadwal baru'}</h2>
      <label class="flex flex-col gap-1 text-sm">
        Nama
        <input
          class="min-h-11 rounded-lg border border-slate-300 px-3"
          maxlength="60"
          required
          placeholder="Kos, Gaji, Cicilan…"
          bind:value={name}
        />
      </label>
      <div class="grid grid-cols-2 gap-2" role="group" aria-label="Jenis">
        {#each [['expense', 'Pengeluaran'], ['income', 'Pemasukan']] as const as [k, label] (k)}
          <button
            type="button"
            class="min-h-11 rounded-lg border font-medium {kind === k
              ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
              : 'border-slate-200'}"
            aria-pressed={kind === k}
            onclick={() => (kind = k)}
          >
            {label}
          </button>
        {/each}
      </div>
      <label class="flex flex-col gap-1 text-sm">
        Nominal
        <input
          class="min-h-11 rounded-lg border border-slate-300 px-3 text-lg"
          inputmode="decimal"
          autocomplete="off"
          placeholder="800rb"
          bind:value={amountText}
        />
      </label>
      <div class="grid grid-cols-2 gap-2">
        <label class="flex flex-col gap-1 text-sm">
          Dompet
          <select
            class="min-h-11 rounded-lg border border-slate-300 px-2"
            value={activeWalletId}
            onchange={(e) => (walletId = e.currentTarget.value)}
          >
            {#each wallets.current as w (w.id)}<option value={w.id}>{w.name}</option>{/each}
          </select>
        </label>
        <label class="flex flex-col gap-1 text-sm">
          Kategori
          <select
            class="min-h-11 rounded-lg border border-slate-300 px-2"
            value={activeCategoryId}
            onchange={(e) => (categoryId = e.currentTarget.value)}
          >
            <option value="">Tanpa kategori</option>
            {#each kindCategories as c (c.id)}<option value={c.id}>{c.icon} {c.name}</option>{/each}
          </select>
        </label>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <label class="flex flex-col gap-1 text-sm">
          Tanggal tiap bulan
          <input
            type="number"
            min="1"
            max="31"
            required
            class="min-h-11 rounded-lg border border-slate-300 px-3"
            bind:value={day}
          />
        </label>
        <label class="flex flex-col gap-1 text-sm">
          Mulai bulan
          <input
            type="month"
            required
            class="min-h-11 rounded-lg border border-slate-300 px-2"
            bind:value={startMonth}
          />
        </label>
      </div>
      <label class="flex flex-col gap-1 text-sm">
        Cara
        <select class="min-h-11 rounded-lg border border-slate-300 px-2" bind:value={mode}>
          <option value="bill">Pengingat tagihan (saya tandai sudah bayar)</option>
          <option value="auto">Catat otomatis saat jatuh tempo</option>
        </select>
      </label>
      <label class="flex flex-col gap-1 text-sm">
        Catatan (opsional)
        <input
          class="min-h-11 rounded-lg border border-slate-300 px-3"
          maxlength="400"
          bind:value={note}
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

  <section class="flex flex-col gap-2" aria-label="Tagihan">
    <h2 class="font-semibold">Tagihan</h2>
    <MonthPicker bind:month />
    {#each bills as b (b.item.id)}
      <article class="rounded-xl bg-white p-3 shadow-sm">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="truncate font-medium">{b.item.name}</p>
            <p class="text-xs text-slate-500">
              Jatuh tempo tgl {dueDay(month, b.item.dayOfMonth)} · {walletName.get(
                b.item.walletId,
              ) ?? 'Dompet?'}
            </p>
          </div>
          <p class="font-semibold">{formatRupiah(b.item.amount)}</p>
        </div>
        <label class="mt-1 flex min-h-11 items-center justify-between text-sm">
          <span class={b.overdue ? 'font-semibold text-rose-600' : 'text-slate-600'}>
            {b.paid ? 'Sudah dibayar' : b.overdue ? 'Terlambat' : 'Belum dibayar'}
          </span>
          <input
            type="checkbox"
            class="size-6"
            checked={b.paid}
            aria-label="Sudah bayar {b.item.name}"
            onchange={(e) => toggle(b.item, e.currentTarget.checked)}
          />
        </label>
      </article>
    {:else}
      <p class="rounded-xl bg-white p-4 text-center text-sm text-slate-500">
        Tidak ada tagihan bulan ini. Tambahkan dengan cara "Pengingat tagihan".
      </p>
    {/each}
  </section>

  <section class="flex flex-col gap-2" aria-label="Semua jadwal">
    <h2 class="font-semibold">Semua jadwal</h2>
    {#each sorted as r (r.id)}
      <article class="rounded-xl bg-white p-3 shadow-sm {r.archived ? 'opacity-60' : ''}">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="truncate font-medium">
              {r.name}{#if r.archived}<span class="ml-2 text-xs text-slate-500">
                  (dihentikan)
                </span>{/if}
            </p>
            <p class="text-xs text-slate-500">
              {r.autoPost ? 'Otomatis' : 'Tagihan'} · {dueText(r)} · {walletName.get(r.walletId) ??
                'Dompet?'}
            </p>
          </div>
          <p class="font-semibold {r.kind === 'income' ? 'text-emerald-600' : 'text-rose-600'}">
            {r.kind === 'income' ? '+' : '-'}{formatRupiah(r.amount)}
          </p>
        </div>
        <div class="mt-2 flex gap-2 text-sm">
          <button
            class="min-h-11 flex-1 rounded-lg border border-slate-200"
            onclick={() => startEdit(r)}
          >
            Ubah
          </button>
          <button
            class="min-h-11 flex-1 rounded-lg border border-slate-200"
            onclick={() => toggleActive(r)}
          >
            {r.archived ? 'Aktifkan' : 'Hentikan'}
          </button>
          <button
            class="min-h-11 flex-1 rounded-lg border border-rose-200 text-rose-700"
            onclick={() => remove(r)}
          >
            Hapus
          </button>
        </div>
      </article>
    {:else}
      <p class="rounded-xl bg-white p-4 text-center text-sm text-slate-500">
        Belum ada jadwal. Contoh: gaji tiap tanggal 25, kos tiap tanggal 5.
      </p>
    {/each}
  </section>
</main>
