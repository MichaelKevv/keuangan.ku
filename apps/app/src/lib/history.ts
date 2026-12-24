import type { PastEntry } from '@tl/core';
import { db } from './db';

/** Catatan terbaru untuk tebakan kategori (learnCategory); cukup beberapa bulan kebiasaan. */
const RECENT = 400;

export async function recentEntries(): Promise<PastEntry[]> {
  return db.transactions
    .orderBy('occurredAt')
    .reverse()
    .filter((t) => t.deletedAt === null && t.categoryId !== null && t.note !== '')
    .limit(RECENT)
    .toArray();
}
