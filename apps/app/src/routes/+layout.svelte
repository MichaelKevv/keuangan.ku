<script lang="ts">
  import './layout.css';
  import { onMount } from 'svelte';
  import favicon from '#lib/assets/favicon.svg';
  import { page } from '$app/state';
  import { settings } from '#lib/settings.svelte';
  import type { LayoutProps } from './$types';

  let { children }: LayoutProps = $props();

  const NAV = [
    { href: '/', label: 'Beranda', icon: '🏠' },
    { href: '/wallets', label: 'Dompet', icon: '👛' },
    { href: '/reports', label: 'Ringkasan', icon: '📊' },
    { href: '/profile', label: 'Profil', icon: '👤' },
  ];
  const isActive = (href: string) =>
    href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);

  onMount(() => {
    settings.init();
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

<div class="pb-20">
  {@render children()}
</div>

<nav
  class="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white"
  aria-label="Navigasi utama"
>
  <ul class="mx-auto flex max-w-md">
    {#each NAV as item (item.href)}
      <li class="flex-1">
        <a
          href={item.href}
          class="flex min-h-14 flex-col items-center justify-center text-xs {isActive(item.href)
            ? 'font-semibold text-emerald-700'
            : 'text-slate-500'}"
          aria-current={isActive(item.href) ? 'page' : undefined}
        >
          <span class="text-lg" aria-hidden="true">{item.icon}</span>
          {item.label}
        </a>
      </li>
    {/each}
  </ul>
</nav>
