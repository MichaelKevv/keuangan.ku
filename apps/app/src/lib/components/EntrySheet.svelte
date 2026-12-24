<script lang="ts">
  import { t as _ } from '@tl/core';
  import { onMount } from 'svelte';
  import { entry } from '#lib/entry.svelte';
  import Icon from './Icon.svelte';
  import * as icons from '#lib/icons';
  import QuickEntry from './QuickEntry.svelte';
  import KeypadEntry from './KeypadEntry.svelte';

  /** Lembar bawah di HP, dialog di tengah di web. <dialog> bawaan: fokus terkunci, Esc menutup. */
  let dialog: HTMLDialogElement;
  /** Keypad = nominal + ketuk kategori; Ketik = teks bebas ("bensin 20rb bca"). */
  let mode = $state<'pad' | 'text'>('pad');

  onMount(() => {
    dialog.showModal();
  });
  const close = () => dialog.close();
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="entry-title"
  onclose={() => entry.hide()}
  onclick={(e) => e.target === dialog && close()}
>
  <div class="flex flex-col gap-3 p-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] lg:p-6">
    <div class="mx-auto h-1 w-10 rounded-full bg-line-strong lg:hidden" aria-hidden="true"></div>
    <header class="flex items-center justify-between gap-2">
      <h2 id="entry-title" class="text-lg font-bold">{_('Catat')}</h2>
      <div class="flex items-center gap-1">
        <button
          class="btn btn-ghost min-h-11 gap-1.5 px-3 text-sm"
          onclick={() => (mode = mode === 'pad' ? 'text' : 'pad')}
        >
          {#if mode === 'pad'}<Icon svg={icons.keyboard} size={18} />{/if}
          {mode === 'pad' ? _('Ketik') : _('Keypad')}
        </button>
        <button class="btn btn-ghost btn-icon" aria-label={_('Tutup')} onclick={close}>
          <Icon svg={icons.x} />
        </button>
      </div>
    </header>

    {#if mode === 'pad'}
      <KeypadEntry onsaved={close} />
    {:else}
      <QuickEntry onsaved={close} autofocus effect />
    {/if}
  </div>
</dialog>

<style>
  dialog {
    margin: auto 0 0;
    width: 100%;
    max-width: 100%;
    max-height: 92dvh;
    overflow-y: auto;
    border: 0;
    border-radius: 1rem 1rem 0 0;
    padding: 0;
    background: var(--surface);
    color: var(--fg);
    box-shadow: var(--shadow-float);
    animation: sheet-up 180ms ease-out;
  }
  dialog::backdrop {
    background: rgb(5 10 28 / 0.55);
  }
  @media (min-width: 64rem) {
    dialog {
      margin: auto;
      max-width: 30rem;
      border-radius: 0.75rem;
      animation-name: pop-in;
    }
  }
  @keyframes sheet-up {
    from {
      transform: translateY(24px);
      opacity: 0;
    }
  }
  @keyframes pop-in {
    from {
      transform: scale(0.97);
      opacity: 0;
    }
  }
</style>
