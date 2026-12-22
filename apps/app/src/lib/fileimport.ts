import { t as _ } from '@tl/core';
import { detectDelimiter, parseCsv, readXlsx } from '@tl/core';

/** Batas ukuran berkas impor (CSV/Excel) agar HP kelas bawah tidak kehabisan memori. */
export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;

/** DEFLATE mentah lewat API bawaan browser/WebView (tanpa pustaka tambahan). */
async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Baca berkas impor menjadi tabel teks: .xlsx lewat pembaca ZIP, selain itu CSV (pemisah ditebak). */
export async function readTableFile(file: File): Promise<string[][]> {
  if (file.size > MAX_IMPORT_FILE_BYTES) throw new Error('Berkas terlalu besar (maksimal 10 MB)');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK"
  if (isZip) return readXlsx(bytes, inflateRaw);
  if (/\.xls$/i.test(file.name) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) {
    throw new Error(
      _('Format Excel lama (.xls) belum didukung. Simpan ulang sebagai .xlsx atau CSV.'),
    );
  }
  const text = new TextDecoder().decode(bytes);
  return parseCsv(text, detectDelimiter(text));
}
