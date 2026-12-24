import { afterEach, describe, expect, it, vi } from 'vitest';

const open = vi.fn();
vi.mock('@capacitor/core', () => ({ registerPlugin: () => ({ open }) }));
import { filePicker } from './pickfile';

afterEach(() => {
  vi.unstubAllGlobals();
  open.mockReset();
});
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const click = () => ({ preventDefault: vi.fn() }) as unknown as MouseEvent;

describe('pilih berkas di APK', () => {
  const native = () => vi.stubGlobal('Capacitor', { isNativePlatform: () => true });

  it('isi dibaca native dan sampai utuh, termasuk emoji', async () => {
    native();
    const text = '{"icon":"🍜","n":"é"}'.repeat(5000);
    open.mockResolvedValue({ name: 'cadangan.json', data: b64(text) });
    const got: string[] = [];
    const fail = vi.fn();
    const p = filePicker(
      ['application/json'],
      async (f) => void got.push(f.name, await f.text()),
      fail,
    );
    const e = click();
    p.onclick(e);
    await vi.waitFor(() => expect(got).toHaveLength(2));
    expect(e.preventDefault).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledWith({ types: ['application/json'] });
    expect(got[0]).toBe('cadangan.json');
    expect(got[1] === text).toBe(true);
    expect(fail).not.toHaveBeenCalled();
  });

  it('batal = tidak terjadi apa-apa; gagal baca = pesan; ketukan ganda hanya membuka satu dialog', async () => {
    native();
    const onFile = vi.fn();
    const fail = vi.fn();
    const p = filePicker(['text/csv'], onFile, fail);
    open.mockResolvedValueOnce({ cancelled: true });
    p.onclick(click());
    p.onclick(click());
    await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
    await new Promise((r) => setTimeout(r, 0));
    expect(onFile).not.toHaveBeenCalled();
    open.mockRejectedValueOnce(new Error('io'));
    p.onclick(click());
    await vi.waitFor(() => expect(fail).toHaveBeenCalledOnce());
    expect((fail.mock.calls[0]![0] as Error).message).toMatch(/tidak bisa dibaca/);
  });
});

describe('pilih berkas di web', () => {
  it('memakai input browser, dan mengosongkannya baru setelah isi dibaca', async () => {
    const e = click();
    const input = { files: [new File(['abc'], 'a.csv')], value: 'a.csv' };
    let during = '';
    const p = filePicker(
      ['text/csv'],
      async (f) => void (during = `${await f.text()}|${input.value}`),
      vi.fn(),
    );
    p.onclick(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
    await p.onchange({ currentTarget: input } as unknown as Event);
    expect(during).toBe('abc|a.csv');
    expect(input.value).toBe('');
    expect(open).not.toHaveBeenCalled();
  });
});
