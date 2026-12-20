<script lang="ts">
  import type { Category } from '@tl/shared';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import { addCategory, deleteCategory, updateCategory } from '#lib/manage';

  const categories = live(
    () => db.categories.filter((c) => c.deletedAt === null).sortBy('sortOrder'),
    [],
  );

  const COLORS = [
    '#ef4444',
    '#f97316',
    '#eab308',
    '#22c55e',
    '#0ea5e9',
    '#6366f1',
    '#a855f7',
    '#64748b',
  ];

  let tab = $state<'expense' | 'income'>('expense');
  const shown = $derived(categories.current.filter((c) => c.kind === tab));

  let error = $state('');
  let formOpen = $state(false);
  let editingId = $state<string | null>(null);
  let name = $state('');
  let icon = $state('🏷️');
  let color = $state(COLORS[4]!);

  function startAdd() {
    editingId = null;
    name = '';
    icon = '🏷️';
    color = COLORS[4]!;
    formOpen = true;
    error = '';
  }
  function startEdit(c: Category) {
    editingId = c.id;
    name = c.name;
    icon = c.icon;
    color = c.color;
    formOpen = true;
    error = '';
  }
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : 'Terjadi kesalahan');

  async function save(e: SubmitEvent) {
    e.preventDefault();
    try {
      if (editingId) await updateCategory(editingId, { name, icon, color });
      else await addCategory({ name, kind: tab, icon, color });
      formOpen = false;
      error = '';
    } catch (err) {
      fail(err);
    }
  }
  async function archive(c: Category, value: boolean) {
    try {
      await updateCategory(c.id, { archived: value });
    } catch (err) {
      fail(err);
    }
  }
  async function remove(c: Category) {
    if (!confirm(`Hapus kategori "${c.name}"?`)) return;
    try {
      await deleteCategory(c.id);
      error = '';
    } catch (err) {
      fail(err);
    }
  }
</script>

<svelte:head>
  <title>Kategori</title>
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-md flex-col gap-4 bg-slate-50 p-4 text-slate-900">
  <header class="flex items-center justify-between">
    <h1 class="text-xl font-bold">Kategori</h1>
    <button
      class="min-h-11 rounded-lg bg-emerald-600 px-4 font-medium text-white"
      onclick={startAdd}
    >
      + Tambah
    </button>
  </header>

  <div class="grid grid-cols-2 gap-2" role="group" aria-label="Jenis kategori">
    {#each [['expense', 'Pengeluaran'], ['income', 'Pemasukan']] as const as [k, label] (k)}
      <button
        class="min-h-11 rounded-lg border font-medium {tab === k
          ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
          : 'border-slate-200 bg-white'}"
        aria-pressed={tab === k}
        onclick={() => {
          tab = k;
          formOpen = false;
        }}
      >
        {label}
      </button>
    {/each}
  </div>

  {#if error}
    <p class="rounded-lg bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>
  {/if}

  {#if formOpen}
    <form onsubmit={save} class="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
      <h2 class="font-semibold">{editingId ? 'Ubah kategori' : 'Kategori baru'}</h2>
      <div class="grid grid-cols-[5rem_1fr] gap-2">
        <label class="flex flex-col gap-1 text-sm">
          Ikon
          <input
            class="min-h-11 rounded-lg border border-slate-300 px-2 text-center text-xl"
            maxlength="8"
            required
            bind:value={icon}
          />
        </label>
        <label class="flex flex-col gap-1 text-sm">
          Nama
          <input
            class="min-h-11 rounded-lg border border-slate-300 px-3"
            maxlength="60"
            required
            bind:value={name}
          />
        </label>
      </div>
      <fieldset class="flex flex-wrap gap-2">
        <legend class="mb-1 text-sm">Warna</legend>
        {#each COLORS as c (c)}
          <button
            type="button"
            class="size-11 rounded-full border-2 {color === c
              ? 'border-slate-900'
              : 'border-transparent'}"
            style="background:{c}"
            aria-label="Warna {c}"
            aria-pressed={color === c}
            onclick={() => (color = c)}
          ></button>
        {/each}
      </fieldset>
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

  <section class="flex flex-col gap-2" aria-label="Daftar kategori">
    {#each shown as c (c.id)}
      <article class="rounded-xl bg-white p-3 shadow-sm {c.archived ? 'opacity-60' : ''}">
        <div class="flex items-center gap-3">
          <span
            class="flex size-10 items-center justify-center rounded-full text-xl"
            style="background:{c.color}33"
            aria-hidden="true"
          >
            {c.icon}
          </span>
          <p class="flex-1 font-medium">
            {c.name}{#if c.archived}<span class="ml-2 text-xs text-slate-500">(arsip)</span>{/if}
          </p>
        </div>
        <div class="mt-2 flex gap-2 text-sm">
          <button
            class="min-h-11 flex-1 rounded-lg border border-slate-200"
            onclick={() => startEdit(c)}
          >
            Ubah
          </button>
          <button
            class="min-h-11 flex-1 rounded-lg border border-slate-200"
            onclick={() => archive(c, !c.archived)}
          >
            {c.archived ? 'Pulihkan' : 'Arsipkan'}
          </button>
          <button
            class="min-h-11 flex-1 rounded-lg border border-rose-200 text-rose-700"
            onclick={() => remove(c)}
          >
            Hapus
          </button>
        </div>
      </article>
    {:else}
      <p class="rounded-xl bg-white p-4 text-center text-sm text-slate-500">Belum ada kategori.</p>
    {/each}
  </section>
</main>
