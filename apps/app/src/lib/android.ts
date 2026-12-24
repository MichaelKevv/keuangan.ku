import { listenForActions } from './device';
import { entry } from './entry.svelte';
import { startGlance } from './glance';
import { runAutoCapture } from './native';

/** Dijalankan layout sekali di APK: widget, pengingat, tindakan dari keduanya, dan auto-catat. */
export async function startAndroid(): Promise<void> {
  startGlance();
  const capture = () => {
    if (document.hidden) return;
    runAutoCapture().catch((e) => console.error('Auto-catat gagal', (e as Error).name));
  };
  capture();
  document.addEventListener('visibilitychange', capture);
  await listenForActions((action) => {
    if (action === 'entry') return entry.show();
    // Tautan biasa, ditangani router: $app/navigation menambah ±14 KB ke setiap rute.
    const a = document.createElement('a');
    a.href = '/recurring';
    document.body.firstElementChild?.append(a);
    a.click();
    a.remove();
  });
}
