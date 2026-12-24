import { t as _ } from '@tl/core';
/**
 * Kunci aplikasi (PIN). PERLINDUNGAN LAYAR, bukan enkripsi data: IndexedDB tetap tidak terenkripsi,
 * jadi ini menahan orang yang meminjam HP yang sedang terbuka, bukan penyerang yang mengambil
 * berkas penyimpanan. PIN di-hash PBKDF2-SHA256 dengan salt acak; percobaan salah dibatasi
 * (jeda membesar) agar tebak-tebakan lewat UI lambat.
 */

const KEY = 'lock';
const ITERATIONS = 200_000;
const enc = new TextEncoder();

export interface LockRecord {
  salt: string;
  hash: string;
  iterations: number;
  /** Percobaan salah berturut-turut. */
  fails: number;
  /** Tidak boleh mencoba lagi sebelum waktu ini (epoch ms). */
  lockedUntil: number;
}

interface Store {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}
const defaultStore = (): Store | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export const isValidPin = (pin: string) => /^\d{4,8}$/.test(pin);

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    256,
  );
  return b64(new Uint8Array(bits));
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function readLock(store: Store | null = defaultStore()): LockRecord | null {
  try {
    const v = JSON.parse(store?.getItem(KEY) ?? 'null') as Partial<LockRecord> | null;
    if (!v || typeof v.salt !== 'string' || typeof v.hash !== 'string') return null;
    return {
      salt: v.salt,
      hash: v.hash,
      iterations: Number.isInteger(v.iterations) ? v.iterations! : ITERATIONS,
      fails: Number.isInteger(v.fails) ? v.fails! : 0,
      lockedUntil: Number.isFinite(v.lockedUntil) ? v.lockedUntil! : 0,
    };
  } catch {
    return null;
  }
}

export const lockEnabled = (store?: Store | null) => readLock(store) !== null;

const write = (r: LockRecord, store: Store | null) => store?.setItem(KEY, JSON.stringify(r));

/** `iterations` hanya diubah di tes (PBKDF2 sungguhan lambat sengaja). */
export async function setPin(
  pin: string,
  store: Store | null = defaultStore(),
  iterations = ITERATIONS,
): Promise<void> {
  if (!isValidPin(pin)) throw new Error(_('PIN harus 4–8 angka'));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  write(
    {
      salt: b64(salt),
      hash: await derive(pin, salt, iterations),
      iterations,
      fails: 0,
      lockedUntil: 0,
    },
    store,
  );
}

export function clearPin(store: Store | null = defaultStore()): void {
  store?.removeItem(KEY);
  setBiometric(false, store);
}

/** Buka dengan sidik jari/wajah sebagai pengganti PIN; hanya berlaku selama PIN aktif. */
const BIO_KEY = 'lock.bio';
export const biometricOn = (store: Store | null = defaultStore()) =>
  store?.getItem(BIO_KEY) === '1';
export function setBiometric(on: boolean, store: Store | null = defaultStore()): void {
  if (on) store?.setItem(BIO_KEY, '1');
  else store?.removeItem(BIO_KEY);
}

/** Jeda setelah percobaan salah ke-n: 0 untuk 4 pertama, lalu 30 dtk, 1, 2, 5, 15 menit (maks). */
export function backoffMs(fails: number): number {
  if (fails < 5) return 0;
  return [30_000, 60_000, 120_000, 300_000, 900_000][Math.min(fails - 5, 4)]!;
}

export type VerifyResult = { ok: true } | { ok: false; waitMs: number };

export async function verifyPin(
  pin: string,
  now = Date.now(),
  store: Store | null = defaultStore(),
): Promise<VerifyResult> {
  const rec = readLock(store);
  if (!rec) return { ok: true }; // tidak ada kunci
  if (rec.lockedUntil > now) return { ok: false, waitMs: rec.lockedUntil - now };
  const hash = await derive(pin, unb64(rec.salt), rec.iterations);
  if (safeEqual(hash, rec.hash)) {
    write({ ...rec, fails: 0, lockedUntil: 0 }, store);
    return { ok: true };
  }
  const fails = rec.fails + 1;
  const wait = backoffMs(fails);
  write({ ...rec, fails, lockedUntil: wait ? now + wait : 0 }, store);
  return { ok: false, waitMs: wait };
}
