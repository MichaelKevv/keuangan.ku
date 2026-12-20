/** UUIDv7 (RFC 9562): 48-bit timestamp ms + acak. Urut waktu, dibuat di klien (aman offline). */
export function uuidv7(nowMs: number = Date.now()): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);

  const t = BigInt(nowMs);
  for (let i = 0; i < 6; i++) {
    b[i] = Number((t >> BigInt(8 * (5 - i))) & 0xffn);
  }
  b[6] = (b[6]! & 0x0f) | 0x70; // versi 7
  b[8] = (b[8]! & 0x3f) | 0x80; // varian RFC

  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
