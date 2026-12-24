<script lang="ts">
  import { t as _ } from '@tl/core';
  import { formatRupiah, goalProgress, parseAmount } from '@tl/core';
  import type { Goal } from '@tl/shared';
  import { moneyInput } from '#lib/moneyinput';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';
  import { addGoal, addGoalDeposit, deleteGoal, updateGoal } from '#lib/goals';

  const goals = live(() => db.goals.filter((g) => g.deletedAt === null).toArray(), []);
  const deposits = live(() => db.goalDeposits.filter((d) => d.deletedAt === null).toArray(), []);

  const rows = $derived(
    goals.current
      .map((g) => ({
        goal: g,
        ...goalProgress(
          g,
          deposits.current.filter((d) => d.goalId === g.id),
        ),
      }))
      .sort((a, b) => Number(a.done) - Number(b.done) || a.goal.name.localeCompare(b.goal.name)),
  );

  let error = $state('');
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : _('Terjadi kesalahan'));

  let formOpen = $state(false);
  let name = $state('');
  let icon = $state('🎯');
  let targetText = $state('');

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const target = parseAmount(targetText);
    if (target === null) {
      error = _('Target tidak valid. Contoh: 5jt, 750rb');
      return;
    }
    try {
      await addGoal({ name: name.trim(), icon: icon.trim() || '🎯', targetAmount: target });
      name = targetText = '';
      icon = '🎯';
      formOpen = false;
      error = '';
    } catch (err) {
      fail(err);
    }
  }

  let activeId = $state<string | null>(null);
  let mode = $state<'deposit' | 'withdraw' | 'target'>('deposit');
  let amountText = $state('');
  function openPanel(id: string, m: typeof mode) {
    activeId = activeId === id && mode === m ? null : id;
    mode = m;
    amountText = '';
  }
  async function submit(e: SubmitEvent, g: Goal) {
    e.preventDefault();
    const amount = parseAmount(amountText);
    if (amount === null) {
      error = _('Nominal tidak valid.');
      return;
    }
    try {
      if (mode === 'target') await updateGoal(g.id, { targetAmount: amount });
      else await addGoalDeposit(g.id, mode === 'withdraw' ? -amount : amount);
      activeId = null;
      error = '';
    } catch (err) {
      fail(err);
    }
  }
  async function remove(g: Goal) {
    if (!confirm(_('Hapus tujuan "{0}" beserta riwayat setorannya?', g.name))) return;
    try {
      await deleteGoal(g.id);
    } catch (err) {
      fail(err);
    }
  }
</script>

<svelte:head>
  <title>{_('Tujuan tabungan')}</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <div>
      <h1>{_('Tujuan tabungan')}</h1>
      <p class="text-sm text-muted">
        {_('Setoran di sini hanya penanda progres dan tidak mengubah saldo dompet.')}
      </p>
    </div>
    <button class="btn btn-primary shrink-0" onclick={() => (formOpen = !formOpen)}>
      <Icon svg={icons.plus} size={18} />{_('Tambah')}<span class="hidden lg:inline">
        {_('tujuan')}
      </span>
    </button>
  </header>

  {#if error}
    <p class="notice notice-error" role="alert">{error}</p>
  {/if}

  {#if formOpen}
    <form onsubmit={save} class="card flex flex-col gap-3 p-4 lg:flex-row lg:items-end lg:p-5">
      <div class="grid flex-1 grid-cols-[4rem_1fr] gap-2">
        <label class="field-label">
          {_('Ikon')}
          <input class="field px-2 text-center" maxlength="4" bind:value={icon} />
        </label>
        <label class="field-label">
          {_('Nama tujuan')}
          <input
            class="field"
            maxlength="60"
            required
            placeholder={_('Liburan, HP baru, dana darurat')}
            bind:value={name}
          />
        </label>
      </div>
      <label class="field-label lg:w-48">
        {_('Target')}
        <input
          class="field num"
          inputmode="decimal"
          autocomplete="off"
          placeholder={_('5jt')}
          required
          {@attach moneyInput()}
          bind:value={targetText}
        />
      </label>
      <button class="btn btn-primary">{_('Simpan')}</button>
    </form>
  {/if}

  <section aria-label={_('Daftar tujuan')}>
    {#if rows.length}
      <div class="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4 xl:grid-cols-3">
        {#each rows as r (r.goal.id)}
          <article class="card flex flex-col gap-3 p-4 lg:p-5">
            <div class="flex items-center justify-between gap-2">
              <p class="min-w-0 truncate font-semibold">
                <span aria-hidden="true">{r.goal.icon}</span>
                {r.goal.name}
              </p>
              {#if r.done}
                <span
                  class="rounded-full bg-income-soft px-2.5 py-0.5 text-xs font-semibold text-income"
                >
                  {_('Tercapai')}
                </span>
              {:else}
                <span class="num text-sm font-semibold text-muted">
                  {Math.round(r.ratio * 100)}%
                </span>
              {/if}
            </div>
            <p class="num text-2xl font-extrabold">
              {formatRupiah(r.saved)}
              <span class="text-sm font-semibold text-muted">
                {_('dari {0}', formatRupiah(r.goal.targetAmount))}
              </span>
            </p>
            <div
              class="track"
              role="progressbar"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow={Math.round(r.ratio * 100)}
              aria-label={_('Progres {0}', r.goal.name)}
            >
              <div
                class="h-full rounded-full {r.done ? 'bg-income' : 'bg-accent-bright'}"
                style="width:{Math.min(100, r.ratio * 100)}%"
              ></div>
            </div>
            {#if !r.done}
              <p class="num -mt-1 text-xs text-muted">
                {_('Kurang {0}', formatRupiah(r.remaining))}
              </p>
            {/if}
            {#if activeId === r.goal.id}
              <form onsubmit={(e) => submit(e, r.goal)} class="flex gap-2">
                <input
                  class="field num flex-1"
                  inputmode="decimal"
                  autocomplete="off"
                  placeholder={mode === 'target'
                    ? _('Target baru')
                    : mode === 'withdraw'
                      ? _('Nominal tarik')
                      : _('Nominal setor')}
                  aria-label={_('Nominal')}
                  {@attach moneyInput()}
                  bind:value={amountText}
                />
                <button class="btn btn-primary">{_('OK')}</button>
              </form>
            {/if}
            <div class="mt-auto flex gap-1 border-t border-line pt-2">
              <button
                class="btn btn-ghost flex-1 px-2"
                onclick={() => openPanel(r.goal.id, 'deposit')}
              >
                {_('Setor')}
              </button>
              <button
                class="btn btn-ghost flex-1 px-2"
                onclick={() => openPanel(r.goal.id, 'withdraw')}
              >
                {_('Tarik')}
              </button>
              <button
                class="btn btn-ghost flex-1 px-2"
                onclick={() => openPanel(r.goal.id, 'target')}
              >
                {_('Target')}
              </button>
              <button
                class="btn btn-ghost btn-icon hover:text-expense"
                aria-label={_('Hapus {0}', r.goal.name)}
                title={_('Hapus')}
                onclick={() => remove(r.goal)}
              >
                <Icon svg={icons.trash} size={18} />
              </button>
            </div>
          </article>
        {/each}
      </div>
    {:else}
      <p class="empty">{_('Belum ada tujuan tabungan.')}</p>
    {/if}
  </section>
</main>
