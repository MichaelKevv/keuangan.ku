import { beforeEach, expect, it, vi } from 'vitest';
import { findUpdate, skipUpdate } from './updates';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-25T00:00:00Z');
const APK =
  'https://github.com/MichaelKevv/secukupnya/releases/download/v0.5.0/secukupnya-0.5.0.apk';
const github = (tag = 'v0.5.0', url = APK) =>
  vi.fn<typeof fetch>(async () =>
    Response.json({
      tag_name: tag,
      assets: [{ name: 'secukupnya-0.5.0.apk', browser_download_url: url }],
    }),
  );

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => m.set(k, v),
  });
});

it('memberi tahu versi yang lebih baru dan bertanya paling sering sekali sehari', async () => {
  const f = github();
  expect(await findUpdate('0.4.1', NOW, f)).toEqual({ version: '0.5.0', url: APK });
  expect(await findUpdate('0.4.1', NOW + DAY - 1, f)).not.toBeNull();
  expect(f).toHaveBeenCalledTimes(1);
  await findUpdate('0.4.1', NOW + DAY, f);
  expect(f).toHaveBeenCalledTimes(2);
});

it('diam bila sudah terbaru, sudah ditutup, atau offline', async () => {
  expect(await findUpdate('0.5.0', NOW, github())).toBeNull();
  skipUpdate('0.5.0');
  expect(await findUpdate('0.4.1', NOW, github())).toBeNull();
  const down = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'));
  expect(await findUpdate('0.4.1', NOW + 9 * DAY, down)).toBeNull();
});

it('menolak alamat unduhan di luar repo sendiri', async () => {
  expect(
    await findUpdate('0.4.1', NOW, github('v9.0.0', 'https://jahat.example/x.apk')),
  ).toBeNull();
});
