import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupServiceWorker } from './sw';

function stub(registrations: { unregister: () => Promise<boolean> }[]) {
  const register = vi.fn(async () => ({}));
  const remove = vi.fn(async () => true);
  vi.stubGlobal('navigator', {
    serviceWorker: { register, getRegistrations: async () => registrations },
  });
  vi.stubGlobal('caches', { keys: async () => ['workbox-precache'], delete: remove });
  return { register, remove };
}
afterEach(() => vi.unstubAllGlobals());

describe('setupServiceWorker', () => {
  it('web: mendaftarkan service worker', async () => {
    const { register, remove } = stub([]);
    await setupServiceWorker(false);
    expect(register).toHaveBeenCalledWith('/sw.js');
    expect(remove).not.toHaveBeenCalled();
  });

  it('APK: tidak mendaftar, dan melepas SW lama beserta cache-nya', async () => {
    const unregister = vi.fn(async () => true);
    const { register, remove } = stub([{ unregister }]);
    await setupServiceWorker(true);
    expect(register).not.toHaveBeenCalled();
    expect(unregister).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledWith('workbox-precache');
  });

  it('kegagalan atau browser tanpa SW tidak melempar error', async () => {
    vi.stubGlobal('navigator', {});
    await expect(setupServiceWorker(false)).resolves.toBeUndefined();
    vi.stubGlobal('navigator', { serviceWorker: { register: () => Promise.reject(new Error()) } });
    await expect(setupServiceWorker(false)).resolves.toBeUndefined();
  });
});
