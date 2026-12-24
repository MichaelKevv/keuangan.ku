<script lang="ts">
  import { t as _ } from '@tl/core';
  import './layout.css';
  import { onMount, type Component } from 'svelte';
  import favicon from '#lib/assets/favicon.svg';
  import { page } from '$app/state';
  import { settings } from '#lib/settings.svelte';
  import { entry } from '#lib/entry.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import * as icons from '#lib/icons-nav';
  import type { LayoutProps } from './$types';

  let { children }: LayoutProps = $props();

  // Kunci PIN: hanya membaca penanda di localStorage; kode verifikasi dimuat lazy saat terkunci.
  const hasLock = () => {
    try {
      return localStorage.getItem('lock') !== null;
    } catch {
      return false;
    }
  };
  let locked = $state(hasLock());
  let LockScreen = $state<Component<{ onunlock: () => void }> | null>(null);
  $effect(() => {
    if (locked && !LockScreen) {
      void import('#lib/components/LockScreen.svelte').then((m) => (LockScreen = m.default));
    }
  });

  type Item = { href: string; label: string; icon: string };

  /* Web: sidebar dimuat hanya di layar ≥1024px (ruangnya sudah dipesan lewat lg:pl-64). */
  let Sidebar = $state<Component | null>(null);

  /* HP: empat tab + tombol catat di tengah; menu lain lewat Rencana, Dompet, dan Profil. */
  const TABS: Item[] = [
    { href: '/', label: _('Hari ini'), icon: icons.home },
    { href: '/history', label: _('Riwayat'), icon: icons.list },
    { href: '/plan', label: _('Rencana'), icon: icons.target },
    { href: '/wallets', label: _('Dompet'), icon: icons.wallet },
  ];

  /*
   * HP: halaman turunan (bukan tab) memakai app bar dengan tombol kembali dan tanpa tab bawah,
   * seperti pola Material (navigasi bar di halaman utama, toolbar di halaman berikutnya).
   */
  const SUB: Record<string, { title: string; parent: string }> = {
    '/budget': { title: _('Anggaran'), parent: '/plan' },
    '/recurring': { title: _('Tagihan & berulang'), parent: '/plan' },
    '/goals': { title: _('Tujuan tabungan'), parent: '/plan' },
    '/reports': { title: _('Ringkasan'), parent: '/history' },
    '/debts': { title: _('Utang piutang'), parent: '/wallets' },
    '/split': { title: _('Bagi tagihan'), parent: '/wallets' },
    '/profile': { title: _('Profil'), parent: '/' },
    '/categories': { title: _('Kategori'), parent: '/profile' },
    '/import': { title: _('Impor transaksi'), parent: '/profile' },
    '/privacy': { title: _('Kebijakan privasi'), parent: '/profile' },
    '/paid': { title: _('Pembayaran'), parent: '/profile' },
  };
  const sub = $derived(SUB[page.url.pathname.replace(/\/$/, '')] ?? null);
  // Kembali = riwayat bila datang dari dalam aplikasi (posisi gulir terjaga), selain itu ke induk.
  // (Tanpa $app/navigation: modul itu menambah ±14 KB ke JS awal setiap rute.)
  let inApp = false;
  let firstPath = '';
  $effect(() => {
    const path = page.url.pathname;
    if (!firstPath) firstPath = path;
    else if (path !== firstPath) inApp = true;
  });
  function back(e: MouseEvent) {
    if (inApp && history.length > 1) {
      e.preventDefault();
      history.back();
    }
  }

  const isActive = (href: string) =>
    href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);

  // Lembar input dimuat saat pertama dibuka (tidak menambah JS awal).
  const loadSheet = () => import('#lib/components/EntrySheet.svelte');

  function onKey(e: KeyboardEvent) {
    if (locked || (e.key !== 'n' && e.key !== 'N')) return;
    if (e.ctrlKey || e.metaKey || e.altKey || entry.open) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
    e.preventDefault();
    entry.show();
  }

  onMount(() => {
    settings.init();
    const wide = matchMedia('(min-width: 64rem)');
    const loadSidebar = () => {
      if (wide.matches && !Sidebar) {
        void import('#lib/components/Sidebar.svelte').then((m) => (Sidebar = m.default));
      }
    };
    loadSidebar();
    wide.addEventListener('change', loadSidebar);
    // Kunci ulang bila aplikasi disembunyikan lebih dari 30 detik.
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 30_000 && hasLock()) locked = true;
    };
    document.addEventListener('visibilitychange', onVisibility);
    // Sinkronisasi otomatis; tanpa login hanya membaca sesi lalu diam.
    if (import.meta.env.VITE_API_URL) {
      void import('#lib/autosync.svelte').then((m) => m.startSync());
    }
    const native =
      (
        globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }
      ).Capacitor?.isNativePlatform?.() === true;
    if (native) void import('#lib/android').then((m) => m.startAndroid());
    // Hanya di produksi: dev server tidak memakai service worker.
    if (import.meta.env.PROD) {
      void import('#lib/sw').then((m) => m.setupServiceWorker(native));
    }
  });
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
</svelte:head>

<svelte:window onkeydown={onKey} />

{#if locked}
  {#if LockScreen}<LockScreen onunlock={() => (locked = false)} />{/if}
{:else}
  <a
    href="#isi"
    class="sr-only z-50 rounded-lg bg-primary px-4 py-2 font-semibold text-on-primary focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
  >
    {_('Lewati ke isi')}
  </a>

  <!-- Web (≥1024px): sidebar ink -->
  <div class="fixed inset-y-0 left-0 hidden w-64 bg-ink lg:block" aria-hidden="true"></div>
  {#if Sidebar}<Sidebar />{/if}

  <div id="isi" class={['min-h-dvh lg:pl-64', { sub: !!sub }]}>
    {#if sub}
      <header
        class="sticky top-0 z-20 flex items-center gap-1 border-b border-line bg-canvas/95 px-1 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden"
      >
        <a
          href={sub.parent}
          class="btn btn-ghost btn-icon"
          aria-label={_('Kembali')}
          onclick={back}
        >
          <Icon svg={icons.back} size={22} />
        </a>
        <span class="truncate text-lg font-bold" aria-hidden="true">{sub.title}</span>
      </header>
    {/if}
    {@render children()}
  </div>

  <!-- HP (<1024px): tab bawah dengan tombol catat di tengah -->
  <nav
    aria-label={_('Navigasi utama')}
    hidden={!!sub}
    class="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
  >
    <ul class="mx-auto grid max-w-md grid-cols-5">
      {#each TABS as item, i (item.href)}
        {#if i === 2}
          <li class="flex justify-center">
            <button
              class="-mt-5 flex flex-col items-center gap-1 text-[11px] font-semibold text-fg"
              onclick={() => entry.show()}
            >
              <span
                class="flex size-14 items-center justify-center rounded-full bg-primary text-on-primary shadow-[var(--shadow-float)] ring-4 ring-canvas"
              >
                <Icon svg={icons.plus} size={26} />
              </span>
              {_('Catat')}
            </button>
          </li>
        {/if}
        <li>
          <a
            href={item.href}
            aria-current={isActive(item.href) ? 'page' : undefined}
            class="flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold {isActive(
              item.href,
            )
              ? 'text-accent'
              : 'text-muted'}"
          >
            <span class="rounded-full px-4 py-1 {isActive(item.href) ? 'bg-accent-soft' : ''}">
              <Icon svg={item.icon} size={22} />
            </span>
            {item.label}
          </a>
        </li>
      {/each}
    </ul>
  </nav>

  {#if entry.open}
    {#await loadSheet() then m}
      <m.default />
    {/await}
  {/if}
{/if}
