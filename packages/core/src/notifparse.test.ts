import { describe, expect, it } from 'vitest';
import { extractAmount, parseNotification } from './notifparse';

const n = (packageName: string, title: string, text: string) => ({ packageName, title, text });

describe('extractAmount', () => {
  it('format rupiah Indonesia', () => {
    expect(extractAmount('Rp1.250.000')).toBe(1_250_000);
    expect(extractAmount('Rp 1.250.000,00')).toBe(1_250_000);
    expect(extractAmount('IDR 50.000')).toBe(50_000);
    expect(extractAmount('Rp75000')).toBe(75_000);
    expect(extractAmount('tidak ada angka')).toBeNull();
    expect(extractAmount('Rp0')).toBeNull();
  });
});

describe('parseNotification', () => {
  it('transfer masuk dan pembayaran keluar', () => {
    const inc = parseNotification(
      n('com.bca', 'BCA mobile', 'Transfer masuk Rp1.500.000 dari BUDI SANTOSO'),
    );
    expect(inc).toMatchObject({ kind: 'income', amount: 1_500_000, source: 'BCA' });
    expect(inc?.counterparty).toBe('BUDI SANTOSO');

    const exp = parseNotification(
      n('com.gojek.app', 'GoPay', 'Pembayaran berhasil Rp25.000 ke Kopi Kenangan'),
    );
    expect(exp).toMatchObject({ kind: 'expense', amount: 25_000, source: 'GoPay' });
    expect(exp?.counterparty).toBe('Kopi Kenangan');
  });

  it('paket tidak dikenal diabaikan (tidak membaca aplikasi lain)', () => {
    expect(parseNotification(n('com.whatsapp', 'Budi', 'Transfer masuk Rp50.000'))).toBeNull();
  });

  it('OTP/promo/cashback tidak dicatat', () => {
    expect(
      parseNotification(n('id.dana', 'DANA', 'Kode OTP Anda 123456 untuk Rp50.000')),
    ).toBeNull();
    expect(
      parseNotification(n('id.dana', 'Promo', 'Dapatkan cashback Rp10.000 untuk pembayaran')),
    ).toBeNull();
  });

  it('arah tidak jelas atau bertentangan = null (lebih baik lewat daripada salah)', () => {
    expect(parseNotification(n('com.bca', 'Info', 'Saldo Anda Rp1.000.000'))).toBeNull();
    expect(
      parseNotification(n('com.bca', 'Info', 'Transfer masuk dan pembayaran Rp10.000')),
    ).toBeNull();
  });

  it('tanpa nominal = null', () => {
    expect(parseNotification(n('com.bca', 'BCA', 'Transfer masuk berhasil'))).toBeNull();
  });

  it('fingerprint sama untuk notifikasi kembar', () => {
    const a = parseNotification(n('ovo.id', 'OVO', 'Pembayaran berhasil Rp15.000 ke Warung A'));
    const b = parseNotification(n('ovo.id', 'OVO', 'Pembayaran berhasil Rp15.000 ke Warung A'));
    expect(a?.fingerprint).toBe(b?.fingerprint);
  });
});
