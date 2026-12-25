<script lang="ts">
  import { nameOf, t as _ } from '@tl/core';
  import {
    BASE_CURRENCY,
    dayKey,
    evalMoneyExpr,
    formatMoney,
    hasOperator,
    minorDigits,
    moveToDay,
    parseQuickEntry,
    pressDigits,
    type ReceiptGuess,
  } from '@tl/core';
  import { db } from '#lib/db';
  import { recentEntries } from '#lib/history';
  import { live } from '#lib/live.svelte';
  import { addTransaction } from '#lib/repo';
  import AllowanceEffect from './AllowanceEffect.svelte';
  import Icon from './Icon.svelte';
  import PhotoField from './PhotoField.svelte';
  import { moneyInput } from '#lib/moneyinput';
  import * as icons from '#lib/icons';

  /**
   * Catat dengan keypad kalkulator: nominal dulu, lalu satu ketukan kategori, lalu Simpan.
   * Dompet & kategori terakhir dipilih otomatis; kategori diurutkan dari yang paling sering dipakai.
   */
  let { onsaved }: { onsaved?: () => void } = $props();

  type Kind = 'expense' | 'income' | 'transfer';
  type Last = { wallet?: string; expense?: string; income?: string };
  const LAST_KEY = 'entry.last';
  const readLast = (): Last => {
    try {
      return JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}') as Last;
    } catch {
      return {};
    }
  };
  const last = readLast();

  const wallets = live(
    () => db.wallets.filter((w) => w.deletedAt === null && !w.archived).sortBy('sortOrder'),
    [],
  );
  const categories = live(
    () => db.categories.filter((c) => c.deletedAt === null && !c.archived).sortBy('sortOrder'),
    [],
  );
  const since = Date.now() - 90 * 86_400_000;
  /** Frekuensi pemakaian kategori 90 hari terakhir. */
  const usage = live(async () => {
    const m = new Map<string, number>();
    await db.transactions
      .filter((t) => t.deletedAt === null && t.occurredAt >= since && t.categoryId !== null)
      .each((t) => m.set(t.categoryId ?? '', (m.get(t.categoryId ?? '') ?? 0) + 1));
    return m;
  }, new Map<string, number>());

  let kind = $state<Kind>('expense');
  let expr = $state('');
  let categoryId = $state<string | null>(null);
  let walletId = $state(last.wallet ?? '');
  let toWalletId = $state('');
  let note = $state('');
  let photo = $state<Blob | null>(null);
  const today = dayKey(Date.now());
  let day = $state(today);
  let error = $state('');
  let saving = $state(false);

  const activeWallet = $derived(
    wallets.current.find((w) => w.id === walletId) ?? wallets.current[0],
  );
  const currency = $derived(activeWallet?.currency ?? BASE_CURRENCY);
  const decimals = $derived(currency === BASE_CURRENCY ? 0 : minorDigits(currency));
  const destWallets = $derived(
    wallets.current.filter((w) => w.id !== activeWallet?.id && w.currency === currency),
  );
  const activeTo = $derived(destWallets.find((w) => w.id === toWalletId) ?? destWallets[0]);
  const amount = $derived(evalMoneyExpr(expr, currency));

  const ordered = $derived.by(() => {
    if (kind === 'transfer') return [];
    const u = usage.current;
    return categories.current
      .filter((c) => c.kind === kind)
      .map((c, i) => ({ c, i, n: u.get(c.id) ?? 0 }))
      .sort((a, b) => b.n - a.n || a.i - b.i)
      .map((x) => x.c);
  });
  const activeCategory = $derived.by(() => {
    if (kind === 'transfer') return undefined;
    const want = categoryId ?? last[kind];
    return ordered.find((c) => c.id === want) ?? ordered[0];
  });

  function press(key: string) {
    error = '';
    if (key === 'del') expr = decimals ? expr.slice(0, -1) : pressDigits(expr, null);
    else if (key === '+' || key === '-') {
      if (expr === '') return;
      expr = /[+-]$/.test(expr) ? expr.slice(0, -1) + key : expr + key;
    } else if (key === ',') {
      const term = expr.split(/[+-]/).at(-1) ?? '';
      if (!term.includes(',')) expr += term === '' ? '0,' : ',';
    } else if (expr.length < 32) expr = decimals ? expr + key : pressDigits(expr, key);
  }

  /**
   * Isi dari struk; yang sudah diketik pengguna tidak ditimpa. Catatan sengaja dibiarkan kosong: nama
   * toko sering terbaca tidak jelas, jadi hanya dipakai menebak kategori.
   */
  async function fillFrom(g: ReceiptGuess) {
    if (expr === '' && g.total !== null && currency === BASE_CURRENCY) {
      expr = pressDigits('', String(g.total));
    }
    if (g.date && g.date <= today && day === today) day = g.date;
    if (kind !== 'expense' || !g.merchant || categoryId) return;
    const past = await recentEntries();
    categoryId =
      parseQuickEntry(`${g.merchant} 1000`, [], categories.current, 'expense', past)?.categoryId ??
      null;
  }

  function setKind(k: Kind) {
    kind = k;
    categoryId = null;
  }

  function remember() {
    const next: Last = { ...readLast(), wallet: activeWallet?.id };
    if (kind !== 'transfer' && activeCategory) next[kind] = activeCategory.id;
    try {
      localStorage.setItem(LAST_KEY, JSON.stringify(next));
    } catch {
      /* penyimpanan penuh/diblokir: tetap lanjut */
    }
  }

  async function save(e?: SubmitEvent) {
    e?.preventDefault();
    if (saving) return;
    if (amount === null) {
      error = _('Isi nominalnya dulu.');
      return;
    }
    if (!activeWallet) {
      error = _('Belum ada dompet.');
      return;
    }
    if (kind === 'transfer' && !activeTo) {
      error = _('Perlu dompet tujuan dengan mata uang yang sama.');
      return;
    }
    saving = true;
    try {
      const tx = await addTransaction({
        kind,
        amount,
        walletId: activeWallet.id,
        toWalletId: kind === 'transfer' ? (activeTo?.id ?? null) : null,
        categoryId: kind === 'transfer' ? null : (activeCategory?.id ?? null),
        note,
        occurredAt: day === today ? Date.now() : moveToDay(Date.now(), day),
      });
      if (photo) await (await import('#lib/photos')).savePhoto(tx.id, photo);
      remember();
      expr = '';
      photo = null;
      note = '';
      onsaved?.();
    } catch (err) {
      error = err instanceof Error ? err.message : _('Terjadi kesalahan');
    } finally {
      saving = false;
    }
  }

  const KINDS: { value: Kind; label: string }[] = [
    { value: 'expense', label: _('Keluar') },
    { value: 'income', label: _('Masuk') },
    { value: 'transfer', label: _('Transfer') },
  ];
  const KEYS = ['7', '8', '9', 'del', '4', '5', '6', '+', '1', '2', '3', '-'];
  const tone = $derived(
    kind === 'income' ? 'text-income' : kind === 'expense' ? 'text-expense' : 'text-fg',
  );
</script>

<form class="flex flex-col gap-3" onsubmit={save}>
  <div class="seg" role="group" aria-label={_('Jenis transaksi')}>
    {#each KINDS as k (k.value)}
      <button
        type="button"
        data-tone={k.value === 'transfer' ? undefined : k.value}
        aria-pressed={kind === k.value}
        onclick={() => setKind(k.value)}
      >
        {k.label}
      </button>
    {/each}
  </div>

  <!-- Nominal: keypad di layar sentuh (keyboard sistem tidak muncul), ketik biasa di desktop. -->
  <div class="overflow-hidden rounded-xl bg-surface-2">
    <label class="flex items-baseline gap-2 px-4 pt-3 pb-2">
      <span class="text-sm font-semibold text-muted">
        {currency === BASE_CURRENCY ? 'Rp' : currency}
      </span>
      <span class="sr-only">{_('Nominal')}</span>
      <!-- svelte-ignore a11y_autofocus -->
      <input
        autofocus
        class="num w-full min-w-0 bg-transparent text-[2rem] leading-tight font-extrabold outline-none {tone}"
        inputmode="none"
        autocomplete="off"
        placeholder="0"
        aria-describedby="amount-result"
        {@attach moneyInput(currency)}
        bind:value={expr}
        oninput={() => (error = '')}
      />
    </label>
    <p id="amount-result" class="num px-4 text-sm text-muted not-empty:pb-2.5" aria-live="polite">
      {#if amount !== null && hasOperator(expr)}= {formatMoney(amount, currency)}
      {:else if amount !== null}{#if formatMoney(amount, currency) !== `Rp ${expr}`}{formatMoney(
            amount,
            currency,
          )}{/if}
      {:else if expr}{_('Nominal belum valid')}{/if}
    </p>
    {#if kind === 'expense' && currency === BASE_CURRENCY && day === today}
      <AllowanceEffect {amount} />
    {/if}
  </div>

  {#if kind === 'transfer'}
    <div class="flex flex-col gap-2">
      <p class="text-xs font-semibold text-muted">{_('Dari')}</p>
      <div class="chips" role="radiogroup" aria-label={_('Dompet asal')}>
        {#each wallets.current as w (w.id)}
          <button
            type="button"
            role="radio"
            aria-checked={activeWallet?.id === w.id}
            onclick={() => (walletId = w.id)}
          >
            {nameOf(w)}
          </button>
        {/each}
      </div>
      <p class="text-xs font-semibold text-muted">{_('Ke')}</p>
      <div class="chips" role="radiogroup" aria-label={_('Dompet tujuan')}>
        {#each destWallets as w (w.id)}
          <button
            type="button"
            role="radio"
            aria-checked={activeTo?.id === w.id}
            onclick={() => (toWalletId = w.id)}
          >
            {nameOf(w)}
          </button>
        {:else}
          <span class="text-sm text-muted">
            {_('Belum ada dompet lain dengan mata uang sama.')}
          </span>
        {/each}
      </div>
    </div>
  {:else}
    <div class="cats" role="radiogroup" aria-label={_('Kategori')}>
      {#each ordered as c (c.id)}
        <button
          type="button"
          role="radio"
          aria-checked={activeCategory?.id === c.id}
          onclick={() => (categoryId = c.id)}
        >
          <span
            class="flex size-10 items-center justify-center rounded-full text-lg"
            style="background:color-mix(in srgb, {c.color} 20%, transparent)"
            aria-hidden="true"
          >
            {c.icon}
          </span>
          <span class="w-full truncate text-center text-[11px] font-semibold">{nameOf(c)}</span>
        </button>
      {/each}
    </div>
    <div class="chips" role="radiogroup" aria-label={_('Dompet')}>
      {#each wallets.current as w (w.id)}
        <button
          type="button"
          role="radio"
          aria-checked={activeWallet?.id === w.id}
          onclick={() => (walletId = w.id)}
        >
          {nameOf(w)}
        </button>
      {/each}
    </div>
  {/if}

  <div class="flex gap-2">
    <input
      class="field min-w-0 flex-1"
      placeholder={_('Catatan (opsional)')}
      aria-label={_('Catatan')}
      maxlength="500"
      bind:value={note}
    />
    <input
      type="date"
      class="field w-[9.5rem] shrink-0 px-2 text-sm"
      aria-label={_('Tanggal')}
      max={today}
      value={day}
      onchange={(e) => (day = e.currentTarget.value || today)}
    />
  </div>

  {#if kind !== 'transfer'}<PhotoField bind:photo onguess={fillFrom} />{/if}

  {#if error}<p class="text-sm text-expense" role="alert">{error}</p>{/if}

  <div class="pad" aria-label={_('Keypad nominal')} role="group">
    {#each KEYS as k (k)}
      <button
        type="button"
        class={k === 'del' || k === '+' || k === '-' ? 'op' : ''}
        aria-label={k === 'del'
          ? _('Hapus angka')
          : k === '+'
            ? _('Tambah')
            : k === '-'
              ? _('Kurang')
              : k}
        onclick={() => press(k)}
      >
        {#if k === 'del'}<Icon
            svg={icons.backspace}
            size={22}
          />{:else if k === '-'}−{:else}{k}{/if}
      </button>
    {/each}
    <button type="button" onclick={() => press(decimals ? ',' : '000')}>
      {decimals ? ',' : '000'}
    </button>
    <button type="button" onclick={() => press('0')}>0</button>
    <button type="button" onclick={() => press('00')}>00</button>
    <button type="submit" class="ok" disabled={saving}>{_('Simpan')}</button>
  </div>
  <button type="submit" class="save-fine btn btn-primary min-h-12 text-base" disabled={saving}>
    {_('Simpan')}
  </button>
</form>

<style>
  .chips {
    display: flex;
    gap: 0.5rem;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .chips button {
    min-height: 2.75rem;
    flex-shrink: 0;
    border-radius: 999px;
    border: 1px solid var(--line-strong);
    padding: 0 0.875rem;
    font-size: 0.875rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .chips button[aria-checked='true'] {
    border-color: var(--primary);
    background: var(--primary);
    color: var(--on-primary);
  }
  .cats {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 4.25rem;
    gap: 0.25rem;
    overflow-x: auto;
    scrollbar-width: none;
    padding-bottom: 0.125rem;
  }
  .cats button {
    display: flex;
    min-height: 4.5rem;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
    border-radius: 0.75rem;
    border: 2px solid transparent;
    padding: 0.375rem 0.125rem;
  }
  .cats button[aria-checked='true'] {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .pad {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.375rem;
  }
  /* Layar pendek: isi di atasnya yang digulir, keypad dan Simpan tetap di tempat. Saat keyboard
     sistem terbuka (layar < 30rem) keypad ikut tergulir agar kolom catatan tidak tertutup. */
  @media (min-height: 30rem) {
    .pad {
      --sheet-end: max(1rem, env(safe-area-inset-bottom));
      position: sticky;
      bottom: 0;
      margin-bottom: calc(-1 * var(--sheet-end));
      padding-bottom: var(--sheet-end);
      background: var(--surface);
      box-shadow: 0 -8px 10px var(--surface);
    }
    form :is(.chips, .cats) button,
    form :global(.field) {
      scroll-margin-bottom: 17rem;
    }
  }
  .pad button {
    display: flex;
    min-height: 3.25rem;
    align-items: center;
    justify-content: center;
    border-radius: 0.75rem;
    background: var(--surface-2);
    font-size: 1.375rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    touch-action: manipulation;
    user-select: none;
  }
  .pad button:active {
    background: var(--line-strong);
  }
  .pad .op {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .pad .ok {
    background: var(--primary);
    color: var(--on-primary);
    font-size: 1rem;
  }
  .save-fine {
    display: none;
  }
  /* Mouse + keyboard (desktop): ketik langsung, keypad disembunyikan. */
  @media (hover: hover) and (pointer: fine) {
    .pad {
      display: none;
    }
    .save-fine {
      display: inline-flex;
    }
  }
</style>
