import { t as _ } from '@tl/core';
import { isNative, openNativeFile } from './native';

/**
 * Penangan `onclick`/`onchange` untuk `<input type="file">` (pasang satu per satu: spread `{...}` di elemen
 * menambah ±1,5 KB ke JS awal semua rute). Web: pemilih berkas browser. APK: dialog sistem dibuka dan berkas
 * dibaca oleh kode native (SaveFilePlugin), karena pembacaan berkas lewat WebView pernah memberi isi yang
 * rusak di HP (cadangan yang sah ditolak). `onFile` menangani kesalahannya sendiri.
 */
export function filePicker(
  mimeTypes: string[],
  onFile: (file: File) => Promise<void>,
  onError: (e: unknown) => void,
) {
  let opening = false;
  const openNative = async () => {
    if (opening) return;
    opening = true;
    try {
      const picked = await openNativeFile(mimeTypes).catch(() => {
        throw new Error(_('Berkas tidak bisa dibaca'));
      });
      if (picked) await onFile(new File([fromBase64(picked.data)], picked.name));
    } catch (e) {
      onError(e);
    } finally {
      opening = false;
    }
  };
  return {
    onclick: (e: MouseEvent) => {
      if (!isNative()) return;
      e.preventDefault();
      void openNative();
    },
    onchange: async (e: Event) => {
      const input = e.currentTarget as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      try {
        await onFile(file);
      } finally {
        // Dikosongkan SETELAH dibaca, agar berkas yang sama bisa dipilih lagi.
        input.value = '';
      }
    },
  };
}

function fromBase64(data: string): Uint8Array<ArrayBuffer> {
  const bin = atob(data);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
