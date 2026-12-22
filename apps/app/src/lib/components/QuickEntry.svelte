<script lang="ts">
  import { formatRupiah, limitMessage, parseQuickEntry } from '@tl/core';
  import { db } from '#lib/db';
  import { live } from '#lib/live.svelte';
  import { addTransaction } from '#lib/repo';
  import { countQuickText, quickTextLeft } from '#lib/plan';

  /** Catat dari teks bebas ("bensin 20rb bca"); dibaca di perangkat, dengan pratinjau sebelum simpan. */
  let { onsaved, autofocus = false }: { onsaved?: () => void; autofocus?: boolean } = $props();

  const wallets = live(
    () => db.wallets.filter((w) => w.deletedAt === null && !w.archived).sortBy('sortOrder'),
    [],
  );
  const categories = live(
    () => db.categories.filter((c) => c.deletedAt === null && !c.archived).toArray(),
    [],
  );
  const walletName = $derived(new Map(wallets.current.map((w) => [w.id, w.name])));
  const catName = $derived(new Map(categories.current.map((c) => [c.id, `${c.icon} ${c.name}`])));

  const uid = $props.id();
  let text = $state('');
  let error = $state('');
  /** Sisa kuota catat cepat hari ini (paket gratis); null = tanpa batas. */
  let left = $state(quickTextLeft());

  const quick = $derived.by(() => {
    const p = parseQuickEntry(text, wallets.current, categories.current);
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
  const KIND_LABEL = { expense: 'Pengeluaran', income: 'Pemasukan', transfer: 'Transfer' } as const;

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!quick) {
      error = 'Tulis nominalnya, mis. "bensin 20rb bca".';
      return;
    }
    left = quickTextLeft();
    if (left === 0) {
      error = limitMessage('quickText') + ' Tetap bisa mencatat lewat formulir di bawah.';
      return;
    }
    try {
      // Saat aplikasi baru dibuka, daftar dompet (live query) bisa belum termuat: ambil langsung.
      const walletId =
        quick.walletId ||
        (await db.wallets.filter((w) => w.deletedAt === null && !w.archived).sortBy('sortOrder'))[0]
          ?.id ||
        '';
      // Teks "20rb" bermakna Rupiah; dompet mata uang lain dicatat lewat formulir.
      const w = await db.wallets.get(walletId);
      if (w && w.currency !== 'IDR') {
        error =
          'Catat cepat hanya untuk dompet Rupiah. Pakai formulir untuk dompet mata uang lain.';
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
      error = '';
      onsaved?.();
    } catch (err) {
      error = err instanceof Error ? err.message : 'Terjadi kesalahan';
    }
  }
</script>

<form onsubmit={submit} class="flex flex-col gap-2">
  <label for="{uid}-q" class="text-sm font-semibold">Catat cepat</label>
  <div class="flex gap-2">
    <!-- svelte-ignore a11y_autofocus -->
    <input
      id="{uid}-q"
      class="field"
      placeholder="bensin 20rb bca"
      autocomplete="off"
      enterkeyhint="done"
      {autofocus}
      bind:value={text}
    />
    <button class="btn btn-primary">Catat</button>
  </div>
  <p class="min-h-5 text-xs text-muted" aria-live="polite">
    {#if quick}
      <span
        class="font-semibold {quick.kind === 'income'
          ? 'text-income'
          : quick.kind === 'expense'
            ? 'text-expense'
            : 'text-fg'}"
      >
        {KIND_LABEL[quick.kind]} <span class="num">{formatRupiah(quick.amount)}</span>
      </span>
      {#if quick.kind === 'transfer'}
        · {walletName.get(quick.walletId)} → {walletName.get(quick.toWalletId ?? '')}
      {:else}
        · {quick.categoryId ? catName.get(quick.categoryId) : 'Tanpa kategori'} · {walletName.get(
          quick.walletId,
        )}
      {/if}
      {quick.note ? `· "${quick.note}"` : ''}
    {:else}
      Contoh: "gaji 5jt", "tf 100rb bca ke tunai"
    {/if}
    {#if left !== null && left <= 3}
      <span class="block">Sisa catat cepat hari ini: {left} (paket gratis)</span>
    {/if}
  </p>
  {#if error}<p class="text-sm text-expense" role="alert">{error}</p>{/if}
</form>
