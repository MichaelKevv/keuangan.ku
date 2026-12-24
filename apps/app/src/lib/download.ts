import { t as _ } from '@tl/core';
import { isNative, saveNativeFile } from './native';

/**
 * Simpan berkas di perangkat (tidak lewat server). Web: unduhan browser. APK: dialog "Simpan ke…" sistem,
 * karena WebView mengabaikan unduhan blob. Hasil false = pengguna membatalkan; gagal tulis = Error.
 * Pesan "berhasil" di UI hanya boleh tampil bila hasilnya true.
 */
export async function downloadBytes(
  filename: string,
  bytes: Uint8Array,
  type: string,
): Promise<boolean> {
  if (isNative()) {
    try {
      return await saveNativeFile(filename, toBase64(bytes), type.split(';')[0]!);
    } catch {
      throw new Error(_('Berkas gagal disimpan. Coba lokasi lain.'));
    }
  }
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export const downloadText = (filename: string, text: string, type: string): Promise<boolean> =>
  downloadBytes(filename, new TextEncoder().encode(text), type);

/** Per potongan: String.fromCharCode(...seluruhBerkas) melampaui batas argumen untuk berkas besar. */
function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}
