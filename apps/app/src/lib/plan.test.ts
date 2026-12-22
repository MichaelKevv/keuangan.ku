import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FREE_LIMITS } from '@tl/core';
import { db } from './db';
import { addGoal } from './goals';
import { addWallet, updateWallet } from './manage';
import {
  PlanLimitError,
  assertWithinLimit,
  countQuickText,
  isPremium,
  quickTextLeft,
  savePlan,
} from './plan';
import { addRecurring, updateRecurring } from './recurring';
import { ensureSeed, seedId, setBudget, setMonthlyBudget } from './repo';
import { wipeLocalData } from './sync';

/** localStorage palsu (lingkungan tes = node). */
function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

beforeEach(async () => {
  vi.stubGlobal('localStorage', fakeStorage());
  await wipeLocalData();
  await ensureSeed();
});
afterEach(() => vi.unstubAllGlobals());

const wallet = (name: string) => addWallet({ name, kind: 'bank', openingBalance: 0 });
const premium = (until: number | null = null) => savePlan({ premium: true, until });

describe('status paket', () => {
  it('default gratis; premium sampai tanggal berakhir; keluar = gratis', () => {
    const now = Date.parse('2026-12-22T10:00:00+07:00');
    expect(isPremium(now)).toBe(false);
    premium(now + 1000);
    expect(isPremium(now)).toBe(true);
    expect(isPremium(now + 1000)).toBe(false); // masa berlaku habis saat offline
    premium(null);
    expect(isPremium(now + 10 ** 12)).toBe(true); // seumur hidup
    savePlan(null);
    expect(isPremium(now)).toBe(false);
    savePlan({ premium: false, until: null });
    expect(isPremium(now)).toBe(false);
  });

  it('isi localStorage rusak dianggap gratis', () => {
    localStorage.setItem('plan', '{bukan json');
    expect(isPremium()).toBe(false);
  });

  it('assertWithinLimit melempar PlanLimitError dengan pesan yang jelas', () => {
    expect(() => assertWithinLimit('goals', 1)).not.toThrow();
    expect(() => assertWithinLimit('goals', 2)).toThrow(PlanLimitError);
    expect(() => assertWithinLimit('goals', 2)).toThrow(/maksimal 2 tujuan/);
    premium();
    expect(() => assertWithinLimit('goals', 50)).not.toThrow();
  });
});

describe('dompet', () => {
  it('maksimal 3 dompet aktif; premium tanpa batas', async () => {
    await wallet('BCA'); // + Tunai = 2
    await wallet('GoPay'); // 3
    await expect(wallet('OVO')).rejects.toThrow(PlanLimitError);
    premium();
    await expect(wallet('OVO')).resolves.toMatchObject({ name: 'OVO' });
  });

  it('arsip membebaskan slot; mengaktifkan lagi dihitung sebagai menambah', async () => {
    const bca = await wallet('BCA');
    await wallet('GoPay');
    await updateWallet(bca.id, { archived: true });
    const ovo = await wallet('OVO'); // slot dari BCA
    await expect(updateWallet(bca.id, { archived: false })).rejects.toThrow(PlanLimitError);
    await updateWallet(ovo.id, { archived: true });
    await expect(updateWallet(bca.id, { archived: false })).resolves.toBeUndefined();
  });

  it('data lama di atas batas tetap utuh dan bisa diubah', async () => {
    premium();
    const extra = [await wallet('A'), await wallet('B'), await wallet('C')];
    savePlan(null); // langganan berakhir
    expect(await db.wallets.filter((w) => !w.archived).count()).toBe(4);
    await expect(updateWallet(extra[0]!.id, { name: 'A2' })).resolves.toBeUndefined();
    await expect(wallet('D')).rejects.toThrow(PlanLimitError);
  });
});

describe('anggaran', () => {
  it('maksimal 3 anggaran kategori per bulan; total tidak dihitung; ubah tetap boleh', async () => {
    const cats = (await db.categories.where('kind').equals('expense').toArray()).slice(0, 4);
    await setMonthlyBudget('2026-12', 3_000_000);
    for (const c of cats.slice(0, 3)) await setBudget('2026-12', c.id, 100_000);
    await expect(setBudget('2026-12', cats[3]!.id, 100_000)).rejects.toThrow(PlanLimitError);
    await expect(setBudget('2026-12', cats[0]!.id, 200_000)).resolves.toBeUndefined();
    await expect(setMonthlyBudget('2026-12', 4_000_000)).resolves.toBeUndefined();
    await expect(setBudget('2027-01', cats[3]!.id, 100_000)).resolves.toBeUndefined(); // bulan lain
  });
});

describe('jadwal tagihan & berulang', () => {
  const add = (name: string) =>
    addRecurring({
      name,
      kind: 'expense',
      amount: 100_000,
      walletId: seedId(0, 0),
      categoryId: null,
      note: '',
      dayOfMonth: 5,
      startMonth: '2026-12',
      autoPost: false,
      everyMonths: 1,
      toWalletId: null,
    });

  it('maksimal 3 jadwal aktif; menghentikan membebaskan slot', async () => {
    const kos = await add('Kos');
    await add('Listrik');
    await add('Internet');
    await expect(add('Air')).rejects.toThrow(PlanLimitError);
    await updateRecurring(kos.id, { archived: true });
    await add('Air');
    await expect(updateRecurring(kos.id, { archived: false })).rejects.toThrow(PlanLimitError);
  });
});

describe('tujuan tabungan', () => {
  it('maksimal 2', async () => {
    await addGoal({ name: 'Liburan', targetAmount: 5_000_000 });
    await addGoal({ name: 'Laptop', targetAmount: 10_000_000 });
    await expect(addGoal({ name: 'Motor', targetAmount: 20_000_000 })).rejects.toThrow(
      PlanLimitError,
    );
  });
});

describe('kuota catat cepat', () => {
  it('per hari WIB, reset keesokan hari, premium tanpa batas', () => {
    const day1 = Date.parse('2026-12-22T23:00:00+07:00');
    const day2 = Date.parse('2026-12-23T00:30:00+07:00');
    expect(quickTextLeft(day1)).toBe(FREE_LIMITS.quickText);
    for (let i = 0; i < FREE_LIMITS.quickText; i++) countQuickText(day1);
    expect(quickTextLeft(day1)).toBe(0);
    expect(quickTextLeft(day2)).toBe(FREE_LIMITS.quickText);
    premium();
    expect(quickTextLeft(day1)).toBeNull();
  });
});
