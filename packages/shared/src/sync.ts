import { z } from 'zod';
import { entitySchemas, type EntityName } from './registry';

/**
 * Protokol sync: push (klien -> server) dan pull (server -> klien).
 * Cursor = nomor urut (seq) yang diberikan SERVER, bukan jam klien (kebal clock skew).
 * Semua operasi idempoten: mengirim ulang perubahan yang sama aman.
 */

export const MAX_PUSH_CHANGES = 200;
export const MAX_PULL_CHANGES = 500;

const entityEnum = z.enum(Object.keys(entitySchemas) as [EntityName, ...EntityName[]]);

/** Satu perubahan; `record` divalidasi lagi terhadap skema entitasnya (lihat parseChange). */
export const syncChangeSchema = z.object({
  entity: entityEnum,
  record: z.unknown(),
});
export type SyncChange = { entity: EntityName; record: unknown };

export const pushRequestSchema = z.object({
  changes: z.array(syncChangeSchema).max(MAX_PUSH_CHANGES),
});
export type PushRequest = z.infer<typeof pushRequestSchema>;

export const pullQuerySchema = z.object({
  cursor: z.coerce.number().int().nonnegative().default(0),
  limit: z.coerce.number().int().min(1).max(MAX_PULL_CHANGES).default(MAX_PULL_CHANGES),
});

export interface PullResponse {
  changes: SyncChange[];
  /** Simpan dan kirim kembali pada pull berikutnya. */
  cursor: number;
  /** true bila masih ada perubahan; klien harus pull lagi segera. */
  hasMore: boolean;
}

export interface PushResponse {
  accepted: number;
}

/** Validasi `record` terhadap skema entitasnya. Melempar ZodError bila tidak valid. */
export function parseChange(change: { entity: EntityName; record: unknown }) {
  const schema = entitySchemas[change.entity];
  return { entity: change.entity, record: schema.parse(change.record) };
}
