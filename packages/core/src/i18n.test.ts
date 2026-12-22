import { afterEach, describe, expect, it } from 'vitest';
import { dateLocale, lang, setDictionary, t, tc } from './i18n';
import { dayLabel } from './feed';
import { limitMessage } from './plan';

afterEach(() => setDictionary('id', null));

describe('i18n', () => {
  it('tanpa kamus: teks Indonesia apa adanya, placeholder diisi', () => {
    expect(t('Simpan')).toBe('Simpan');
    expect(t('Hapus {0}?', 'BCA')).toBe('Hapus BCA?');
    expect(t('{1} dari {0}', 'a', 2)).toBe('2 dari a');
    expect(t('Sisa {0} {1}', 3)).toBe('Sisa 3 {1}'); // argumen kurang: placeholder dibiarkan
    expect(lang()).toBe('id');
    expect(dateLocale()).toBe('id-ID');
  });

  it('dengan kamus: terjemahan, fallback ke kunci bila belum ada', () => {
    setDictionary('en', { Simpan: 'Save', 'Hapus {0}?': 'Delete {0}?' });
    expect(t('Simpan')).toBe('Save');
    expect(t('Hapus {0}?', 'BCA')).toBe('Delete BCA?');
    expect(t('Belum diterjemahkan')).toBe('Belum diterjemahkan');
    expect(lang()).toBe('en');
    expect(dateLocale()).toBe('en-GB');
  });

  it('tc memakai kunci berkonteks dan jatuh ke teks biasa', () => {
    expect(tc('akun', 'Keluar')).toBe('Keluar');
    setDictionary('en', { Keluar: 'Out', 'akun|Keluar': 'Sign out' });
    expect(tc('akun', 'Keluar')).toBe('Sign out');
    expect(t('Keluar')).toBe('Out');
  });

  it('bahasa id selalu tanpa kamus', () => {
    setDictionary('id', { Simpan: 'Save' });
    expect(t('Simpan')).toBe('Simpan');
  });

  it('teks dari core ikut diterjemahkan', () => {
    const now = Date.parse('2026-12-22T10:00:00+07:00');
    setDictionary('en', {
      'Hari ini': 'Today',
      Des: 'Dec',
      'dompet aktif': 'active wallets',
      'Paket gratis maksimal {0} {1}. Buka Premium di Profil untuk tanpa batas.':
        'The free plan allows up to {0} {1}.',
    });
    expect(dayLabel('2026-12-22', now)).toBe('Today');
    expect(dayLabel('2026-12-01', now)).toBe('1 Dec');
    expect(limitMessage('wallets')).toBe('The free plan allows up to 3 active wallets.');
  });
});
