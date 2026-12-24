import { expect, it } from 'vitest';
import { parseQuickEntry } from './quick';
import { spokenToQuick } from './spoken';

it.each([
  ['Bensin dua puluh ribu', 'Bensin 20000'],
  ['bensin 20.000 BCA.', 'bensin 20.000 BCA'],
  ['bensin 20 ribu', 'bensin 20000'],
  ['makan Rp25.000', 'makan 25.000'],
  ['makan lima belas ribu lima ratus', 'makan 15500'],
  ['belanja seratus dua puluh lima ribu rupiah', 'belanja 125000'],
  ['gaji satu setengah juta', 'gaji 1500000'],
  ['gaji 5 juta 250 ribu', 'gaji 5250000'],
  ['parkir seribu', 'parkir 1000'],
  ['bayar kos sejuta dua ratus ribu', 'bayar kos 1200000'],
  ['transfer seratus ribu bca ke tunai', 'transfer 100000 bca ke tunai'],
  ['dua nasi goreng tiga puluh ribu', 'dua nasi goreng 30000'],
  ['coffee twenty five thousand', 'coffee 25000'],
  ['tidak ada angka', 'tidak ada angka'],
])('%s', (said, want) => {
  const got = spokenToQuick(said);
  if (said.includes('Rp25')) expect(parseQuickEntry(got, [], [])?.amount).toBe(25_000);
  else expect(got).toBe(want);
});
