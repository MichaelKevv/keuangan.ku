import type { Table } from 'dexie';
import { pickWinner } from '@tl/core';
import {
  ENTITY_NAMES,
  MAX_PUSH_CHANGES,
  parseChange,
  type Budget,
  type EntityName,
  type PullResponse,
  type PushResponse,
  type SyncChange,
} from '@tl/shared';
import { db, TABLE_OF, tombstone } from './db';

/**
 * Klien sync: kirim isi outbox (push), lalu tarik perubahan perangkat lain (pull). Kapan dijalankan
 * diatur autosync.svelte.ts. Outbox diisi otomatis oleh db.ts setiap baris ditulis. Kirim ulang aman
 * karena server idempoten.
 */

/** Semua tabel entitas + penanda sync, untuk satu transaksi (Dexie menerima daftar berupa array). */
const SYNC_TABLES: Table[] = [
  ...Object.values(TABLE_OF).map((name) => db[name]),
  db.meta,
  db.outbox,
] as Table[];

const ENTITY_OF = Object.fromEntries(ENTITY_NAMES.map((e) => [TABLE_OF[e], e])) as Record<
  string,
  EntityName
>;

/** Error HTTP dari server sync; `status === 401` berarti sesi habis/dicabut (minta login ulang). */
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

/**
 * Pastikan penanda sync milik akun ini. Cursor hanya valid untuk SATU akun server; bila akun berbeda
 * dari yang terakhir sinkron (login pertama, ganti akun, atau akun dihapus lalu dibuat ulang), mulai
 * dari nol: tarik semuanya dan antrekan seluruh data lokal.
 */
export async function claimSyncUser(userId: string): Promise<void> {
  await db.transaction('rw', SYNC_TABLES, async () => {
    if ((await db.meta.get('syncUser'))?.value === userId) return;
    await db.meta.delete('pullCursor');
    for (const name of Object.values(TABLE_OF)) {
      const ids = await (db[name] as Table).toCollection().primaryKeys();
      await db.outbox.bulkPut(ids.map((id) => ({ key: `${name}:${id}`, rev: Math.random() })));
    }
    await db.meta.put({ key: 'syncUser', value: userId });
  });
}

/** Ada perubahan lokal yang belum terkirim ke server? */
export const hasUnsyncedChanges = async (): Promise<boolean> => (await db.outbox.count()) > 0;

/**
 * Hapus SEMUA data keuangan dari perangkat ini (dipakai saat keluar di HP bersama). Pemanggil wajib
 * memastikan sync terakhir berhasil dan hasUnsyncedChanges() = false, agar tidak ada yang hilang.
 * Pengaturan perangkat (tema, bahasa, PIN) di localStorage tidak disentuh.
 */
export async function wipeLocalData(): Promise<void> {
  await db.transaction('rw', SYNC_TABLES, async () => {
    for (const table of SYNC_TABLES) await table.clear();
  });
  await db.photos.clear();
}

type Send = (path: string, init?: RequestInit) => Promise<Response>;

/** Kirim isi outbox sampai habis. Mengembalikan jumlah perubahan yang diterima server. */
async function push(send: Send): Promise<number> {
  let pushed = 0;
  for (;;) {
    const entries = await db.outbox.limit(MAX_PUSH_CHANGES).toArray();
    if (entries.length === 0) return pushed;
    const changes: SyncChange[] = [];
    for (const { key } of entries) {
      const cut = key.indexOf(':');
      const entity = ENTITY_OF[key.slice(0, cut)];
      const record = entity && (await (db[TABLE_OF[entity]] as Table).get(key.slice(cut + 1)));
      if (record) changes.push({ entity, record });
    }
    if (changes.length > 0) {
      const res = await send('/v1/sync/push', {
        method: 'POST',
        body: JSON.stringify({ changes }),
      });
      if (!res.ok) throw new SyncHttpError(`Push gagal: ${res.status}`, res.status);
      pushed += ((await res.json()) as PushResponse).accepted;
    }
    // Baris yang berubah lagi selama pengiriman punya `rev` baru: tetap di antrean.
    await db.transaction('rw', db.outbox, async () => {
      const now = await db.outbox.bulkGet(entries.map((e) => e.key));
      await db.outbox.bulkDelete(entries.filter((e, i) => now[i]?.rev === e.rev).map((e) => e.key));
    });
  }
}

/** Tarik perubahan sejak cursor terakhir sampai habis. Mengembalikan jumlah baris yang berubah. */
async function pull(send: Send): Promise<number> {
  let cursor = ((await db.meta.get('pullCursor'))?.value as number | undefined) ?? 0;
  let pulled = 0;
  for (;;) {
    const res = await send(`/v1/sync/pull?cursor=${cursor}`);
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
        const name = TABLE_OF[parsed.entity];
        const table = db[name] as unknown as Table<{
          id: string;
          updatedAt: number;
          deletedAt: number | null;
        }>;
        const incoming = parsed.record;
        if (pickWinner(await table.get(incoming.id), incoming) === incoming) {
          await table.put(incoming);
          await db.outbox.delete(`${name}:${incoming.id}`); // berasal dari server: jangan dikirim balik
          pulled++;
        }
      }
      await db.meta.put({ key: 'pullCursor', value: page.cursor });
    });
    cursor = page.cursor;
    if (!page.hasMore) return pulled;
  }
}

/**
 * Anggaran untuk bulan dan kategori yang sama bisa berbaris dua bila dibuat di dua perangkat sebelum
 * keduanya sinkron (versi lama memakai id acak). Yang terakhir diubah dipakai, sisanya dihapus.
 */
async function mergeBudgets(): Promise<void> {
  await db.transaction('rw', db.budgets, async () => {
    const newest = new Map<string, Budget>();
    const rows = await db.budgets.filter((b) => b.deletedAt === null).toArray();
    rows.sort((a, b) => a.updatedAt - b.updatedAt || (a.id < b.id ? -1 : 1));
    for (const b of rows) {
      const key = `${b.month}|${b.categoryId}`;
      const older = newest.get(key);
      if (older) await db.budgets.where('id').equals(older.id).modify(tombstone);
      newest.set(key, b);
    }
  });
}

export async function syncOnce(opts: SyncOptions): Promise<{ pushed: number; pulled: number }> {
  const token = await opts.getToken();
  if (!token) throw new Error('Belum login');
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const send: Send = (path, init) =>
    (opts.fetchImpl ?? fetch)(opts.baseUrl + path, { ...init, headers });

  let pushed = await push(send);
  const pulled = await pull(send);
  await mergeBudgets();
  pushed += await push(send); // hasil penggabungan anggaran, dan apa pun yang dicatat selama sync
  return { pushed, pulled };
}
