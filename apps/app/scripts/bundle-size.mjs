// Ukuran JS awal per rute (gzip): entry + layout + node halaman, mengikuti import statis saja.
// Chunk lazy (import dinamis) tidak dihitung karena tidak dimuat saat rute dibuka.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const LIMIT = 100 * 1024;
const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const clientDir = join(root, '.svelte-kit/output/client');
const manifest = JSON.parse(readFileSync(join(clientDir, '.vite/manifest.json'), 'utf8'));

const gz = new Map();
const size = (file) => {
  if (!gz.has(file))
    gz.set(file, gzipSync(readFileSync(join(clientDir, file)), { level: 9 }).length);
  return gz.get(file);
};

function closure(key, seen = new Set()) {
  const item = manifest[key];
  if (!item || seen.has(key)) return seen;
  seen.add(key);
  for (const dep of item.imports ?? []) closure(dep, seen);
  return seen;
}

const entries = Object.entries(manifest);
const base = new Set();
for (const [key, v] of entries)
  if (v.isEntry && /^entry\/(start|app)/.test(v.name ?? '')) closure(key, base);

const nodes = entries.filter(([, v]) => /^nodes\//.test(v.name ?? ''));
const layout = nodes.find(([, v]) => v.name === 'nodes/0');
const pages = nodes.filter(([, v]) => v !== layout?.[1] && v.name !== 'nodes/1');
const files = (keys) => new Set([...keys].map((k) => manifest[k].file));

let worst = 0;
for (const [key, v] of pages) {
  const keys = new Set(base);
  if (layout) closure(layout[0], keys);
  closure(key, keys);
  const total = [...files(keys)].reduce((s, f) => s + size(f), 0);
  worst = Math.max(worst, total);
  console.log(`${v.name.padEnd(10)} ${(total / 1024).toFixed(1)} KB gzip`);
}
console.log(`Terbesar: ${(worst / 1024).toFixed(1)} KB gzip (batas ${LIMIT / 1024} KB)`);
if (worst > LIMIT) process.exit(1);
