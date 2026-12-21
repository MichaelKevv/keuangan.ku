<script lang="ts">
  import { debtBalance, debtTotals, dayKey, formatRupiah, parseAmount } from '@tl/core';
  import type { Debt } from '@tl/shared';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import { addDebt, addDebtPayment, deleteDebt, deleteDebtPayment } from '#lib/debts';

  const debts = live(() => db.debts.filter((d) => d.deletedAt === null).toArray(), []);
  const payments = live(() => db.debtPayments.filter((p) => p.deletedAt === null).toArray(), []);

  const totals = $derived(debtTotals(debts.current, payments.current));
  const rows = $derived(
    debts.current
      .map((d) => {
        const mine = payments.current
          .filter((p) => p.debtId === d.id)
          .sort((a, b) => b.paidAt - a.paidAt);
        return { debt: d, payments: mine, ...debtBalance(d, mine) };
      })
      .sort(
        (a, b) => Number(a.settled) - Number(b.settled) || b.debt.occurredAt - a.debt.occurredAt,
      ),
  );
  const open = $derived(rows.filter((r) => !r.settled));
  const settled = $derived(rows.filter((r) => r.settled));

  let error = $state('');
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : 'Terjadi kesalahan');

  let formOpen = $state(false);
  let person = $state('');
  let direction = $state<Debt['direction']>('lend');
  let amountText = $state('');
  let note = $state('');

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const amount = parseAmount(amountText);
    if (amount === null) {
      error = 'Nominal tidak valid. Contoh: 150000, 150rb, 1,5jt';
      return;
    }
    try {
      await addDebt({ person: person.trim(), direction, amount, note });
      person = amountText = note = '';
      formOpen = false;
      error = '';
    } catch (err) {
      fail(err);
    }
  }

  let payingId = $state<string | null>(null);
  let payText = $state('');
  async function pay(e: SubmitEvent, debt: Debt) {
    e.preventDefault();
    const amount = parseAmount(payText);
    if (amount === null) {
      error = 'Nominal pembayaran tidak valid.';
      return;
    }
    try {
      await addDebtPayment(debt.id, amount);
      payText = '';
      payingId = null;
      error = '';
    } catch (err) {
      fail(err);
    }
  }
  async function removeDebt(d: Debt) {
    if (!confirm(`Hapus catatan "${d.person}" beserta riwayat pembayarannya?`)) return;
    try {
      await deleteDebt(d.id);
    } catch (err) {
      fail(err);
    }
  }
  const dateOf = (ms: number) => dayKey(ms).split('-').reverse().join('/');
</script>

<svelte:head>
  <title>Utang piutang</title>
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-md flex-col gap-4 bg-slate-50 p-4 text-slate-900">
  <header class="flex items-center justify-between">
    <h1 class="text-xl font-bold">Utang piutang</h1>
    <button
      class="min-h-11 rounded-lg bg-emerald-600 px-4 font-medium text-white"
      onclick={() => (formOpen = !formOpen)}
    >
      + Tambah
    </button>
  </header>

  <section class="grid grid-cols-2 gap-2 text-center" aria-label="Total">
    <div class="rounded-xl bg-white p-3 shadow-sm">
      <p class="text-sm text-slate-500">Piutang (dipinjam orang)</p>
      <p class="font-bold text-emerald-700">{formatRupiah(totals.receivable)}</p>
    </div>
    <div class="rounded-xl bg-white p-3 shadow-sm">
      <p class="text-sm text-slate-500">Utang (saya pinjam)</p>
      <p class="font-bold text-rose-600">{formatRupiah(totals.payable)}</p>
    </div>
  </section>

  <p class="text-xs text-slate-500">
    Catatan ini hanya pengingat dan tidak mengubah saldo dompet. Catat uang masuk/keluarnya sebagai
    transaksi biasa bila perlu.
  </p>

  {#if error}
    <p class="rounded-lg bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>
  {/if}

  {#if formOpen}
    <form onsubmit={save} class="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
      <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Jenis">
        {#each [{ v: 'lend', l: 'Piutang (saya meminjamkan)' }, { v: 'borrow', l: 'Utang (saya meminjam)' }] as o (o.v)}
          <button
            type="button"
            role="radio"
            aria-checked={direction === o.v}
            class="min-h-11 rounded-lg border px-2 text-sm {direction === o.v
              ? 'border-emerald-600 bg-emerald-50 font-semibold'
              : 'border-slate-300'}"
            onclick={() => (direction = o.v as Debt['direction'])}
          >
            {o.l}
          </button>
        {/each}
      </div>
      <label class="flex flex-col gap-1 text-sm">
        Nama orang
        <input
          class="min-h-11 rounded-lg border border-slate-300 px-3"
          maxlength="60"
          required
          bind:value={person}
        />
      </label>
      <label class="flex flex-col gap-1 text-sm">
        Nominal
        <input
          class="min-h-11 rounded-lg border border-slate-300 px-3"
          inputmode="decimal"
          autocomplete="off"
          placeholder="500rb"
          required
          bind:value={amountText}
        />
      </label>
      <label class="flex flex-col gap-1 text-sm">
        Catatan (opsional)
        <input
          class="min-h-11 rounded-lg border border-slate-300 px-3"
          maxlength="500"
          bind:value={note}
        />
      </label>
      <button class="min-h-11 rounded-lg bg-emerald-600 font-semibold text-white">Simpan</button>
    </form>
  {/if}

  {#snippet card(r: (typeof rows)[number])}
    <article class="rounded-xl bg-white p-3 shadow-sm">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <p class="truncate font-medium">{r.debt.person}</p>
          <p class="text-xs text-slate-500">
            {r.debt.direction === 'lend' ? 'Piutang' : 'Utang'} · {dateOf(r.debt.occurredAt)}
            {r.debt.note ? '· ' + r.debt.note : ''}
          </p>
        </div>
        <div class="text-right">
          {#if r.settled}
            <p class="text-sm font-semibold text-emerald-700">Lunas</p>
          {:else}
            <p class="font-semibold">{formatRupiah(r.remaining)}</p>
            <p class="text-xs text-slate-500">dari {formatRupiah(r.debt.amount)}</p>
          {/if}
        </div>
      </div>
      {#if r.payments.length}
        <p class="mt-1 text-xs text-slate-500">Terakhir bayar: {dateOf(r.payments[0].paidAt)}</p>
        <ul class="mt-1 text-sm">
          {#each r.payments as p (p.id)}
            <li class="flex items-center justify-between">
              <span>{dateOf(p.paidAt)} · {formatRupiah(p.amount)}</span>
              <button
                class="min-h-11 px-2 text-xs text-rose-700"
                aria-label="Hapus pembayaran"
                onclick={() => deleteDebtPayment(p.id)}
              >
                Hapus
              </button>
            </li>
          {/each}
        </ul>
      {/if}
      {#if payingId === r.debt.id}
        <form onsubmit={(e) => pay(e, r.debt)} class="mt-2 flex gap-2">
          <input
            class="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 px-3"
            inputmode="decimal"
            autocomplete="off"
            placeholder="Nominal bayar"
            aria-label="Nominal pembayaran"
            bind:value={payText}
          />
          <button class="min-h-11 rounded-lg bg-emerald-600 px-4 font-semibold text-white">
            Simpan
          </button>
        </form>
      {/if}
      <div class="mt-2 flex gap-2 text-sm">
        {#if !r.settled}
          <button
            class="min-h-11 flex-1 rounded-lg border border-slate-200"
            onclick={() => ((payingId = payingId === r.debt.id ? null : r.debt.id), (payText = ''))}
          >
            {r.debt.direction === 'lend' ? 'Terima pembayaran' : 'Bayar'}
          </button>
        {/if}
        <button
          class="min-h-11 flex-1 rounded-lg border border-rose-200 text-rose-700"
          onclick={() => removeDebt(r.debt)}
        >
          Hapus
        </button>
      </div>
    </article>
  {/snippet}

  <section class="flex flex-col gap-2" aria-label="Belum lunas">
    {#each open as r (r.debt.id)}{@render card(r)}{:else}
      <p class="py-6 text-center text-sm text-slate-500">Belum ada utang atau piutang aktif.</p>
    {/each}
  </section>

  {#if settled.length}
    <details>
      <summary class="min-h-11 py-2 text-sm font-semibold text-slate-500">
        Lunas ({settled.length})
      </summary>
      <div class="flex flex-col gap-2">
        {#each settled as r (r.debt.id)}{@render card(r)}{/each}
      </div>
    </details>
  {/if}
</main>
