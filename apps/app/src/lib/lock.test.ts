import { beforeEach, describe, expect, it } from 'vitest';
import { backoffMs, clearPin, isValidPin, lockEnabled, readLock, setPin, verifyPin } from './lock';

let data: Record<string, string>;
const store = {
  getItem: (k: string) => data[k] ?? null,
  setItem: (k: string, v: string) => void (data[k] = v),
  removeItem: (k: string) => void delete data[k],
};
beforeEach(() => {
  data = {};
});

describe('kunci PIN', () => {
  it('validasi format PIN', () => {
    expect(isValidPin('1234')).toBe(true);
    expect(isValidPin('12345678')).toBe(true);
    for (const bad of ['123', '123456789', 'abcd', '12 34', ''])
      expect(isValidPin(bad)).toBe(false);
  });

  it('PIN benar membuka, salah ditolak; PIN tidak tersimpan sebagai teks', async () => {
    expect(lockEnabled(store)).toBe(false);
    await setPin('4821', store, 1000);
    expect(lockEnabled(store)).toBe(true);
    expect(data.lock).not.toContain('4821');
    expect((await verifyPin('4821', 1000, store)).ok).toBe(true);
    expect((await verifyPin('1111', 1000, store)).ok).toBe(false);
  });

  it('salt acak: PIN sama menghasilkan hash berbeda', async () => {
    await setPin('4821', store, 1000);
    const a = readLock(store)!.hash;
    await setPin('4821', store, 1000);
    expect(readLock(store)!.hash).not.toBe(a);
  });

  it('percobaan salah ke-5 mengunci sementara, bahkan untuk PIN yang benar', async () => {
    await setPin('4821', store, 1000);
    for (let i = 0; i < 4; i++)
      expect(await verifyPin('0000', 1000, store)).toEqual({ ok: false, waitMs: 0 });
    expect(await verifyPin('0000', 1000, store)).toEqual({ ok: false, waitMs: 30_000 });
    const blocked = await verifyPin('4821', 5000, store);
    expect(blocked.ok).toBe(false);
    expect((await verifyPin('4821', 31_001, store)).ok).toBe(true); // jeda lewat
    expect(readLock(store)!.fails).toBe(0); // berhasil mereset hitungan
  });

  it('jeda membesar dan dibatasi 15 menit', () => {
    expect([4, 5, 6, 7, 8, 9, 50].map(backoffMs)).toEqual([
      0, 30_000, 60_000, 120_000, 300_000, 900_000, 900_000,
    ]);
  });

  it('clearPin menghapus kunci; data rusak diperlakukan sebagai tanpa kunci', async () => {
    await setPin('4821', store, 1000);
    clearPin(store);
    expect(lockEnabled(store)).toBe(false);
    data.lock = '{bukan json';
    expect(readLock(store)).toBeNull();
  });
});
