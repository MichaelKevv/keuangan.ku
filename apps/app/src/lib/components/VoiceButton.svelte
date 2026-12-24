<script lang="ts">
  import { lang, spokenToQuick, t as _ } from '@tl/core';
  import * as icons from '#lib/icons';
  import { isNative } from '#lib/native';
  import Icon from './Icon.svelte';

  /** Ucapkan satu catatan ("bensin dua puluh ribu bca"); hasilnya masuk kolom teks untuk diperiksa. */
  let { ontext, onerror }: { ontext: (t: string) => void; onerror: (m: string) => void } = $props();

  const supported =
    isNative() || 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window;
  let listening = $state(false);

  async function start() {
    if (listening) return;
    listening = true;
    onerror('');
    try {
      const { listen } = await import('#lib/device');
      const said = await listen(
        lang() === 'en' ? 'en-US' : 'id-ID',
        _('Contoh: bensin dua puluh ribu BCA'),
      );
      if (said) ontext(spokenToQuick(said));
    } catch (e) {
      onerror(
        (e as Error).message === 'not-allowed'
          ? _('Izinkan mikrofon untuk mencatat lewat suara.')
          : _('Catat lewat suara tidak tersedia di perangkat ini.'),
      );
    } finally {
      listening = false;
    }
  }
</script>

{#if supported}
  <button
    type="button"
    class="btn btn-ghost btn-icon absolute top-1/2 right-0.5 -translate-y-1/2 {listening
      ? 'text-expense'
      : 'text-muted'}"
    aria-label={listening ? _('Mendengarkan…') : _('Catat lewat suara')}
    title={_('Catat lewat suara')}
    aria-pressed={listening}
    onclick={start}
  >
    <Icon svg={icons.mic} size={20} />
  </button>
{/if}
