import { db } from './db';

/**
 * Foto struk. Hanya di perangkat ini: tidak ikut sync (server gratis tidak sanggup) maupun cadangan
 * JSON (berkasnya akan membengkak melewati batas pulih). UI wajib menyebutkannya.
 */
const MAX_SIDE = 1280;
const QUALITY = 0.72;

/** Perkecil sebelum disimpan: foto kamera 4 MB menjadi ±150 KB, struk tetap terbaca. */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('foto'))), 'image/jpeg', QUALITY),
  );
}

export async function savePhoto(txId: string, blob: Blob): Promise<void> {
  await db.photos.put({ txId, blob });
}
export const getPhoto = async (txId: string): Promise<Blob | null> =>
  (await db.photos.get(txId))?.blob ?? null;
export const deletePhoto = (txId: string): Promise<void> => db.photos.delete(txId);
