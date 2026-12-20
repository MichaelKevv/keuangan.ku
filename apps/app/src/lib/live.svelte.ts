import { liveQuery } from 'dexie';

/**
 * Menghubungkan query Dexie ke state Svelte 5. Panggil saat inisialisasi komponen.
 * `current` ter-update otomatis setiap tabel yang dipakai query berubah.
 */
export function live<T>(querier: () => T | Promise<T>, initial: T): { readonly current: T } {
  let value = $state(initial);
  $effect(() => {
    const sub = liveQuery(querier).subscribe({
      next: (v) => {
        value = v;
      },
      error: (e) => console.error('liveQuery gagal', e),
    });
    return () => sub.unsubscribe();
  });
  return {
    get current() {
      return value;
    },
  };
}
