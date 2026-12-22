import type { ClientInit } from '@sveltejs/kit/hooks';
import { setDictionary } from '@tl/core';
import { settings } from '#lib/settings.svelte';

/**
 * Dijalankan sekali sebelum rute pertama dimuat: pasang kamus bahasa sebelum komponen apa pun
 * memanggil t(). Bahasa Indonesia tidak butuh kamus (teks sumber = kunci), jadi tanpa unduhan.
 */
export const init: ClientInit = async () => {
  if (settings.lang === 'en') {
    try {
      const { default: en } = await import('#lib/locales/en');
      setDictionary('en', en);
    } catch {
      // Kamus gagal dimuat (mis. offline sebelum cache siap): tetap jalan dalam bahasa Indonesia.
    }
  }
  document.documentElement.lang = settings.lang;
};
