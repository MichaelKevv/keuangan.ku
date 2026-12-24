<script lang="ts">
  import { categoryTree, nameOf, storedName, t as _ } from '@tl/core';
  import type { Category } from '@tl/shared';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons';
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
  const tree = $derived(categoryTree(shown));
  const nameById = (id: string | null) => {
    const c = shown.find((x) => x.id === id);
    return c ? nameOf(c) : '';
  };

  let error = $state('');
  let formOpen = $state(false);
  let editingId = $state<string | null>(null);
  let name = $state('');
  let icon = $state('🏷️');
  let color = $state(COLORS[4]!);
  let parentId = $state('');
  // Satu tingkat saja: kategori yang sudah punya subkategori tidak bisa dijadikan subkategori.
  const parents = $derived(
    shown.some((c) => c.parentId === editingId && editingId !== null)
      ? []
      : tree
          .filter((n) => !n.sub && !n.item.archived && n.item.id !== editingId)
          .map((n) => n.item),
  );

  function startAdd() {
    editingId = null;
    name = '';
    icon = '🏷️';
    color = COLORS[4]!;
    parentId = '';
    formOpen = true;
    error = '';
  }
  function startEdit(c: Category) {
    editingId = c.id;
    name = nameOf(c);
    icon = c.icon;
    color = c.color;
    parentId = tree.some((n) => n.item.id === c.id && n.sub) ? c.parentId! : '';
    formOpen = true;
    error = '';
  }
  const fail = (e: unknown) => (error = e instanceof Error ? e.message : _('Terjadi kesalahan'));

  async function save(e: SubmitEvent) {
    e.preventDefault();
    try {
      if (editingId) {
        const cur = categories.current.find((c) => c.id === editingId);
        await updateCategory(editingId, {
          name: cur ? storedName(cur, name) : name,
          icon,
          color,
          parentId: parentId || null,
        });
      } else await addCategory({ name, kind: tab, icon, color, parentId: parentId || null });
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
    if (!confirm(_('Hapus kategori "{0}"?', nameOf(c)))) return;
    try {
      await deleteCategory(c.id);
      error = '';
    } catch (err) {
      fail(err);
    }
  }
</script>

<svelte:head>
  <title>{_('Kategori')}</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <h1>{_('Kategori')}</h1>
    <button class="btn btn-primary" onclick={startAdd}>
      <Icon svg={icons.plus} size={18} />{_('Tambah kategori')}
    </button>
  </header>

  <div class="seg lg:w-80" role="group" aria-label={_('Jenis kategori')}>
    {#each [['expense', _('Pengeluaran')], ['income', _('Pemasukan')]] as const as [k, label] (k)}
      <button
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
    <p class="notice notice-error" role="alert">{error}</p>
  {/if}

  <div
    class="grid grid-cols-1 gap-4 lg:items-start lg:gap-8 {formOpen
      ? 'lg:grid-cols-[minmax(0,1fr)_22rem]'
      : ''}"
  >
    {#if formOpen}
      <form
        onsubmit={save}
        class="card flex flex-col gap-3 p-4 lg:sticky lg:top-10 lg:order-last lg:p-5"
      >
        <h2 class="section-title">{editingId ? _('Ubah kategori') : _('Kategori baru')}</h2>
        <div class="grid grid-cols-[5rem_1fr] gap-2">
          <label class="field-label">
            {_('Ikon')}
            <input
              class="field px-2 text-center text-xl"
              maxlength="8"
              required
              bind:value={icon}
            />
          </label>
          <label class="field-label">
            {_('Nama')}
            <input class="field" maxlength="60" required bind:value={name} />
          </label>
        </div>
        {#if parents.length}
          <label class="field-label">
            {_('Bagian dari')}
            <select class="field" bind:value={parentId}>
              <option value="">{_('Kategori utama')}</option>
              {#each parents as p (p.id)}<option value={p.id}>{p.icon} {nameOf(p)}</option>{/each}
            </select>
          </label>
        {/if}
        <fieldset class="flex flex-wrap gap-2">
          <legend class="mb-1.5 text-[0.8125rem] font-semibold text-muted">{_('Warna')}</legend>
          {#each COLORS as c (c)}
            <button
              type="button"
              class="size-11 rounded-full border-2 {color === c
                ? 'border-fg'
                : 'border-transparent'}"
              style="background:{c}"
              aria-label={_('Warna {0}', c)}
              aria-pressed={color === c}
              onclick={() => (color = c)}
            ></button>
          {/each}
        </fieldset>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" class="btn btn-secondary" onclick={() => (formOpen = false)}>
            {_('Batal')}
          </button>
          <button class="btn btn-primary">{_('Simpan')}</button>
        </div>
      </form>
    {/if}

    <section aria-label={_('Daftar kategori')}>
      {#if shown.length}
        <ul
          class="card divide-y divide-line lg:grid lg:gap-3 lg:divide-y-0 lg:border-0 lg:bg-transparent lg:shadow-none {formOpen
            ? '2xl:grid-cols-2'
            : 'lg:grid-cols-2 xl:grid-cols-3'}"
        >
          {#each tree as { item: c, sub } (c.id)}
            <li
              class="flex items-center gap-3 p-3 {sub
                ? 'pl-9 lg:pl-3'
                : ''} lg:rounded-xl lg:border lg:border-line lg:bg-surface lg:shadow-[var(--shadow)] {c.archived
                ? 'opacity-60'
                : ''}"
            >
              <span
                class="flex size-10 shrink-0 items-center justify-center rounded-full text-xl"
                style="background:color-mix(in srgb, {c.color} 20%, transparent)"
                aria-hidden="true"
              >
                {c.icon}
              </span>
              <p class="min-w-0 flex-1 truncate font-semibold">
                {#if sub}<span class="block truncate text-xs font-normal text-muted">
                    {nameById(c.parentId)}
                  </span>{/if}{nameOf(c)}{#if c.archived}<span
                    class="ml-2 text-xs font-normal text-muted"
                  >
                    {_('(arsip)')}
                  </span>{/if}
              </p>
              <div class="flex shrink-0">
                <button
                  class="btn btn-ghost btn-icon"
                  aria-label={_('Ubah {0}', nameOf(c))}
                  title={_('Ubah')}
                  onclick={() => startEdit(c)}
                >
                  <Icon svg={icons.pencil} size={18} />
                </button>
                <button
                  class="btn btn-ghost btn-icon"
                  aria-label="{c.archived ? _('Pulihkan') : _('Arsipkan')} {nameOf(c)}"
                  title={c.archived ? _('Pulihkan') : _('Arsipkan')}
                  onclick={() => archive(c, !c.archived)}
                >
                  <Icon svg={icons.archive} size={18} />
                </button>
                <button
                  class="btn btn-ghost btn-icon hover:text-expense"
                  aria-label={_('Hapus {0}', nameOf(c))}
                  title={_('Hapus')}
                  onclick={() => remove(c)}
                >
                  <Icon svg={icons.trash} size={18} />
                </button>
              </div>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="empty">{_('Belum ada kategori.')}</p>
      {/if}
    </section>
  </div>
</main>
