<script lang="ts">
  import { t as _ } from '@tl/core';
  import { BRAND } from '@tl/shared/brand';
  import { page } from '$app/state';
  import { account, needsAttention } from '#lib/account.svelte';
  import { entry } from '#lib/entry.svelte';
  import Icon from './Icon.svelte';
  import * as icons from '#lib/icons';

  /**
   * Sidebar web (≥1024px). Dimuat terpisah oleh +layout.svelte hanya di layar lebar,
   * sehingga HP (target anggaran JS 100 KB) tidak ikut mengunduhnya.
   */
  type Item = { href: string; label: string; icon: string };
  const GROUPS: { label: string; items: Item[] }[] = [
    {
      label: _('Ikhtisar'),
      items: [
        { href: '/', label: _('Hari ini'), icon: icons.home },
        { href: '/history', label: _('Riwayat'), icon: icons.list },
        { href: '/reports', label: _('Ringkasan'), icon: icons.chart },
      ],
    },
    {
      label: _('Rencana'),
      items: [
        { href: '/budget', label: _('Anggaran'), icon: icons.target },
        { href: '/recurring', label: _('Tagihan & berulang'), icon: icons.repeat },
        { href: '/goals', label: _('Tujuan tabungan'), icon: icons.piggy },
      ],
    },
    {
      label: _('Uang'),
      items: [
        { href: '/wallets', label: _('Dompet'), icon: icons.wallet },
        { href: '/debts', label: _('Utang piutang'), icon: icons.people },
      ],
    },
    {
      label: _('Pengaturan'),
      items: [
        { href: '/categories', label: _('Kategori'), icon: icons.tag },
        { href: '/profile', label: _('Profil'), icon: icons.user },
      ],
    },
  ];

  const isActive = (href: string) =>
    href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);
</script>

<aside
  class="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-white/5 bg-ink text-white lg:flex"
>
  <div class="px-6 pt-7 pb-5">
    <a href="/" class="flex items-center gap-2 text-xl font-extrabold tracking-tight">
      <svg
        viewBox="18 15 36 42"
        class="h-7 w-6"
        fill="none"
        stroke-width="9"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <path stroke="#2e9bff" d="M36 36h4.8a7.7 7.7 0 0 1 0 15.4H23.5" />
        <path stroke="#fff" d="M48.5 20.6H31.2a7.7 7.7 0 0 0 0 15.4H36" />
      </svg>
      {BRAND.name}
    </a>
    <p class="mt-0.5 text-xs text-white/60">{_('oleh {0}', BRAND.owner)}</p>
  </div>
  <div class="px-4">
    <button
      class="btn w-full justify-between bg-sky text-ink hover:bg-[#5cb2ff]"
      onclick={() => entry.show()}
    >
      <span class="flex items-center gap-2">
        <Icon svg={icons.plus} size={18} />{_('Catat transaksi')}
      </span>
      <kbd
        class="rounded border border-ink/25 px-1.5 text-xs font-semibold"
        title={_('Pintasan: N')}
      >
        {_('N')}
      </kbd>
    </button>
  </div>
  <nav aria-label={_('Navigasi utama')} class="mt-4 flex-1 overflow-y-auto px-3 pb-4">
    {#each GROUPS as g (g.label)}
      <p class="px-3 pt-4 pb-1.5 text-xs font-medium text-white/50">{g.label}</p>
      <ul class="flex flex-col gap-0.5">
        {#each g.items as item (item.href)}
          <li>
            <a
              href={item.href}
              aria-current={isActive(item.href) ? 'page' : undefined}
              class="relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors {isActive(
                item.href,
              )
                ? 'bg-white/10 text-white'
                : 'text-white/70 hover:bg-white/5 hover:text-white'}"
            >
              {#if isActive(item.href)}<span
                  class="absolute top-2.5 bottom-2.5 left-0 w-0.5 rounded-full bg-sky"
                  aria-hidden="true"
                ></span>{/if}
              <Icon svg={item.icon} size={19} class={isActive(item.href) ? 'text-sky' : ''} />
              {item.label}
            </a>
          </li>
        {/each}
      </ul>
    {/each}
  </nav>
  <p class="border-t border-white/10 px-6 py-4 text-xs text-white/55">
    {#if needsAttention()}
      <a href="/profile" class="font-semibold text-white underline">
        {_('Sinkronisasi bermasalah. Buka Profil.')}
      </a>
    {:else if account.session}
      {account.busy ? _('Menyinkronkan…') : _('Tersinkron otomatis dengan akun Anda.')}
    {:else}
      {_('Data tersimpan di perangkat ini, tetap jalan tanpa internet.')}
    {/if}
  </p>
</aside>
