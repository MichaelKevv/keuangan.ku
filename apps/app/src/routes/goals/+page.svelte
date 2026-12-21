<script lang="ts">
  import { formatRupiah, goalProgress, parseAmount } from '@tl/core';
  import type { Goal } from '@tl/shared';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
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
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : 'Terjadi kesalahan');

  let formOpen = $state(false);
  let name = $state('');
  let icon = $state('🎯');
  let targetText = $state('');

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const target = parseAmount(targetText);
    if (target === null) {
      error = 'Target tidak valid. Contoh: 5jt, 750rb';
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
      error = 'Nominal tidak valid.';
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
    if (!confirm(`Hapus tujuan "${g.name}" beserta riwayat setorannya?`)) return;
    try {
      await deleteGoal(g.id);
    } catch (err) {
      fail(err);
    }
  }
</script>

<svelte:head>
  <title>Tujuan tabungan</title>
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-md flex-col gap-4 bg-slate-50 p-4 text-slate-900">
  <header class="flex items-center justify-between">
    <h1 class="text-xl font-bold">Tujuan tabungan</h1>
    <button
      class="min-h-11 rounded-lg bg-emerald-600 px-4 font-medium text-white"
      onclick={() => (formOpen = !formOpen)}
    >
      + Tambah
    </button>
  </header>

  <p class="text-xs text-slate-500">
    Setoran di sini hanya penanda progres dan tidak mengubah saldo dompet.
  </p>

  {#if error}
    <p class="rounded-lg bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>
  {/if}

  {#if formOpen}
    <form onsubmit={save} class="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
      <div class="grid grid-cols-[4rem_1fr] gap-2">
        <label class="flex flex-col gap-1 text-sm">
          Ikon
          <input
            class="min-h-11 rounded-lg border border-slate-300 px-2 text-center"
            maxlength="4"
            bind:value={icon}
          />
        </label>
        <label class="flex flex-col gap-1 text-sm">
          Nama tujuan
          <input
            class="min-h-11 rounded-lg border border-slate-300 px-3"
            maxlength="60"
            required
            placeholder="Liburan, HP baru, dana darurat"
            bind:value={name}
          />
        </label>
      </div>
      <label class="flex flex-col gap-1 text-sm">
        Target
        <input
          class="min-h-11 rounded-lg border border-slate-300 px-3"
          inputmode="decimal"
          autocomplete="off"
          placeholder="5jt"
          required
          bind:value={targetText}
        />
      </label>
      <button class="min-h-11 rounded-lg bg-emerald-600 font-semibold text-white">Simpan</button>
    </form>
  {/if}

  <section class="flex flex-col gap-2" aria-label="Daftar tujuan">
    {#each rows as r (r.goal.id)}
      <article class="rounded-xl bg-white p-3 shadow-sm">
        <div class="flex items-center justify-between gap-2">
          <p class="min-w-0 truncate font-medium">{r.goal.icon} {r.goal.name}</p>
          {#if r.done}<span class="text-sm font-semibold text-emerald-700">Tercapai</span>{/if}
        </div>
        <div
          class="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow={Math.round(r.ratio * 100)}
          aria-label="Progres {r.goal.name}"
        >
          <div class="h-full bg-emerald-600" style="width:{Math.min(100, r.ratio * 100)}%"></div>
        </div>
        <p class="mt-1 text-sm">
          {formatRupiah(r.saved)}
          <span class="text-slate-500">dari {formatRupiah(r.goal.targetAmount)}</span>
          {#if !r.done}<span class="text-slate-500">
              · kurang {formatRupiah(r.remaining)}
            </span>{/if}
        </p>
        {#if activeId === r.goal.id}
          <form onsubmit={(e) => submit(e, r.goal)} class="mt-2 flex gap-2">
            <input
              class="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 px-3"
              inputmode="decimal"
              autocomplete="off"
              placeholder={mode === 'target' ? 'Target baru' : 'Nominal'}
              aria-label="Nominal"
              bind:value={amountText}
            />
            <button class="min-h-11 rounded-lg bg-emerald-600 px-4 font-semibold text-white">
              OK
            </button>
          </form>
        {/if}
        <div class="mt-2 grid grid-cols-4 gap-1 text-xs">
          <button
            class="min-h-11 rounded-lg border border-slate-200"
            onclick={() => openPanel(r.goal.id, 'deposit')}
          >
            Setor
          </button>
          <button
            class="min-h-11 rounded-lg border border-slate-200"
            onclick={() => openPanel(r.goal.id, 'withdraw')}
          >
            Tarik
          </button>
          <button
            class="min-h-11 rounded-lg border border-slate-200"
            onclick={() => openPanel(r.goal.id, 'target')}
          >
            Target
          </button>
          <button
            class="min-h-11 rounded-lg border border-rose-200 text-rose-700"
            onclick={() => remove(r.goal)}
          >
            Hapus
          </button>
        </div>
      </article>
    {:else}
      <p class="py-6 text-center text-sm text-slate-500">Belum ada tujuan tabungan.</p>
    {/each}
  </section>
</main>
