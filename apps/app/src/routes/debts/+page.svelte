<script lang="ts">
  import { t as _ } from '@tl/core';
  import {
    dayKey,
    debtTotals,
    formatRupiah,
    groupDebts,
    parseAmount,
    type LedgerEvent,
    type PersonLedger,
  } from '@tl/core';
  import type { Debt } from '@tl/shared';
  import { moneyInput } from '#lib/moneyinput';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';
  import { addDebt, addPersonPayment, deleteDebt, deleteDebtPayment } from '#lib/debts';

  const debts = live(() => db.debts.filter((d) => d.deletedAt === null).toArray(), []);
  const payments = live(() => db.debtPayments.filter((p) => p.deletedAt === null).toArray(), []);

  const totals = $derived(debtTotals(debts.current, payments.current));
  /** Satu kartu per orang + arah; catatan dengan nama sama digabung. */
  const people = $derived(groupDebts(debts.current, payments.current));
  const open = $derived(people.filter((g) => !g.settled));
  const settled = $derived(people.filter((g) => g.settled));
  const knownNames = $derived([...new Set(people.map((g) => g.person))]);

  let error = $state('');
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : _('Terjadi kesalahan'));

  let formOpen = $state(false);
  let person = $state('');
  let direction = $state<Debt['direction']>('lend');
  let amountText = $state('');
  let note = $state('');

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const amount = parseAmount(amountText);
    if (amount === null) {
      error = _('Nominal tidak valid. Contoh: 150000, 150rb, 1,5jt');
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

  /** Tambah pinjaman baru untuk orang yang sudah ada (form terisi namanya). */
  function addMore(g: PersonLedger) {
    person = g.person;
    direction = g.direction;
    amountText = note = '';
    formOpen = true;
    scrollTo({ top: 0, behavior: 'smooth' });
  }

  let payingKey = $state<string | null>(null);
  let payText = $state('');
  async function pay(e: SubmitEvent, g: PersonLedger) {
    e.preventDefault();
    const amount = parseAmount(payText);
    if (amount === null) {
      error = _('Nominal pembayaran tidak valid.');
      return;
    }
    try {
      await addPersonPayment(g.person, g.direction, amount);
      payText = '';
      payingKey = null;
      error = '';
    } catch (err) {
      fail(err);
    }
  }

  async function removeEvent(ev: LedgerEvent) {
    try {
      if (ev.type === 'payment') {
        for (const id of ev.ids) await deleteDebtPayment(id);
      } else {
        if (!confirm(_('Hapus pinjaman ini beserta pembayaran yang tercatat untuknya?'))) return;
        await deleteDebt(ev.debtId);
      }
    } catch (err) {
      fail(err);
    }
  }
  async function removePerson(g: PersonLedger) {
    if (!confirm(_('Hapus semua catatan "{0}" beserta riwayatnya?', g.person))) return;
    try {
      for (const d of g.debts) await deleteDebt(d.id);
    } catch (err) {
      fail(err);
    }
  }
  const dateOf = (ms: number) => dayKey(ms).split('-').reverse().join('/');
</script>

<svelte:head>
  <title>{_('Utang piutang')}</title>
</svelte:head>

{#snippet card(g: PersonLedger)}
  <article class="card flex flex-col gap-2 p-4">
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <p class="truncate font-semibold">{g.person}</p>
        <p class="text-xs text-muted">
          {_(
            '{0} · {1} pinjaman · terakhir {2}',
            g.direction === 'lend' ? _('Piutang') : _('Utang'),
            g.debts.length,
            dateOf(g.lastAt),
          )}
        </p>
      </div>
      <div class="shrink-0 text-right whitespace-nowrap">
        {#if g.settled}
          <span class="rounded-full bg-income-soft px-2.5 py-0.5 text-xs font-semibold text-income">
            {_('Lunas')}
          </span>
        {:else}
          <p
            class="num text-lg font-extrabold {g.direction === 'lend'
              ? 'text-income'
              : 'text-expense'}"
          >
            {formatRupiah(g.remaining)}
          </p>
          <p class="num text-xs text-muted">{_('dari {0}', formatRupiah(g.total))}</p>
        {/if}
      </div>
    </div>

    <details class="rounded-lg bg-surface-2 px-3 text-sm">
      <summary class="flex min-h-11 cursor-pointer items-center font-semibold">
        {_('Riwayat ({0})', g.events.length)}
      </summary>
      <ul class="divide-y divide-line">
        {#each g.events as ev (ev.type + ev.id)}
          <li class="flex min-h-11 items-center gap-2">
            <span class="min-w-0 flex-1">
              <span class="block">
                {ev.type === 'loan'
                  ? g.direction === 'lend'
                    ? _('Dipinjamkan')
                    : _('Dipinjam')
                  : g.direction === 'lend'
                    ? _('Dibayar kembali')
                    : _('Saya bayar')}
                <span class="text-xs text-muted">· {dateOf(ev.at)}</span>
              </span>
              {#if ev.note}<span class="block truncate text-xs text-muted">{ev.note}</span>{/if}
            </span>
            <span
              class="num font-semibold whitespace-nowrap {ev.type === 'payment'
                ? 'text-muted'
                : ''}"
            >
              {ev.type === 'payment' ? '−' : '+'}{formatRupiah(ev.amount)}
            </span>
            <button
              class="btn btn-ghost btn-icon -mr-3 hover:text-expense"
              aria-label={_(
                'Hapus {0} {1}',
                ev.type === 'loan' ? _('pinjaman') : _('pembayaran'),
                dateOf(ev.at),
              )}
              title={_('Hapus')}
              onclick={() => removeEvent(ev)}
            >
              <Icon svg={icons.x} size={16} />
            </button>
          </li>
        {/each}
      </ul>
    </details>

    {#if payingKey === g.key}
      <form onsubmit={(e) => pay(e, g)} class="flex gap-2">
        <input
          class="field num flex-1"
          inputmode="decimal"
          autocomplete="off"
          placeholder={_('Nominal bayar')}
          aria-label={_('Nominal pembayaran')}
          {@attach moneyInput()}
          bind:value={payText}
        />
        <button class="btn btn-primary">{_('Simpan')}</button>
      </form>
    {/if}
    <div class="mt-auto flex gap-2 border-t border-line pt-2">
      {#if !g.settled}
        <button
          class="btn btn-secondary flex-1"
          onclick={() => ((payingKey = payingKey === g.key ? null : g.key), (payText = ''))}
        >
          {g.direction === 'lend' ? _('Terima pembayaran') : _('Bayar')}
        </button>
      {/if}
      <button
        class="btn btn-ghost btn-icon"
        aria-label={_('Tambah pinjaman {0}', g.person)}
        title={_('Tambah pinjaman')}
        onclick={() => addMore(g)}
      >
        <Icon svg={icons.plus} size={18} />
      </button>
      <button
        class="btn btn-ghost btn-icon hover:text-expense"
        aria-label={_('Hapus semua catatan {0}', g.person)}
        title={_('Hapus semua')}
        onclick={() => removePerson(g)}
      >
        <Icon svg={icons.trash} size={18} />
      </button>
    </div>
  </article>
{/snippet}

<main class="page">
  <header class="page-head">
    <h1>{_('Utang piutang')}</h1>
    <button class="btn btn-primary" onclick={() => (formOpen = !formOpen)}>
      <Icon svg={icons.plus} size={18} />{_('Tambah')}<span class="hidden lg:inline">
        {_('catatan')}
      </span>
    </button>
  </header>

  <dl class="grid grid-cols-2 gap-3 lg:max-w-2xl lg:gap-4">
    <div class="card p-4 lg:p-5">
      <dt class="text-xs font-medium text-muted lg:text-sm">{_('Piutang (dipinjam orang)')}</dt>
      <dd class="num mt-1 text-lg font-extrabold text-income lg:text-[1.75rem]">
        {formatRupiah(totals.receivable)}
      </dd>
    </div>
    <div class="card p-4 lg:p-5">
      <dt class="text-xs font-medium text-muted lg:text-sm">{_('Utang (saya pinjam)')}</dt>
      <dd class="num mt-1 text-lg font-extrabold text-expense lg:text-[1.75rem]">
        {formatRupiah(totals.payable)}
      </dd>
    </div>
  </dl>

  <p class="text-xs text-muted">
    {_(
      'Catatan ini hanya pengingat dan tidak mengubah saldo dompet. Catat uang masuk/keluarnya sebagai transaksi biasa bila perlu. Catatan dengan nama yang sama digabung; pembayaran melunasi pinjaman terlama dulu.',
    )}
  </p>

  {#if error}
    <p class="notice notice-error" role="alert">{error}</p>
  {/if}

  {#if formOpen}
    <form onsubmit={save} class="card flex flex-col gap-3 p-4 lg:p-5">
      <div class="seg" role="radiogroup" aria-label={_('Jenis')}>
        {#each [{ v: 'lend', l: _('Piutang (saya meminjamkan)') }, { v: 'borrow', l: _('Utang (saya meminjam)') }] as o (o.v)}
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
          {_('Nama orang')}
          <input
            class="field"
            maxlength="60"
            required
            list="debt-people"
            autocomplete="off"
            bind:value={person}
          />
          <datalist id="debt-people">
            {#each knownNames as n (n)}<option value={n}></option>{/each}
          </datalist>
        </label>
        <label class="field-label">
          {_('Nominal')}
          <input
            class="field num"
            inputmode="decimal"
            autocomplete="off"
            placeholder={_('500rb')}
            required
            {@attach moneyInput()}
            bind:value={amountText}
          />
        </label>
        <label class="field-label">
          {_('Catatan (opsional)')}
          <input class="field" maxlength="500" bind:value={note} />
        </label>
      </div>
      <button class="btn btn-primary lg:self-end lg:px-8">{_('Simpan')}</button>
    </form>
  {/if}

  <section aria-label={_('Belum lunas')}>
    {#if open.length}
      <div class="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4 xl:grid-cols-3">
        {#each open as g (g.key)}{@render card(g)}{/each}
      </div>
    {:else}
      <p class="empty">{_('Belum ada utang atau piutang aktif.')}</p>
    {/if}
  </section>

  {#if settled.length}
    <details class="group">
      <summary class="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-muted">
        {_('Lunas ({0})', settled.length)}
      </summary>
      <div class="mt-2 grid gap-3 lg:grid-cols-2 lg:gap-4 xl:grid-cols-3">
        {#each settled as g (g.key)}{@render card(g)}{/each}
      </div>
    </details>
  {/if}
</main>
