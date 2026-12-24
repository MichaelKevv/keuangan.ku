import { describe, expect, it } from 'vitest';
import {
  amountTextOf,
  caretAfter,
  groupsWhileTyping,
  pressDigits,
  typeAmount,
} from './amountinput';
import { editableAmount } from './currency';
import { evalMoneyExpr } from './calc';
import { parseAmount, parseMoneyInput } from './money';

const EMPTY = { text: '', auto: true };
/** Ketik karakter satu per satu di akhir kolom; "<" = hapus mundur. */
const type = (keys: string, from = EMPTY) =>
  [...keys].reduce((s, k) => typeAmount(s, k === '<' ? s.text.slice(0, -1) : s.text + k), from);

describe('typeAmount', () => {
  it('memberi titik ribuan saat mengetik dan menghapus', () => {
    expect(type('50000').text).toBe('50.000');
    expect(type('1250000').text).toBe('1.250.000');
    expect(type('1250000<').text).toBe('125.000');
    expect(type('1000<').text).toBe('100');
    expect(type('0500').text).toBe('500');
    expect(type('5<').text).toBe('');
  });

  it('nilai yang terbaca selalu sama dengan yang diketik, dengan atau tanpa sufiks', () => {
    for (const s of [
      '50000',
      '1500rb',
      '1000k',
      '15rb',
      '1500 rb',
      '2jt',
      '1,5jt',
      '1.5jt',
      '1.250jt',
    ])
      expect([s, parseAmount(type(s).text)]).toEqual([s, parseAmount(s)]);
    expect(type('1500rb').text).toBe('1500rb');
    expect(type('1500rb<<').text).toBe('1.500');
  });

  it('titik yang diketik sendiri tidak diutak-atik', () => {
    expect(type('1.5').text).toBe('1.5');
    expect(type('1.5<<').text).toBe('1');
    expect(type('50.000').text).toBe('50.000');
    expect(type('50.0000').text).toBe('500.000');
  });

  it('menempel teks menggantikan isi lama tanpa mengubah artinya', () => {
    const old = type('50000');
    for (const s of ['1.5jt', '1.500.000', '75000', '1.5', 'Rp 20.000'])
      expect([s, parseAmount(typeAmount(old, s).text)]).toEqual([s, parseAmount(s)]);
    expect(typeAmount(old, '75000').text).toBe('75.000');
  });

  it('mengubah di tengah angka', () => {
    expect(typeAmount(type('50000'), '509.000').text).toBe('509.000');
    expect(typeAmount(type('1250000'), '1.50.000').text).toBe('150.000');
  });
});

describe('caretAfter', () => {
  it('kursor tetap di belakang digit yang sama', () => {
    expect(caretAfter('5000', 4, '5.000')).toBe(5);
    expect(caretAfter('5900.000', 2, '5.900.000')).toBe(3);
    expect(caretAfter('1500', 1, '1.500')).toBe(1);
    expect(caretAfter('', 0, '')).toBe(0);
  });
});

describe('editableAmount', () => {
  it('bolak-balik dengan parseMoneyInput', () => {
    expect(editableAmount(1_250_000)).toBe('1.250.000');
    expect(editableAmount(1500, 'JPY')).toBe('1.500');
    expect(editableAmount(1250, 'USD')).toBe('12.50');
    for (const c of ['IDR', 'JPY', 'USD'])
      expect(parseMoneyInput(editableAmount(1_234_567, c), c)).toBe(1_234_567);
    expect(groupsWhileTyping('IDR')).toBe(true);
    expect(groupsWhileTyping('USD')).toBe(false);
  });
});

describe('keypad', () => {
  const press = (...keys: (string | null)[]) =>
    keys.reduce<string>((e, k) => (k === '+' || k === '-' ? e + k : pressDigits(e, k)), '');

  it('memberi titik per suku ekspresi', () => {
    expect(press('5', '0', '000')).toBe('50.000');
    expect(press('15', '000', '+', '2', '500')).toBe('15.000+2.500');
    expect(evalMoneyExpr(press('15', '000', '+', '2', '500'))).toBe(17_500);
    expect(press('1', '000', null)).toBe('100');
    expect(press('1', '000', '+', null)).toBe('1.000');
  });

  it('huruf yang diketik setelah hasil keypad tidak salah dibaca', () => {
    const e = '1.500+2.000';
    expect(evalMoneyExpr(typeAmount(amountTextOf(e), e + 'rb').text)).toBe(2_001_500);
    expect(amountTextOf('1.5jt').auto).toBe(false);
  });
});
