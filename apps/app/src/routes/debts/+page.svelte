<script lang="ts">
  import { debtBalance, debtTotals, dayKey, formatRupiah, parseAmount } from '@tl/core';
  import type { Debt } from '@tl/shared';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';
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

{#snippet card(r: (typeof rows)[number])}
  <article class="card flex flex-col gap-2 p-4">
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <p class="truncate font-semibold">{r.debt.person}</p>
        <p class="text-xs text-muted">
          {r.debt.direction === 'lend' ? 'Piutang' : 'Utang'} · {dateOf(r.debt.occurredAt)}
          {r.debt.note ? '· ' + r.debt.note : ''}
        </p>
      </div>
      <div class="text-right">
        {#if r.settled}
          <span class="rounded-full bg-income-soft px-2.5 py-0.5 text-xs font-semibold text-income">
            Lunas
          </span>
        {:else}
          <p
            class="num text-lg font-extrabold {r.debt.direction === 'lend'
              ? 'text-income'
              : 'text-expense'}"
          >
            {formatRupiah(r.remaining)}
          </p>
          <p class="num text-xs text-muted">dari {formatRupiah(r.debt.amount)}</p>
        {/if}
      </div>
    </div>
    {#if r.payments.length}
      <ul class="divide-y divide-line rounded-lg bg-surface-2 px-3 text-sm">
        {#each r.payments as p (p.id)}
          <li class="flex min-h-11 items-center justify-between">
            <span class="num">{dateOf(p.paidAt)} · {formatRupiah(p.amount)}</span>
            <button
              class="btn btn-ghost btn-icon -mr-3 hover:text-expense"
              aria-label="Hapus pembayaran {dateOf(p.paidAt)}"
              title="Hapus pembayaran"
              onclick={() => deleteDebtPayment(p.id)}
            >
              <Icon svg={icons.x} size={16} />
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if payingId === r.debt.id}
      <form onsubmit={(e) => pay(e, r.debt)} class="flex gap-2">
        <input
          class="field num flex-1"
          inputmode="decimal"
          autocomplete="off"
          placeholder="Nominal bayar"
          aria-label="Nominal pembayaran"
          bind:value={payText}
        />
        <button class="btn btn-primary">Simpan</button>
      </form>
    {/if}
    <div class="mt-auto flex gap-2 border-t border-line pt-2">
      {#if !r.settled}
        <button
          class="btn btn-secondary flex-1"
          onclick={() => ((payingId = payingId === r.debt.id ? null : r.debt.id), (payText = ''))}
        >
          {r.debt.direction === 'lend' ? 'Terima pembayaran' : 'Bayar'}
        </button>
      {/if}
      <button
        class="btn btn-ghost btn-icon hover:text-expense"
        aria-label="Hapus catatan {r.debt.person}"
        title="Hapus"
        onclick={() => removeDebt(r.debt)}
      >
        <Icon svg={icons.trash} size={18} />
      </button>
    </div>
  </article>
{/snippet}

<main class="page">
  <header class="page-head">
    <h1>Utang piutang</h1>
    <button class="btn btn-primary" onclick={() => (formOpen = !formOpen)}>
      <Icon svg={icons.plus} size={18} />Tambah<span class="hidden lg:inline">&nbsp;catatan</span>
    </button>
  </header>

  <dl class="grid grid-cols-2 gap-3 lg:max-w-2xl lg:gap-4">
    <div class="card p-4 lg:p-5">
      <dt class="text-xs font-medium text-muted lg:text-sm">Piutang (dipinjam orang)</dt>
      <dd class="num mt-1 text-lg font-extrabold text-income lg:text-[1.75rem]">
        {formatRupiah(totals.receivable)}
      </dd>
    </div>
    <div class="card p-4 lg:p-5">
      <dt class="text-xs font-medium text-muted lg:text-sm">Utang (saya pinjam)</dt>
      <dd class="num mt-1 text-lg font-extrabold text-expense lg:text-[1.75rem]">
        {formatRupiah(totals.payable)}
      </dd>
    </div>
  </dl>

  <p class="text-xs text-muted">
    Catatan ini hanya pengingat dan tidak mengubah saldo dompet. Catat uang masuk/keluarnya sebagai
    transaksi biasa bila perlu.
  </p>

  {#if error}
    <p class="notice notice-error" role="alert">{error}</p>
  {/if}

  {#if formOpen}
    <form onsubmit={save} class="card flex flex-col gap-3 p-4 lg:p-5">
      <div class="seg" role="radiogroup" aria-label="Jenis">
        {#each [{ v: 'lend', l: 'Piutang (saya meminjamkan)' }, { v: 'borrow', l: 'Utang (saya meminjam)' }] as o (o.v)}
          <button
            type="button"
            role="radio"
            aria-checked={direction === o.v}
            onclick={() => (direction = o.v as Debt['direction'])}
          >
            {o.l}
          </button>
        {/each}
      </div>
      <div class="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <label class="field-label">
          Nama orang
          <input class="field" maxlength="60" required bind:value={person} />
        </label>
        <label class="field-label">
          Nominal
          <input
            class="field num"
            inputmode="decimal"
            autocomplete="off"
            placeholder="500rb"
            required
            bind:value={amountText}
          />
        </label>
        <label class="field-label">
          Catatan (opsional)
          <input class="field" maxlength="500" bind:value={note} />
        </label>
      </div>
      <button class="btn btn-primary lg:self-end lg:px-8">Simpan</button>
    </form>
  {/if}

  <section aria-label="Belum lunas">
    {#if open.length}
      <div class="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4 xl:grid-cols-3">
        {#each open as r (r.debt.id)}{@render card(r)}{/each}
      </div>
    {:else}
      <p class="empty">Belum ada utang atau piutang aktif.</p>
    {/if}
  </section>

  {#if settled.length}
    <details class="group">
      <summary class="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-muted">
        Lunas ({settled.length})
      </summary>
      <div class="mt-2 grid gap-3 lg:grid-cols-2 lg:gap-4 xl:grid-cols-3">
        {#each settled as r (r.debt.id)}{@render card(r)}{/each}
      </div>
    </details>
  {/if}
</main>
