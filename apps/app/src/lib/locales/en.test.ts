import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SEED_NAMES } from '../repo';
import en from './en';

// Kumpulkan semua kunci terjemahan dari kode: _('...'), t('...'), tc('konteks', '...').
const ROOTS = [
  join(__dirname, '..', '..'),
  join(__dirname, '..', '..', '..', '..', '..', 'packages', 'core', 'src'),
];
const files: string[] = [];
function walk(dir: string) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== 'node_modules' && name !== 'locales') walk(p);
    } else if (/\.(ts|svelte)$/.test(name) && !/\.test\.ts$/.test(name)) files.push(p);
  }
}
ROOTS.forEach(walk);

const STR = String.raw`(['"])((?:\\.|(?!\1).)*)\1`;
const CALL = new RegExp(String.raw`(?<![\w.])(?:_|t)\(\s*` + STR, 'g');
const CTX = new RegExp(
  String.raw`(?<![\w.])tc\(\s*` + STR + String.raw`\s*,\s*(['"])((?:\\.|(?!\3).)*)\3`,
  'g',
);
const unquote = (q: string, body: string) =>
  q === '"' ? (JSON.parse(`"${body}"`) as string) : body.replace(/\\(.)/g, '$1');

function usedKeys(): Map<string, string> {
  const keys = new Map<string, string>();
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(CALL)) keys.set(unquote(m[1]!, m[2]!), f);
    for (const m of src.matchAll(CTX))
      keys.set(`${unquote(m[1]!, m[2]!)}|${unquote(m[3]!, m[4]!)}`, f);
  }
  return keys;
}

const placeholders = (s: string) => [...s.matchAll(/\{\d\}/g)].map((m) => m[0]).sort();

describe('kamus bahasa Inggris', () => {
  const keys = usedKeys();

  it('menemukan teks yang diterjemahkan di kode', () => {
    expect(keys.size).toBeGreaterThan(300);
  });

  it('setiap teks di kode punya terjemahan', () => {
    const missing = [...keys].filter(([k]) => !(k in en)).map(([k, f]) => `${k}  (${f})`);
    expect(missing).toEqual([]);
  });

  it('setiap nama dompet/kategori bawaan punya terjemahan', () => {
    expect(SEED_NAMES.filter((n) => !(`seed|${n}` in en))).toEqual([]);
  });

  it('placeholder {n} sama di sumber dan terjemahan', () => {
    const wrong = Object.entries(en).filter(
      ([k, v]) => placeholders(k.slice(k.indexOf('|') + 1)).join() !== placeholders(v).join(),
    );
    expect(wrong).toEqual([]);
  });
});
