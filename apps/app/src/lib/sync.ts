import type { Table } from 'dexie';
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
/** Error HTTP dari server sync; `status === 401` berarti sesi habis/dicabut (minta login ulang). */
/** Semua tabel entitas + meta untuk satu transaksi pull (Dexie menerima daftar dalam bentuk array). */
const SYNC_TABLES: Table[] = [
  ...Object.values(TABLE_OF).map((name) => db[name]),
  db.meta,
] as Table[];

export class SyncHttpError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

export interface SyncOptions {
  baseUrl: string;
  getToken: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
}

/** Lupakan posisi sync (cursor pull + watermark push) sehingga sync berikutnya mengirim & menarik semuanya. */
export async function resetSyncState(): Promise<void> {
  await db.meta.bulkDelete(['pullCursor', 'lastPushedUpdatedAt']);
}

/**
 * Dipanggil setelah login. Cursor/watermark hanya valid untuk SATU akun server; bila akun berbeda
 * dari yang terakhir sinkron (ganti akun, atau akun dihapus lalu dibuat ulang), reset dulu.
 * Tanpa ini: data lokal tidak terkirim ke akun baru dan data akun baru terlewat saat pull.
 */
export async function claimSyncUser(userId: string): Promise<void> {
  const prev = await db.meta.get('syncUser');
  if (prev?.value !== userId) {
    await resetSyncState();
    await db.meta.put({ key: 'syncUser', value: userId });
  }
}

/** Ada perubahan lokal yang belum terkirim ke server (updatedAt > watermark push)? */
export async function hasUnsyncedChanges(): Promise<boolean> {
  const since = await getMeta<number>('lastPushedUpdatedAt', 0);
  for (const entity of ENTITY_NAMES) {
    if ((await db[TABLE_OF[entity]].where('updatedAt').above(since).count()) > 0) return true;
  }
  return false;
}

/**
 * Hapus SEMUA data keuangan dari perangkat ini (dipakai saat keluar di HP bersama). Pemanggil wajib
 * memastikan sync terakhir berhasil dan hasUnsyncedChanges() = false, agar tidak ada yang hilang.
 * Pengaturan perangkat (tema, awal bulan, PIN) di localStorage tidak disentuh.
 */
export async function wipeLocalData(): Promise<void> {
  await db.transaction('rw', SYNC_TABLES, async () => {
    for (const table of SYNC_TABLES) await table.clear();
  });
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
    if (!res.ok) throw new SyncHttpError(`Push gagal: ${res.status}`, res.status);
    pushed += ((await res.json()) as PushResponse).accepted;
  }
  if (pending.length > 0) await db.meta.put({ key: 'lastPushedUpdatedAt', value: maxUpdatedAt });

  // 2) PULL (ulangi sampai habis)
  let cursor = await getMeta<number>('pullCursor', 0);
  let pulled = 0;
  for (;;) {
    const res = await f(`${opts.baseUrl}/v1/sync/pull?cursor=${cursor}`, { headers });
    if (!res.ok) throw new SyncHttpError(`Pull gagal: ${res.status}`, res.status);
    const page = (await res.json()) as PullResponse;
    await db.transaction('rw', SYNC_TABLES, async () => {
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
    });
    cursor = page.cursor;
    if (!page.hasMore) break;
  }
  return { pushed, pulled };
}
