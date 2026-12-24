import type { Attachment } from 'svelte/attachments';

/**
 * `<input {@attach moneyInput(currency)} bind:value={...}>`: titik ribuan otomatis saat mengetik
 * ("50000" -> "50.000"). Hanya untuk mata uang tanpa desimal; lainnya dibiarkan apa adanya.
 * Pemformatnya dimuat lazy: rute terbesar nyaris menyentuh batas JS awal.
 */
export function moneyInput(currency = 'IDR'): Attachment<HTMLInputElement> {
  return (node) => {
    let alive = true;
    let detach = () => {};
    void import('./moneyformat')
      .then((m) => {
        if (alive) detach = m.attachMoneyFormat(node, currency);
      })
      .catch(() => {
        /* gagal dimuat: kolom tetap bisa dipakai tanpa titik otomatis */
      });
    return () => {
      alive = false;
      detach();
    };
  };
}
