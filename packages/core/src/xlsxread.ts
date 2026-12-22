import { t } from './i18n';
/**
 * Pembaca XLSX minimal tanpa dependensi: ZIP (stored/deflate) -> lembar pertama -> tabel teks.
 * Dekompresi DEFLATE diberikan pemanggil (browser: DecompressionStream('deflate-raw'); tes: zlib),
 * agar modul ini tetap murni. Hanya nilai sel yang dibaca (tanpa gaya); tanggal Excel berupa angka
 * seri dan ditafsirkan oleh pengurai tanggal di tableimport.ts.
 */

export type InflateRaw = (data: Uint8Array) => Promise<Uint8Array>;

/** Batas ukuran hasil dekompresi per berkas di dalam ZIP (perlindungan "zip bomb"). */
const MAX_ENTRY_BYTES = 50 * 1024 * 1024;

interface Entry {
  method: number;
  compSize: number;
  size: number;
  offset: number;
}

const u16 = (b: Uint8Array, o: number) => b[o]! | (b[o + 1]! << 8);
const u32 = (b: Uint8Array, o: number) => (u16(b, o) | (u16(b, o + 2) << 16)) >>> 0;

function readEntries(zip: Uint8Array): Map<string, Entry> {
  // End of central directory: cari tanda tangan dari belakang (komentar ZIP maksimal 64 KB).
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_557); i--) {
    if (u32(zip, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error(t('Bukan berkas Excel (.xlsx) yang valid'));
  const count = u16(zip, eocd + 10);
  let p = u32(zip, eocd + 16);
  const entries = new Map<string, Entry>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (p + 46 > zip.length || u32(zip, p) !== 0x02014b50) throw new Error(t('Berkas Excel rusak'));
    const nameLen = u16(zip, p + 28);
    const extraLen = u16(zip, p + 30);
    const commentLen = u16(zip, p + 32);
    const name = dec.decode(zip.subarray(p + 46, p + 46 + nameLen));
    entries.set(name, {
      method: u16(zip, p + 10),
      compSize: u32(zip, p + 20),
      size: u32(zip, p + 24),
      offset: u32(zip, p + 42),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function readEntry(
  zip: Uint8Array,
  e: Entry | undefined,
  inflate: InflateRaw,
): Promise<string | null> {
  if (!e) return null;
  if (e.size > MAX_ENTRY_BYTES) throw new Error(t('Berkas Excel terlalu besar'));
  const h = e.offset;
  if (h + 30 > zip.length || u32(zip, h) !== 0x04034b50) throw new Error(t('Berkas Excel rusak'));
  const start = h + 30 + u16(zip, h + 26) + u16(zip, h + 28);
  const raw = zip.subarray(start, start + e.compSize);
  let data: Uint8Array;
  if (e.method === 0) data = raw;
  else if (e.method === 8) data = await inflate(raw);
  else throw new Error(t('Kompresi Excel tidak didukung'));
  if (data.length > MAX_ENTRY_BYTES) throw new Error(t('Berkas Excel terlalu besar'));
  return new TextDecoder().decode(data);
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export function xmlDecode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1));
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    return ENTITIES[e.toLowerCase()] ?? '';
  });
}

/** Gabungkan semua <t>…</t> dalam satu potongan XML (teks kaya terbagi menjadi beberapa run). */
const textOf = (xml: string) =>
  [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => xmlDecode(m[1]!)).join('');

function sharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]!));
}

/** "AB12" -> indeks kolom 0-based (27). */
export function columnIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.toUpperCase()) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

/** Lokasi lembar pertama menurut workbook.xml + relasinya; cadangan: sheet1.xml. */
async function firstSheetPath(
  zip: Uint8Array,
  entries: Map<string, Entry>,
  inflate: InflateRaw,
): Promise<string> {
  const wb = await readEntry(zip, entries.get('xl/workbook.xml'), inflate);
  const rels = await readEntry(zip, entries.get('xl/_rels/workbook.xml.rels'), inflate);
  const rid = wb?.match(/<sheet\b[^>]*\br:id="([^"]+)"/)?.[1];
  if (rid && rels) {
    const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)]
      .map((m) => m[0])
      .find((tag) => tag.includes(`Id="${rid}"`));
    const target = rel?.match(/Target="([^"]+)"/)?.[1];
    if (target) {
      const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
      if (entries.has(path)) return path;
    }
  }
  return 'xl/worksheets/sheet1.xml';
}

/** Baca lembar pertama XLSX menjadi tabel teks (baris kosong di tengah dilewati). */
export async function readXlsx(bytes: Uint8Array, inflate: InflateRaw): Promise<string[][]> {
  const entries = readEntries(bytes);
  const strings = sharedStrings(
    await readEntry(bytes, entries.get('xl/sharedStrings.xml'), inflate),
  );
  const sheet = await readEntry(
    bytes,
    entries.get(await firstSheetPath(bytes, entries, inflate)),
    inflate,
  );
  if (!sheet) throw new Error(t('Lembar kerja tidak ditemukan di berkas Excel'));
  const rows: string[][] = [];
  for (const rm of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const cm of rm[1]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1]!;
      const body = cm[2] ?? '';
      const ref = attrs.match(/\br="([A-Z]+)\d+"/)?.[1];
      const type = attrs.match(/\bt="([^"]+)"/)?.[1] ?? 'n';
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value = '';
      if (type === 's') value = strings[Number(v)] ?? '';
      else if (type === 'inlineStr') value = textOf(body);
      else if (v !== undefined) value = xmlDecode(v);
      const col = ref ? columnIndex(ref) : row.length;
      while (row.length < col) row.push('');
      row[col] = value;
    }
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  return rows;
}
