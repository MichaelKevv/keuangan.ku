import { isNewerVersion } from '@tl/core';

/**
 * Versi baru APK. Di luar Play Store tidak ada yang memberi tahu pengguna, jadi aplikasi menanyakan rilis
 * terbaru ke GitHub paling sering sekali sehari. Tidak ada data pengguna yang dikirim.
 */
const REPO = 'MichaelKevv/secukupnya';
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const DOWNLOADS = `https://github.com/${REPO}/releases/`;
const KEY = 'update';
const DAY_MS = 86_400_000;

export interface Update {
  version: string;
  url: string;
}
interface Cache {
  at: number;
  latest?: Update;
  /** Versi yang sudah ditutup pengguna. */
  skipped?: string;
}

const load = (): Cache => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Cache | null) ?? { at: 0 };
  } catch {
    return { at: 0 };
  }
};
const save = (c: Cache) => localStorage.setItem(KEY, JSON.stringify(c));

export async function findUpdate(
  current: string,
  now = Date.now(),
  fetchImpl: typeof fetch = fetch,
): Promise<Update | null> {
  let cache = load();
  if (now - cache.at >= DAY_MS || now < cache.at) {
    try {
      const res = await fetchImpl(API, { headers: { accept: 'application/vnd.github+json' } });
      if (res.ok) {
        const r = (await res.json()) as {
          tag_name?: string;
          assets?: { name?: string; browser_download_url?: string }[];
        };
        const url = r.assets?.find((a) => a.name?.endsWith('.apk'))?.browser_download_url;
        // Hanya berkas dari repo ini yang boleh dibuka.
        if (r.tag_name && url?.startsWith(DOWNLOADS)) {
          cache = { ...cache, at: now, latest: { version: r.tag_name.replace(/^v/, ''), url } };
          save(cache);
        }
      }
    } catch {
      /* offline: pakai hasil terakhir */
    }
  }
  const { latest, skipped } = cache;
  return latest && latest.version !== skipped && isNewerVersion(latest.version, current)
    ? latest
    : null;
}

export const skipUpdate = (version: string): void => save({ ...load(), skipped: version });
