import { afterEach, describe, expect, it, vi } from 'vitest';

const save = vi.fn();
vi.mock('@capacitor/core', () => ({ registerPlugin: () => ({ save }) }));
import { downloadBytes, downloadText } from './download';

afterEach(() => {
  vi.unstubAllGlobals();
  save.mockReset();
});
const native = () => vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
const decode = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

describe('simpan berkas di APK', () => {
  it('isi sampai utuh ke native, termasuk emoji dan berkas besar', async () => {
    native();
    save.mockResolvedValue({ saved: true });
    const text = '{"icon":"🍜","n":"é"}'.repeat(5000);
    expect(await downloadText('cadangan.json', text, 'application/json')).toBe(true);
    const arg = save.mock.calls[0]![0] as { name: string; type: string; data: string };
    expect(arg).toMatchObject({ name: 'cadangan.json', type: 'application/json' });
    expect(new TextDecoder().decode(decode(arg.data)) === text).toBe(true);
  });

  it('parameter MIME dibuang; dibatalkan = false; gagal tulis = Error', async () => {
    native();
    save.mockResolvedValueOnce({ saved: false });
    expect(await downloadBytes('a.csv', new Uint8Array([1]), 'text/csv;charset=utf-8')).toBe(false);
    expect(save.mock.calls[0]![0]).toMatchObject({ type: 'text/csv', data: 'AQ==' });
    save.mockRejectedValueOnce(new Error('disk'));
    await expect(downloadBytes('a', new Uint8Array(), 'text/csv')).rejects.toThrow(
      /gagal disimpan/,
    );
  });
});

describe('simpan berkas di web', () => {
  it('memakai unduhan browser, bukan native', async () => {
    const a = { href: '', download: '', click: vi.fn() };
    vi.stubGlobal('document', { createElement: () => a });
    expect(await downloadText('x.csv', 'a,b', 'text/csv')).toBe(true);
    expect(a.click).toHaveBeenCalledOnce();
    expect(a.download).toBe('x.csv');
    expect(save).not.toHaveBeenCalled();
  });
});
