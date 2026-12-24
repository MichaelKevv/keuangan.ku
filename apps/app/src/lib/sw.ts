/**
 * Service worker = cache offline untuk web/PWA saja. Di APK semua aset sudah ada di dalam paket, dan
 * cache SW justru menyajikan kode versi lama pada pembukaan pertama setelah APK diperbarui; jadi di
 * sana SW yang terlanjur terpasang dilepas beserta cache-nya (IndexedDB/data pengguna tidak disentuh).
 */
export async function setupServiceWorker(native: boolean): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    if (!native) {
      await navigator.serviceWorker.register('/sw.js');
      return;
    }
    const regs = await navigator.serviceWorker.getRegistrations();
    if (regs.length === 0) return;
    await Promise.all(regs.map((r) => r.unregister()));
    await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  } catch {
    /* PWA opsional: aplikasi tetap jalan tanpa SW */
  }
}
