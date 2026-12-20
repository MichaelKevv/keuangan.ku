<script lang="ts">
  import './layout.css';
  import { onMount } from 'svelte';
  import favicon from '#lib/assets/favicon.svg';
  import type { LayoutProps } from './$types';

  let { children }: LayoutProps = $props();

  onMount(() => {
    // Service worker hanya di produksi (PWA offline). Dev server tidak memakainya.
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* PWA opsional: aplikasi tetap jalan tanpa SW */
      });
    }
  });
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
