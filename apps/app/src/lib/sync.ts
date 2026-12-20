import { pickWinner } from '@tl/core';
import {
  ENTITY_NAMES,
  MAX_PUSH_CHANGES,
  parseChange,
  type PullResponse,
  type PushResponse,
  type SyncChange,
} from '@tl/shared';
import { db, TABLE_OF } from './db';

/**
 * Klien sync (push lalu pull). Belum dipasang ke UI: butuh auth di server (lihat apps/api/src/auth.ts).
 * Watermark push = updatedAt terbesar yang sudah terkirim (bukan jam saat sync), supaya tidak ada
 * perubahan yang terlewat. Kirim ulang aman karena server idempoten.
 */
export interface SyncOptions {
  baseUrl: string;
  getToken: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
}

async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const row = await db.meta.get(key);
  return (row?.value as T | undefined) ?? fallback;
}

export async function syncOnce(opts: SyncOptions): Promise<{ pushed: number; pulled: number }> {
  const f = opts.fetchImpl ?? fetch;
  const token = await opts.getToken();
  if (!token) throw new Error('Belum login');
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  // 1) PUSH
  const since = await getMeta<number>('lastPushedUpdatedAt', 0);
  const pending: SyncChange[] = [];
  let maxUpdatedAt = since;
  for (const entity of ENTITY_NAMES) {
    const rows = await db[TABLE_OF[entity]].where('updatedAt').above(since).toArray();
    for (const record of rows) {
      pending.push({ entity, record });
      maxUpdatedAt = Math.max(maxUpdatedAt, record.updatedAt);
    }
  }
  let pushed = 0;
  for (let i = 0; i < pending.length; i += MAX_PUSH_CHANGES) {
    const chunk = pending.slice(i, i + MAX_PUSH_CHANGES);
    const res = await f(`${opts.baseUrl}/v1/sync/push`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ changes: chunk }),
    });
    if (!res.ok) throw new Error(`Push gagal: ${res.status}`);
    pushed += ((await res.json()) as PushResponse).accepted;
  }
  if (pending.length > 0) await db.meta.put({ key: 'lastPushedUpdatedAt', value: maxUpdatedAt });

  // 2) PULL (ulangi sampai habis)
  let cursor = await getMeta<number>('pullCursor', 0);
  let pulled = 0;
  for (;;) {
    const res = await f(`${opts.baseUrl}/v1/sync/pull?cursor=${cursor}`, { headers });
    if (!res.ok) throw new Error(`Pull gagal: ${res.status}`);
    const page = (await res.json()) as PullResponse;
    await db.transaction(
      'rw',
      db.wallets,
      db.categories,
      db.transactions,
      db.budgets,
      db.meta,
      async () => {
        for (const change of page.changes) {
          let parsed;
          try {
            parsed = parseChange(change);
          } catch {
            continue; // data rusak dari server: lewati, jangan merusak data lokal
          }
          const table = db[TABLE_OF[parsed.entity]] as unknown as {
            get(id: string): Promise<{ updatedAt: number; deletedAt: number | null } | undefined>;
            put(v: unknown): Promise<unknown>;
          };
          const incoming = parsed.record as {
            id: string;
            updatedAt: number;
            deletedAt: number | null;
          };
          const existing = await table.get(incoming.id);
          if (pickWinner(existing, incoming) === incoming) {
            await table.put(incoming);
            pulled++;
          }
        }
        await db.meta.put({ key: 'pullCursor', value: page.cursor });
      },
    );
    cursor = page.cursor;
    if (!page.hasMore) break;
  }
  return { pushed, pulled };
}
