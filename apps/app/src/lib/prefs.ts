import { nextStamp } from '@tl/core';
import { db } from './db';
import { settings } from './settings.svelte';

/**
 * Tanggal gajian ikut akun. Halaman tetap membacanya dari localStorage (harus tersedia sebelum layar
 * pertama digambar); baris di sini adalah salinan yang disinkronkan.
 */
const ID = '00000000-0000-7000-8000-000000000001';

/** Pengguna mengganti tanggal gajian di perangkat ini. */
export async function saveStartDay(startDay: number): Promise<void> {
  settings.setStartDay(startDay);
  await db.transaction('rw', db.settings, async () => {
    const old = await db.settings.get(ID);
    const updatedAt = nextStamp(old?.updatedAt ?? 0);
    await db.settings.put({ id: ID, startDay, updatedAt, deletedAt: null });
  });
}

/**
 * Sebelum sync: pilihan yang dibuat sebelum pengaturan ini ikut akun belum punya baris. Capnya paling
 * tua agar kalah dari pilihan yang sudah ada di akun.
 */
export async function adoptStartDay(): Promise<void> {
  if (settings.startDay === 1 || (await db.settings.get(ID))) return;
  await db.settings.put({
    id: ID,
    startDay: settings.startDay,
    updatedAt: 1,
    deletedAt: null,
  });
}

/** Setelah sync atau pemulihan cadangan: pakai nilai dari akun. */
export async function applyStartDay(): Promise<void> {
  const row = await db.settings.get(ID);
  if (row && row.startDay !== settings.startDay) settings.setStartDay(row.startDay);
}
