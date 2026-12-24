<script lang="ts">
  import { categoryTree, nameOf } from '@tl/core';
  import type { Category } from '@tl/shared';

  /** Pilihan kategori untuk <select>: subkategori menjorok di bawah induknya. */
  let { categories }: { categories: readonly Category[] } = $props();
</script>

{#each categoryTree(categories) as { item, sub } (item.id)}
  <option value={item.id}>{sub ? '\u2003' : ''}{item.icon} {nameOf(item)}</option>
{/each}
