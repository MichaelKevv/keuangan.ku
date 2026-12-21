/**
 * Bagi tagihan (split bill). Semua dalam integer rupiah: sisa pembagian dibagikan satu-satu agar
 * jumlah bagian SELALU sama persis dengan total (tidak ada rupiah hilang atau muncul).
 */

/** Bagi rata ke n orang; sisa (total mod n) dibagikan 1 rupiah ke orang-orang pertama. */
export function splitEqual(total: number, people: number): number[] {
  if (!Number.isSafeInteger(total) || total <= 0) throw new RangeError('total harus integer > 0');
  if (!Number.isInteger(people) || people < 1) throw new RangeError('jumlah orang harus >= 1');
  const base = Math.floor(total / people);
  const extra = total - base * people;
  return Array.from({ length: people }, (_, i) => base + (i < extra ? 1 : 0));
}

/**
 * Bagi sebanding bobot (mis. porsi 2:1:1) dengan metode sisa terbesar; seri dipecah menurut urutan,
 * jadi hasilnya deterministik. Bobot 0 = tidak membayar.
 */
export function splitByShares(total: number, shares: readonly number[]): number[] {
  if (!Number.isSafeInteger(total) || total <= 0) throw new RangeError('total harus integer > 0');
  if (shares.length === 0 || shares.some((s) => !Number.isInteger(s) || s < 0)) {
    throw new RangeError('bobot harus integer >= 0');
  }
  const sum = shares.reduce((a, b) => a + b, 0);
  if (sum <= 0) throw new RangeError('minimal satu bobot > 0');
  // BigInt: total * bobot bisa melewati 2^53 untuk angka besar
  const T = BigInt(total);
  const S = BigInt(sum);
  const parts = shares.map((s, i) => {
    const num = T * BigInt(s);
    return { i, floor: num / S, rem: num % S };
  });
  let left = total - parts.reduce((a, p) => a + Number(p.floor), 0);
  const order = [...parts].sort((a, b) => (a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1));
  const out = parts.map((p) => Number(p.floor));
  for (const p of order) {
    if (left === 0) break;
    if (shares[p.i]! > 0) {
      out[p.i]! += 1;
      left -= 1;
    }
  }
  return out;
}

export interface SplitResult {
  /** Bagian saya. */
  mine: number;
  /** Bagian tiap orang lain (urut sama dengan input), yang menjadi piutang saya. */
  others: number[];
}

/**
 * Saya yang membayar penuh `total`; `shares[0]` = bobot saya, sisanya teman. Hasil: bagian saya
 * (pengeluaran sendiri) dan jumlah yang harus dikembalikan tiap teman (piutang).
 */
export function splitBill(total: number, shares: readonly number[]): SplitResult {
  const parts = splitByShares(total, shares);
  return { mine: parts[0]!, others: parts.slice(1) };
}
