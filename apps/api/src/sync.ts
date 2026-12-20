import { stableStringify } from '@tl/core';
import { parseChange, type EntityName, type SyncChange } from '@tl/shared';

/**
 * Inti sync server.
 *
 * Jaminan:
 *  - Atomik: seluruh push masuk dalam SATU `db.batch` (transaksi D1). Puller tidak pernah melihat
 *    separuh batch, sehingga cursor `seq` tidak punya "lubang" yang membuat perubahan terlewat.
 *  - Idempoten: mengirim ulang perubahan yang sama tidak mengubah hasil akhir.
 *  - Konvergen: aturan menang-kalah di SQL sama dengan `pickWinner` di packages/core
 *    (updatedAt lebih besar menang; seri: penghapusan menang; seri lain: payload leksikal terbesar).
 *    Catatan: perbandingan payload di SQLite (byte UTF-8) vs JS (UTF-16) bisa beda hanya untuk
 *    karakter di luar BMP pada seri updatedAt persis dengan isi berbeda — diabaikan (sangat langka).
 *  - Terisolasi: semua query dibatasi `user_id` dari sesi, tidak pernah dari body.
 */

const UPSERT = `
INSERT INTO records (user_id, entity, id, payload, updated_at, deleted_at, seq)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, (SELECT seq FROM user_seq WHERE user_id = ?1))
ON CONFLICT (user_id, entity, id) DO UPDATE SET
  payload = excluded.payload,
  updated_at = excluded.updated_at,
  deleted_at = excluded.deleted_at,
  seq = excluded.seq
WHERE excluded.updated_at > records.updated_at
   OR (excluded.updated_at = records.updated_at AND (
        (excluded.deleted_at IS NOT NULL AND records.deleted_at IS NULL)
     OR ((excluded.deleted_at IS NULL) = (records.deleted_at IS NULL) AND excluded.payload > records.payload)
   ))`;

export class InvalidChangeError extends Error {
  constructor(
    public readonly index: number,
    public readonly detail: string,
  ) {
    super(`Perubahan #${index} tidak valid: ${detail}`);
  }
}

/** Validasi semua perubahan dulu (tanpa menulis apa pun), baru tulis semuanya atau tidak sama sekali. */
export async function pushChanges(
  db: D1Database,
  userId: string,
  changes: readonly SyncChange[],
): Promise<number> {
  const prepared = changes.map((change, i) => {
    try {
      const { entity, record } = parseChange(change);
      return { entity, record };
    } catch (e) {
      const issue = (e as { issues?: { path: (string | number)[]; message: string }[] })
        .issues?.[0];
      // Hanya path & pesan skema; tidak pernah mengembalikan isi data pengguna.
      throw new InvalidChangeError(
        i,
        issue ? `${issue.path.join('.')}: ${issue.message}` : 'format salah',
      );
    }
  });
  if (prepared.length === 0) return 0;

  const stmts: D1PreparedStatement[] = [
    db
      .prepare('INSERT INTO user_seq (user_id, seq) VALUES (?, 0) ON CONFLICT (user_id) DO NOTHING')
      .bind(userId),
  ];
  const bump = db.prepare('UPDATE user_seq SET seq = seq + 1 WHERE user_id = ?');
  const upsert = db.prepare(UPSERT);
  for (const { entity, record } of prepared) {
    const r = record as { id: string; updatedAt: number; deletedAt: number | null };
    stmts.push(
      bump.bind(userId),
      upsert.bind(userId, entity, r.id, stableStringify(record), r.updatedAt, r.deletedAt),
    );
  }
  await db.batch(stmts);
  return prepared.length;
}

export interface PullResult {
  changes: SyncChange[];
  cursor: number;
  hasMore: boolean;
}

export async function pullChanges(
  db: D1Database,
  userId: string,
  cursor: number,
  limit: number,
): Promise<PullResult> {
  const { results } = await db
    .prepare(
      'SELECT entity, payload, seq FROM records WHERE user_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?',
    )
    .bind(userId, cursor, limit + 1)
    .all<{ entity: EntityName; payload: string; seq: number }>();

  const hasMore = results.length > limit;
  const page = hasMore ? results.slice(0, limit) : results;
  return {
    changes: page.map((r) => ({ entity: r.entity, record: JSON.parse(r.payload) as unknown })),
    cursor: page.length > 0 ? page[page.length - 1]!.seq : cursor,
    hasMore,
  };
}
