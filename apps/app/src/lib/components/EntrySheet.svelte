<script lang="ts">
  import { onMount } from 'svelte';
  import { entry } from '#lib/entry.svelte';
  import Icon from './Icon.svelte';
  import * as icons from '#lib/icons';
  import QuickEntry from './QuickEntry.svelte';
  import EntryForm from './EntryForm.svelte';

  /** Lembar bawah di HP, dialog di tengah di web. <dialog> bawaan: fokus terkunci, Esc menutup. */
  let dialog: HTMLDialogElement;
  let detailed = $state(false);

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
  <div class="flex flex-col gap-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:p-6">
    <div class="mx-auto h-1 w-10 rounded-full bg-line-strong lg:hidden" aria-hidden="true"></div>
    <header class="flex items-center justify-between">
      <h2 id="entry-title" class="text-lg font-bold">Catat transaksi</h2>
      <button class="btn btn-ghost btn-icon" aria-label="Tutup" onclick={close}>
        <Icon svg={icons.x} />
      </button>
    </header>

    <QuickEntry onsaved={close} autofocus />

    {#if detailed}
      <div class="border-t border-line pt-4">
        <EntryForm onsaved={close} />
      </div>
    {:else}
      <button class="btn btn-secondary" onclick={() => (detailed = true)}>
        Isi rincian (kategori, dompet, catatan)
      </button>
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
