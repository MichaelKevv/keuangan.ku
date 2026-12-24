<script lang="ts">
  import { nameOf, t as _ } from '@tl/core';
  import { formatRupiah, parseAmount, splitByShares } from '@tl/core';
  import { moneyInput } from '#lib/moneyinput';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';
  import { saveSplit } from '#lib/split';

  const wallets = live(
    // Bagi tagihan dalam Rupiah (piutang dicatat dalam Rupiah): hanya dompet Rupiah.
    () =>
      db.wallets
        .filter((w) => w.deletedAt === null && !w.archived && w.currency === 'IDR')
        .sortBy('sortOrder'),
    [],
  );
  const categories = live(
    () => db.categories.filter((c) => c.deletedAt === null && c.kind === 'expense').toArray(),
    [],
  );

  let totalText = $state('');
  let note = $state('');
  let walletId = $state('');
  let categoryId = $state('');
  let record = $state<'mine' | 'all'>('mine');
  let weighted = $state(false);
  let people = $state([
    { name: _('Saya'), share: 1 },
    { name: '', share: 1 },
  ]);
  let error = $state('');
  let ok = $state('');

  const activeWallet = $derived(walletId || wallets.current[0]?.id || '');
  const total = $derived(parseAmount(totalText));
  const parts = $derived.by(() => {
    if (total === null) return null;
    const shares = people.map((p) => (weighted ? Math.max(0, Math.trunc(p.share) || 0) : 1));
    try {
      return splitByShares(total, shares);
    } catch {
      return null;
    }
  });

  function addPerson() {
    people.push({ name: '', share: 1 });
  }
  function removePerson(i: number) {
    if (i > 0 && people.length > 2) people.splice(i, 1);
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    ok = '';
    if (total === null) {
      error = _('Total tagihan tidak valid. Contoh: 250000, 250rb');
      return;
    }
    try {
      const r = await saveSplit({
        total,
        walletId: activeWallet,
        categoryId: categoryId || null,
        note,
        people: people.map((p) => ({
          name: p.name,
          share: weighted ? Math.max(0, Math.trunc(p.share) || 0) : 1,
        })),
        record,
      });
      error = '';
      ok = _(
        'Tersimpan. Bagian saya {0}; {1} piutang dibuat di Utang piutang.',
        formatRupiah(r.mine),
        r.debts.length,
      );
      totalText = note = '';
      people = [
        { name: _('Saya'), share: 1 },
        { name: '', share: 1 },
      ];
    } catch (err) {
      error = err instanceof Error ? err.message : _('Terjadi kesalahan');
    }
  }
</script>

<svelte:head>
  <title>{_('Bagi tagihan')}</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <h1>{_('Bagi tagihan')}</h1>
    <a href="/debts" class="btn btn-secondary">
      <Icon svg={icons.people} size={18} />{_('Utang piutang')}
    </a>
  </header>

  {#if error}<p class="notice notice-error" role="alert">{error}</p>{/if}
  {#if ok}<p class="notice notice-ok" role="status">{ok}</p>{/if}

  <form onsubmit={save} class="card flex flex-col gap-4 p-4 lg:p-5">
    <p class="text-sm text-muted">
      {_(
        'Saya yang membayar penuh. Bagian teman dicatat sebagai piutang dan tidak mengubah saldo dompet.',
      )}
    </p>
    <div class="grid grid-cols-1 gap-3 lg:grid-cols-2">
      <label class="field-label">
        {_('Total tagihan')}
        <input
          class="field num text-lg font-bold"
          inputmode="decimal"
          autocomplete="off"
          placeholder={_('250rb')}
          required
          {@attach moneyInput()}
          bind:value={totalText}
        />
      </label>
      <label class="field-label">
        {_('Keterangan')}
        <input class="field" maxlength="400" placeholder={_('Makan malam')} bind:value={note} />
      </label>
      <label class="field-label">
        {_('Dompet')}
        <select
          class="field px-2"
          value={activeWallet}
          onchange={(e) => (walletId = e.currentTarget.value)}
        >
          {#each wallets.current as w (w.id)}<option value={w.id}>{nameOf(w)}</option>{/each}
        </select>
      </label>
      <label class="field-label">
        {_('Kategori')}
        <select class="field px-2" bind:value={categoryId}>
          <option value="">{_('Tanpa kategori')}</option>
          {#each categories.current as c (c.id)}<option value={c.id}>
              {c.icon}
              {nameOf(c)}
            </option>{/each}
        </select>
      </label>
    </div>

    <label class="flex min-h-11 items-center gap-2 text-sm">
      <input type="checkbox" class="size-5 accent-[var(--accent-bright)]" bind:checked={weighted} />
      {_('Porsi tidak sama rata (atur bobot)')}
    </label>

    <ul class="flex flex-col gap-2" aria-label={_('Peserta')}>
      {#each people as p, i (i)}
        <li class="flex items-center gap-2">
          {#if i === 0}
            <span class="field flex items-center bg-surface-2 font-semibold">{_('Saya')}</span>
          {:else}
            <input
              class="field"
              maxlength="60"
              placeholder={_('Nama teman')}
              aria-label={_('Nama teman {0}', i)}
              bind:value={p.name}
            />
          {/if}
          {#if weighted}
            <input
              class="field num w-20 text-center"
              type="number"
              min="0"
              aria-label={_('Bobot {0}', p.name || _('saya'))}
              bind:value={p.share}
            />
          {/if}
          <span class="num w-28 shrink-0 text-right text-sm font-bold">
            {parts ? formatRupiah(parts[i] ?? 0) : '—'}
          </span>
          {#if i > 0}
            <button
              type="button"
              class="btn btn-ghost btn-icon hover:text-expense"
              aria-label={_('Hapus peserta')}
              disabled={people.length <= 2}
              onclick={() => removePerson(i)}
            >
              <Icon svg={icons.x} size={16} />
            </button>
          {:else}
            <span class="size-11 shrink-0"></span>
          {/if}
        </li>
      {/each}
    </ul>
    <button type="button" class="btn btn-secondary self-start" onclick={addPerson}>
      <Icon svg={icons.plus} size={18} />{_('Tambah teman')}
    </button>

    <label class="field-label">
      {_('Catat di dompet sebagai pengeluaran')}
      <select class="field px-2" bind:value={record}>
        <option value="mine">{_('Bagian saya saja (laporan akurat)')}</option>
        <option value="all">{_('Seluruh tagihan (sesuai uang yang keluar)')}</option>
      </select>
    </label>
    <button class="btn btn-primary">{_('Simpan')}</button>
  </form>
</main>
