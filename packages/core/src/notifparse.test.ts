import { describe, expect, it } from 'vitest';
import { extractAmount, parseNotification } from './notifparse';

const n = (packageName: string, title: string, text: string) => ({ packageName, title, text });

describe('extractAmount', () => {
  it('format rupiah Indonesia', () => {
    expect(extractAmount('Rp1.250.000')).toBe(1_250_000);
    expect(extractAmount('Rp 1.250.000,00')).toBe(1_250_000);
    expect(extractAmount('IDR 50.000')).toBe(50_000);
    expect(extractAmount('Rp75000')).toBe(75_000);
    // Gaya Inggris (myBCA); "12,355" tidak boleh terbaca 12.
    expect(extractAmount('IDR 12,355.00')).toBe(12_355);
    expect(extractAmount('IDR 12,355')).toBe(12_355);
    expect(extractAmount('IDR 1,250,000.00 di kategori')).toBe(1_250_000);
    expect(extractAmount('Rp100.000.00 ke')).toBe(100_000);
    expect(extractAmount('Rp 500,00.')).toBe(500);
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

/**
 * Contoh asli yang dibagikan publik (README moneytoring/moneytoring dan Tests.gs
 * ajamstilllearning/GOPAY-expense-tracker di GitHub), dengan nama dan nomor disamarkan.
 */
describe('contoh notifikasi asli', () => {
  const cases: [string, string, Record<string, unknown> | null][] = [
    [
      'com.bca.mybca.omni.android',
      'Pengeluaran sebesar IDR 12,355.00 di kategori Transfer Rekening.',
      { kind: 'expense', amount: 12_355, counterparty: 'Transfer Rekening', summary: true },
    ],
    [
      'ovo.id',
      'Top up sebesar Rp100.000 melalui BANK BRI, telah berhasil',
      { kind: 'income', amount: 100_000, topUp: true, counterparty: 'BANK BRI' },
    ],
    [
      'ovo.id',
      'Top up Rp 10.000 dari BSI - TOP UP telah berhasil',
      { kind: 'income', amount: 10_000, topUp: true },
    ],
    [
      'ovo.id',
      'BUDI mengirimkan dana sebesar Rp 10.000 melalui aplikasi OVO',
      { kind: 'income', amount: 10_000, topUp: false },
    ],
    [
      'ovo.id',
      'Transfer Rp100.000.00 ke BUDI berhasil. Kamu dikenakan biaya transaksi Rp5.000',
      { kind: 'expense', amount: 100_000, topUp: false },
    ],
    [
      'ovo.id',
      'Rp1.000 telah dipotong dari OVO Cash untuk biaya top up dari BANK BRI',
      { kind: 'expense', amount: 1_000, topUp: false, counterparty: '' },
    ],
    [
      'id.co.bri.brimo',
      '08/12/2022 11:23:48 - Transaksi Top Up OVO 0899 sebesar Rp20.000,00 BERHASIL. Info lebih lanjut hubungi Call Center BRI 14017',
      { kind: 'expense', amount: 20_000, topUp: true, counterparty: 'OVO' },
    ],
    [
      'id.dana',
      'Berhasil top up saldo Rp20.000 dari BRI BANK RAKYAT INDONESIA. Lihat detailnya di sini!',
      { kind: 'income', amount: 20_000, topUp: true, counterparty: 'BRI BANK RAKYAT INDONESIA' },
    ],
    [
      'com.gojek.app',
      'Top up saldo sebesar Rp10.000 via ATM Bersama Permata berhasil.',
      { kind: 'income', amount: 10_000, topUp: true },
    ],
    [
      'com.shopee.id',
      'ABC sebesar Rp10.000 telah ditambahkan ke ShopeePay-mu. Saldo saat ini Rp140.329',
      { kind: 'income', amount: 10_000, topUp: true },
    ],
    [
      'com.gojek.app',
      'Pembayaran Rp15.000 ke Warung Bu Sri berhasil',
      { kind: 'expense', amount: 15_000, counterparty: 'Warung Bu Sri' },
    ],
    [
      'com.gojek.app',
      'Kamu bayar Rp1.250.000 di Toko Maju Jaya.',
      { kind: 'expense', amount: 1_250_000, counterparty: 'Toko Maju Jaya' },
    ],
    [
      'com.gojek.app',
      'Berhasil! Rp15.000 terkirim untuk Warung Bu Sri',
      { kind: 'expense', amount: 15_000, counterparty: 'Warung Bu Sri' },
    ],
    ['com.shopee.id', 'pembayaran diterima Rp 12.500', { kind: 'income', amount: 12_500 }],
    [
      'id.dana',
      'Kamu menerima uang Rp1000 dari Budi',
      { kind: 'income', amount: 1_000, counterparty: 'Budi' },
    ],
    ['id.dana', 'Pembayaran Rp15.000 ke Warung gagal', null],
  ];
  it.each(cases)('%s: %s', (pkg, text, want) => {
    const got = parseNotification(n(pkg, 'Info', text));
    if (want) expect(got).toMatchObject(want);
    else expect(got).toBeNull();
  });
});

describe('Catatan Finansial myBCA (turunan dari satu contoh asli)', () => {
  const read = (text: string) =>
    parseNotification(n('com.bca.mybca.omni.android', 'Catatan Finansial', text));
  it('nama kategori tidak ikut menentukan arah atau membuatnya diabaikan', () => {
    expect(read('Pengeluaran sebesar IDR 50,000.00 di kategori Kartu Kredit.')).toMatchObject({
      kind: 'expense',
      amount: 50_000,
    });
    expect(read('Pemasukan sebesar IDR 1,500,000.00 di kategori Cashback.')).toMatchObject({
      kind: 'income',
      amount: 1_500_000,
    });
  });
  it('rekap tanpa kategori bukan transaksi', () => {
    expect(read('Total pengeluaran bulan ini IDR 2,000,000.00')).toBeNull();
  });
});
