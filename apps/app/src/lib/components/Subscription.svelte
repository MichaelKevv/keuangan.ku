<script lang="ts">
  import { t as _, formatRupiah } from '@tl/core';
  import { account } from '#lib/account.svelte';
  import {
    billingLabel,
    paymentStarted,
    planLabel,
    startCheckout,
    webCheckoutAllowed,
    type BillingStatus,
  } from '#lib/billing';
  import { openExternal } from '#lib/native';

  let { billing }: { billing: BillingStatus } = $props();

  let opening = $state(false);
  let error = $state('');
  const lifetime = $derived(billing.reason === 'subscription' && billing.until === null);

  async function subscribe(plan: string) {
    if (!account.session) return;
    opening = true;
    error = '';
    try {
      const url = await startCheckout(account.session.token, plan);
      paymentStarted(billing);
      await openExternal(url);
      account.paying = true;
    } catch (e) {
      // Tanpa internet fetch melempar TypeError berbahasa Inggris.
      error =
        e instanceof TypeError
          ? _('Pembayaran belum bisa dimulai. Coba lagi nanti.')
          : (e as Error).message;
    } finally {
      opening = false;
    }
  }
</script>

<div class="flex flex-col gap-2 border-t border-line pt-3">
  <div>
    <p class="font-semibold">{billingLabel(billing)}</p>
    {#if billing.syncFree}
      <p class="text-muted">{_('Sinkronisasi gratis untuk saat ini.')}</p>
    {/if}
  </div>
  {#if !lifetime}
    <p class="text-muted">
      {_(
        'Premium: dompet, anggaran kategori, tagihan, tujuan tabungan, dan catat cepat tanpa batas.',
      )}
    </p>
    {#if billing.checkoutAvailable && webCheckoutAllowed}
      <div class="grid gap-2 sm:grid-cols-3">
        {#each billing.plans as p (p.id)}
          <button
            class="btn btn-secondary justify-between gap-3 sm:flex-col sm:gap-0 sm:py-2"
            disabled={opening}
            onclick={() => subscribe(p.id)}
          >
            <span>{planLabel(p)}</span>
            <span class="num">{formatRupiah(p.amount)}</span>
          </button>
        {/each}
      </div>
      <p class="text-xs text-muted">
        {_('Sekali bayar lewat Midtrans, tidak diperpanjang otomatis.')}
      </p>
    {:else}
      <p class="text-muted">{_('Langganan segera dibuka.')}</p>
    {/if}
  {/if}
  {#if account.paying}
    <p role="status" class="text-muted">
      {_('Sudah membayar? Paket aktif sendiri setelah pembayaran dikonfirmasi.')}
    </p>
  {/if}
  {#if error}<p role="alert" class="text-expense">{error}</p>{/if}
</div>
