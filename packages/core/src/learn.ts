import type { Transaction } from '@tl/shared';

/**
 * Belajar kategori dari catatan pengguna sendiri: setelah "kopi kenangan" sekali dipindah ke Hiburan,
 * tebakan berikutnya ikut Hiburan. Tidak ada yang disimpan terpisah (riwayat transaksinya sudah cukup,
 * dan ikut tersinkron), dan tidak ada yang dikirim ke mana pun.
 */
export type PastEntry = Pick<Transaction, 'kind' | 'categoryId' | 'note'>;

export interface LearnedCategory {
  kind: 'income' | 'expense';
  categoryId: string;
  /** Catatannya sama persis (bukan hanya berbagi satu kata). */
  exact: boolean;
}

/** Kata umum yang tidak menunjuk ke satu jenis belanja. */
const STOP = new Set(
  'dan yang untuk buat dari dengan beli bayar uang the and for with from buy pay otomatis'.split(
    ' ',
  ),
);

function wordsOf(note: string): string[] {
  return [
    ...new Set(
      note
        .toLowerCase()
        // Catatan auto-catat: "GoPay: KOPI KENANGAN (otomatis)" -> "kopi kenangan".
        .replace(/^[^:]{1,20}:\s*(?=.*\(otomatis\)$)/, '')
        .split(/[^\p{L}]+/u)
        .filter((w) => w.length >= 3 && !STOP.has(w)),
    ),
  ];
}

/**
 * Kategori untuk `note` dari riwayat (`past`, TERBARU dulu). Catatan yang sama persis: pilihan terakhir
 * menang. Selain itu, sebuah kata harus sudah dipakai minimal dua kali dan mayoritas di satu kategori.
 */
export function learnCategory(
  note: string,
  past: readonly PastEntry[],
  allowed: (categoryId: string) => boolean,
): LearnedCategory | null {
  const words = wordsOf(note);
  if (words.length === 0) return null;
  const key = [...words].sort().join(' ');
  /** kata -> pemakaian terbaru (maksimal 5) */
  const seen = new Map<string, { kind: 'income' | 'expense'; categoryId: string }[]>();
  for (const p of past) {
    if (p.kind === 'transfer' || !p.categoryId || !p.note || !allowed(p.categoryId)) continue;
    const hit = { kind: p.kind, categoryId: p.categoryId };
    const w = wordsOf(p.note);
    if (w.length === words.length && [...w].sort().join(' ') === key)
      return { ...hit, exact: true };
    for (const x of w) {
      if (!words.includes(x)) continue;
      const list = seen.get(x) ?? [];
      if (list.length < 5) list.push(hit);
      seen.set(x, list);
    }
  }
  let best: { hit: LearnedCategory; votes: number } | null = null;
  for (const list of seen.values()) {
    for (const h of list) {
      const votes = list.filter((o) => o.categoryId === h.categoryId).length;
      if (votes < 2 || votes * 3 < list.length * 2) continue;
      if (!best || votes > best.votes) best = { hit: { ...h, exact: false }, votes };
    }
  }
  return best?.hit ?? null;
}
