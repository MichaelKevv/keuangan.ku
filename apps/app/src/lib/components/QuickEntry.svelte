<script lang="ts">
  import { nameOf, t as _ } from '@tl/core';
  import { formatRupiah, isBaseCurrency, limitMessage, parseQuickEntry } from '@tl/core';
  import { db } from '#lib/db';
  import { recentEntries } from '#lib/history';
  import { live } from '#lib/live.svelte';
  import AllowanceEffect from './AllowanceEffect.svelte';
  import Icon from './Icon.svelte';
  import VoiceButton from './VoiceButton.svelte';
  import * as icons from '#lib/icons';
  import { countQuickText, quickTextLeft } from '#lib/plan';

  /** Catat dari teks bebas ("bensin 20rb bca"); dibaca di perangkat, dengan pratinjau sebelum simpan. */
  let {
    onsaved,
    autofocus = false,
    effect = false,
    compact = false,
  }: {
    onsaved?: () => void;
    autofocus?: boolean;
    /** Tampilkan akibatnya terhadap jatah hari ini (di lembar Catat). */
    effect?: boolean;
    /** Satu baris (Hari ini di HP): label dan contoh disembunyikan, pratinjau muncul saat mengetik. */
    compact?: boolean;
  } = $props();

  const wallets = live(
    () => db.wallets.filter((w) => w.deletedAt === null && !w.archived).sortBy('sortOrder'),
    [],
  );
  const categories = live(
    () => db.categories.filter((c) => c.deletedAt === null && !c.archived).toArray(),
    [],
  );
  /** Pilihan pengguna sebelumnya: koreksinya dipakai untuk tebakan berikutnya. */
  const past = live(recentEntries, []);
  const walletName = $derived(new Map(wallets.current.map((w) => [w.id, nameOf(w)])));
  const catName = $derived(
    new Map(categories.current.map((c) => [c.id, `${c.icon} ${nameOf(c)}`])),
  );

  const uid = $props.id();
  let text = $state('');
  let error = $state('');
  /** Jenis yang dipilih sendiri lewat pratinjau; null = ikut tebakan. Berlaku untuk satu catatan. */
  let forced = $state<'income' | 'expense' | null>(null);
  /** Sisa kuota catat cepat hari ini (paket gratis); null = tanpa batas. */
  let left = $state(quickTextLeft());

  const quick = $derived.by(() => {
    const p = parseQuickEntry(
      text,
      wallets.current,
      categories.current,
      forced ?? undefined,
      past.current,
    );
    if (!p) return null;
    const fallback =
      p.kind === 'transfer'
        ? null
        : (categories.current.find((c) => c.kind === p.kind && c.name === 'Lainnya') ?? null);
    return {
      ...p,
      walletId: p.walletId ?? wallets.current[0]?.id ?? '',
      categoryId: p.categoryId ?? fallback?.id ?? null,
    };
  });
  const showEffect = $derived(
    effect &&
      (quick
        ? quick.kind === 'expense' &&
          isBaseCurrency(wallets.current.find((w) => w.id === quick.walletId) ?? {})
        : !compact),
  );
  const hasInfo = $derived(!compact || !!quick || (left !== null && left <= 3));
  let input: HTMLInputElement;
  const OTHER = { expense: 'income', income: 'expense' } as const;
  const KIND_LABEL = {
    expense: _('Pengeluaran'),
    income: _('Pemasukan'),
    transfer: _('Transfer'),
  } as const;

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!quick) {
      error = _('Tulis nominalnya, mis. "bensin 20rb bca".');
      return;
    }
    left = quickTextLeft();
    if (left === 0) {
      error = limitMessage('quickText') + _(' Tetap bisa mencatat lewat tombol Catat.');
      return;
    }
    try {
      // repo (dan skema Zod-nya) dimuat saat menyimpan, tidak ikut JS awal Beranda. Seed ditunggu
      // dulu: saat aplikasi baru dibuka, dompet bawaan bisa belum dibuat (seed juga lazy).
      const { addTransaction, ensureSeed } = await import('#lib/repo');
      await ensureSeed();
      // Daftar dompet (live query) bisa belum termuat: ambil langsung.
      const walletId =
        quick.walletId ||
        (await db.wallets.filter((w) => w.deletedAt === null && !w.archived).sortBy('sortOrder'))[0]
          ?.id ||
        '';
      // Teks "20rb" bermakna Rupiah; dompet mata uang lain dicatat lewat formulir.
      const w = await db.wallets.get(walletId);
      if (w && w.currency !== 'IDR') {
        error = _(
          'Catat cepat hanya untuk dompet Rupiah. Pakai formulir untuk dompet mata uang lain.',
        );
        return;
      }
      await addTransaction({
        kind: quick.kind,
        amount: quick.amount,
        walletId,
        toWalletId: quick.toWalletId,
        categoryId: quick.categoryId,
        note: quick.note,
      });
      countQuickText();
      left = quickTextLeft();
      text = '';
      forced = null;
      error = '';
      // Tutup keyboard HP agar jatah dan daftar yang baru langsung terlihat.
      if (compact) input.blur();
      onsaved?.();
    } catch (err) {
      error = err instanceof Error ? err.message : _('Terjadi kesalahan');
    }
  }
</script>

<form onsubmit={submit} class="flex flex-col gap-2">
  <label for="{uid}-q" class={compact ? 'sr-only' : 'text-sm font-semibold'}>
    {_('Catat cepat')}
  </label>
  <div class="flex gap-2">
    <div class="relative min-w-0 flex-1">
      <!-- svelte-ignore a11y_autofocus -->
      <input
        bind:this={input}
        id="{uid}-q"
        class={['field pr-12', { 'min-h-12': compact }]}
        placeholder={_('bensin 20rb bca')}
        autocomplete="off"
        enterkeyhint="done"
        {autofocus}
        bind:value={text}
        oninput={() => {
          if (!text.trim()) forced = null;
        }}
      />
      <VoiceButton ontext={(t) => (text = t)} onerror={(m) => (error = m)} />
    </div>
    <button class={['btn btn-primary', { 'min-h-12': compact }]}>{_('Catat')}</button>
  </div>
  <p class={['text-xs text-muted', hasInfo ? 'min-h-5' : '-mt-2']} aria-live="polite">
    {#if quick}
      {#if quick.kind === 'transfer'}
        <span class="font-semibold text-fg">{KIND_LABEL.transfer}</span>
      {:else}
        <!-- pointerdown dicegah agar keyboard HP tidak tertutup saat jenisnya diganti. -->
        <button
          type="button"
          class="-my-3 inline-flex min-h-11 items-center gap-1 font-semibold underline decoration-dotted underline-offset-4 {quick.kind ===
          'income'
            ? 'text-income'
            : 'text-expense'}"
          aria-label={_(
            '{0}. Ketuk untuk mengubah ke {1}',
            KIND_LABEL[quick.kind],
            KIND_LABEL[OTHER[quick.kind]],
          )}
          onpointerdown={(e) => e.preventDefault()}
          onclick={() => (forced = quick.kind === 'income' ? 'expense' : 'income')}
        >
          {KIND_LABEL[quick.kind]}
          <Icon svg={icons.repeat} size={13} />
        </button>
      {/if}
      <span class="num font-semibold text-fg">{formatRupiah(quick.amount)}</span>
      {#if quick.kind === 'transfer'}
        · {walletName.get(quick.walletId)} → {walletName.get(quick.toWalletId ?? '')}
      {:else}
        · {quick.categoryId ? catName.get(quick.categoryId) : _('Tanpa kategori')} · {walletName.get(
          quick.walletId,
        )}
      {/if}
      {quick.note ? `· "${quick.note}"` : ''}
    {:else if !compact}
      {_('Contoh: "gaji 5jt", "tf 100rb bca ke tunai"')}
    {/if}
    {#if left !== null && left <= 3}
      <span class="block">{_('Sisa catat cepat hari ini: {0} (paket gratis)', left)}</span>
    {/if}
  </p>
  {#if error}<p class="text-sm text-expense" role="alert">{error}</p>{/if}
  {#if showEffect}<AllowanceEffect amount={quick?.amount ?? null} class="rounded-xl" />{/if}
</form>
