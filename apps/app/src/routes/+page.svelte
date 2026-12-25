<script lang="ts">
  import { onMount, type Component } from 'svelte';
  import { BRAND } from '@tl/shared/brand';
  import type { Budget, Recurring, Transaction } from '@tl/shared';
  import {
    dailyAllowance,
    dateLocale,
    dayKey,
    groupByDay,
    isBaseCurrency,
    periodOf,
    t as _,
    upcomingBills,
  } from '@tl/core';
  import { needsAttention } from '#lib/account.svelte';
  import { db } from '#lib/db';
  import { loadDebtMoves } from '#lib/debtmoves';
  import { live } from '#lib/live.svelte';
  import { settings } from '#lib/settings.svelte';
  import BudgetSetup from '#lib/components/BudgetSetup.svelte';
  import DailyHero from '#lib/components/DailyHero.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import TransactionDays from '#lib/components/TransactionDays.svelte';
  import UpcomingBills from '#lib/components/UpcomingBills.svelte';
  import * as icons from '#lib/icons';

  // HP: kolom cepat satu baris di bawah jatah. Web: kolom cepat dan formulir rinci di sisi kanan.
  const wide = matchMedia('(min-width: 64rem)').matches;
  let QuickEntry = $state<Component<{ compact?: boolean; effect?: boolean }> | null>(null);
  let EntryForm = $state<Component | null>(null);
  /** APK: rilis baru. iPhone di browser: cara memasang. */
  let Notice = $state<Component | null>(null);

  const wallets = live(() => db.wallets.filter((w) => w.deletedAt === null).toArray(), []);
  const categories = live(() => db.categories.filter((c) => c.deletedAt === null).toArray(), []);
  // null = belum terbaca, agar isian anggaran tidak sempat muncul sebelum datanya ada.
  const txs = live<Transaction[] | null>(
    () => db.transactions.filter((t) => t.deletedAt === null).toArray(),
    null,
  );
  const moves = live(loadDebtMoves, []);
  const budgets = live<Budget[] | null>(
    () => db.budgets.filter((b) => b.deletedAt === null && b.categoryId === null).toArray(),
    null,
  );
  // Termasuk yang sudah dihapus: pembayarannya tetap perlu dikenali (lihat dailyAllowance).
  const recurrings = live<Recurring[] | null>(() => db.recurrings.toArray(), null);

  let now = $state(Date.now());
  const sd = $derived(settings.startDay);
  const month = $derived(periodOf(now, sd));

  const todayText = $derived(
    new Intl.DateTimeFormat(dateLocale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'Asia/Jakarta',
    }).format(now),
  );

  const ready = $derived(!!(txs.current && budgets.current && recurrings.current));
  const currency = $derived(new Map(wallets.current.map((w) => [w.id, w.currency])));
  const currencyOf = (id: string) => currency.get(id);
  const allowance = (limit: number) =>
    dailyAllowance(limit, txs.current ?? [], recurrings.current ?? [], currencyOf, now, sd);

  const budget = $derived(budgets.current?.find((b) => b.month === month));
  const daily = $derived(budget ? allowance(budget.limit) : null);
  const lastLimit = $derived(
    (budgets.current ?? [])
      .filter((b) => b.month < month)
      .sort((a, b) => b.month.localeCompare(a.month))[0]?.limit ?? null,
  );
  const bills = $derived(upcomingBills(recurrings.current ?? [], txs.current ?? [], now, sd));
  const reserved = $derived(
    !!daily &&
      daily.remaining >= 0 &&
      bills.every((b) => isBaseCurrency({ currency: currencyOf(b.item.walletId) })),
  );

  /** Hanya hari ini dan kemarin; selebihnya di Riwayat. */
  const groups = $derived.by(() => {
    const days = [dayKey(now), dayKey(now - 86_400_000)];
    return groupByDay(
      [...(txs.current ?? []), ...moves.current]
        .filter((t) => days.includes(dayKey(t.occurredAt)))
        .sort((a, b) => b.occurredAt - a.occurredAt),
    );
  });
  const emptyToday = $derived(groups[0]?.day !== dayKey(now));

  onMount(() => {
    void import('#lib/components/QuickEntry.svelte').then((m) => (QuickEntry = m.default));
    if (wide) {
      void import('#lib/components/EntryForm.svelte').then((m) => (EntryForm = m.default));
    }
    // Seed dulu, lalu buat transaksi otomatis (gaji/cicilan) yang sudah jatuh tempo.
    // repo dimuat lazy: skema Zod-nya (±24 KB) tidak ikut JS awal halaman ini.
    void import('#lib/repo')
      .then((m) => m.ensureSeed())
      .then(() => import('#lib/recurring'))
      .then((m) => m.runDueRecurring());
    // Status premium untuk batas paket gratis (lazy: tidak menambah JS awal).
    void import('#lib/billing').then((m) => m.refreshPlan());
    const native =
      (
        globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }
      ).Capacitor?.isNativePlatform?.() === true;
    if (native && import.meta.env.VITE_STORE !== 'play') {
      void import('#lib/components/UpdateNotice.svelte').then((m) => (Notice = m.default));
    } else if (
      /iPhone|iPad/.test(navigator.userAgent) &&
      !matchMedia('(display-mode: standalone)').matches
    ) {
      void import('#lib/components/InstallHint.svelte').then((m) => (Notice = m.default));
    }
    // Aplikasi yang dibuka lagi keesokan harinya harus menghitung jatah hari yang baru.
    const refresh = () => {
      if (!document.hidden) now = Date.now();
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  });
</script>

<svelte:head>
  <title>{BRAND.fullName}</title>
</svelte:head>

<main class="page">
  <header class="page-head">
    <h1 class="first-letter:uppercase">{todayText}</h1>
    <a
      href="/profile"
      class="relative flex size-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-muted lg:hidden"
      aria-label={needsAttention() ? _('Profil: sinkronisasi bermasalah') : _('Profil')}
    >
      <Icon svg={icons.user} />
      {#if needsAttention()}
        <span
          class="absolute top-0 right-0 size-3 rounded-full border-2 border-canvas bg-expense"
          aria-hidden="true"
        ></span>
      {/if}
    </a>
  </header>

  {#if Notice}<Notice />{/if}

  <div
    class="grid grid-cols-1 gap-4.5 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start lg:gap-x-8"
  >
    <div class="flex flex-col gap-4.5 lg:order-last lg:gap-6">
      {#if !ready}
        <div class="hero h-56" aria-hidden="true"></div>
      {:else if daily}
        <DailyHero {daily} />
      {:else}
        <BudgetSetup {month} startDay={sd} {lastLimit} preview={allowance} />
      {/if}

      <div class="min-h-12 lg:hidden">
        {#if QuickEntry && !wide}<QuickEntry compact effect />{/if}
      </div>

      <section class="card hidden flex-col gap-4 p-5 lg:flex" aria-label={_('Catat transaksi')}>
        <h2 class="text-base font-bold">{_('Catat transaksi')}</h2>
        <div class="min-h-[6.5rem]">
          {#if QuickEntry && wide}<QuickEntry />{/if}
        </div>
        <div class="border-t border-line pt-4">
          {#if EntryForm}<EntryForm />{/if}
        </div>
      </section>
    </div>

    <div class="flex min-w-0 flex-col gap-4.5 lg:gap-6">
      {#if bills.length}<UpcomingBills {bills} {currencyOf} {reserved} />{/if}

      {#if txs.current && emptyToday}
        <section class="flex flex-col gap-2" aria-labelledby="today-title">
          <h2 id="today-title" class="section-title px-0.5">{_('Hari ini')}</h2>
          <div class="card px-4 py-5 text-sm">
            <p class="font-semibold">{_('Belum ada catatan hari ini')}</p>
            {#if !groups.length}
              <p class="mt-1 text-muted lg:hidden">
                {_('Tulis belanja pertama di kolom di atas, seperti mengirim pesan.')}
              </p>
            {/if}
          </div>
        </section>
      {/if}
      <TransactionDays {groups} wallets={wallets.current} categories={categories.current} {now} />

      {#if txs.current?.length}
        <a
          href="/history"
          class="flex min-h-11 items-center justify-center text-sm font-semibold text-accent"
        >
          {_('Lihat semua di Riwayat')}
        </a>
      {/if}
    </div>
  </div>
</main>
