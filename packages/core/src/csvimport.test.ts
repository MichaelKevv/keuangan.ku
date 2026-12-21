import { describe, expect, it } from 'vitest';
import { parseCsv, parseTransactionCsv, transactionsToCsv } from './index';

describe('parseCsv', () => {
  it('sel biasa, CRLF dan LF, BOM, baris kosong di ujung', () => {
    expect(parseCsv('﻿a,b\r\nc,d\n\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });
  it('kutip: koma, baris baru, dan "" di dalam sel', () => {
    expect(parseCsv('"a,b","x\ny","say ""hi"""\r\n1,2,3')).toEqual([
      ['a,b', 'x\ny', 'say "hi"'],
      ['1', '2', '3'],
    ]);
  });
  it('sel kosong dipertahankan; berkas tanpa baris baru di akhir', () => {
    expect(parseCsv(',,x')).toEqual([['', '', 'x']]);
    expect(parseCsv('a,,\n')).toEqual([['a', '', '']]);
    expect(parseCsv('')).toEqual([]);
  });
});

const HEADER = 'Tanggal (WIB),Jenis,Nominal (Rp),Dompet,Dompet tujuan,Kategori,Catatan';

describe('parseTransactionCsv', () => {
  it('baris valid: pemasukan, pengeluaran, transfer', () => {
    const r = parseTransactionCsv(
      `${HEADER}\r\n2026-12-21 08:30,Pengeluaran,20000,BCA,,Transport,bensin\r\n2026-12-21 09:00,Pemasukan,5000000,BCA,,Gaji,\r\n2026-12-22 10:00,Transfer,100000,BCA,Tunai,,\r\n`,
    );
    expect(r.errors).toEqual([]);
    expect(r.rows).toHaveLength(3);
    expect(r.rows[0]).toEqual({
      occurredAt: Date.parse('2026-12-21T08:30:00+07:00'),
      kind: 'expense',
      amount: 20_000,
      wallet: 'BCA',
      toWallet: '',
      category: 'Transport',
      note: 'bensin',
    });
    expect(r.rows[2]).toMatchObject({
      kind: 'transfer',
      wallet: 'BCA',
      toWallet: 'Tunai',
      category: '',
    });
  });

  it('header salah ditolak dengan pesan', () => {
    const r = parseTransactionCsv('a,b,c\n1,2,3');
    expect(r.rows).toEqual([]);
    expect(r.errors[0]).toContain('Format tidak dikenali');
    expect(parseTransactionCsv('').errors).toHaveLength(1);
  });

  it('baris rusak dilewati, yang valid tetap masuk, dengan nomor baris', () => {
    const r = parseTransactionCsv(
      [
        HEADER,
        '2026-02-31 08:00,Pengeluaran,1000,BCA,,,x', // tanggal tak ada
        '2026-12-21 08:00,Belanja,1000,BCA,,,x', // jenis
        '2026-12-21 08:00,Pengeluaran,-5,BCA,,,x', // nominal
        '2026-12-21 08:00,Pengeluaran,1.5,BCA,,,x', // pecahan
        '2026-12-21 08:00,Pengeluaran,1000,,,,x', // dompet kosong
        '2026-12-21 08:00,Transfer,1000,BCA,BCA,,x', // tujuan sama
        '2026-12-21 08:00,Pengeluaran,1000,BCA,,,ok',
      ].join('\n'),
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]!.note).toBe('ok');
    expect(r.errors.map((e) => e.split(':')[0])).toEqual([
      'Baris 2',
      'Baris 3',
      'Baris 4',
      'Baris 5',
      'Baris 6',
      'Baris 7',
    ]);
  });

  it('putaran ekspor -> impor mengembalikan data yang sama, termasuk teks berbahaya/berkoma', () => {
    const wallets = [
      { id: 'w1', name: 'BCA' },
      { id: 'w2', name: 'Tunai, utama' },
    ];
    const cats = [{ id: 'c1', name: 'Makan "enak"' }];
    const at = Date.parse('2026-12-21T08:30:00+07:00');
    const txs = [
      {
        kind: 'expense' as const,
        amount: 12_500,
        walletId: 'w2',
        toWalletId: null,
        categoryId: 'c1',
        note: '=HYPERLINK("http://x")',
        occurredAt: at,
        deletedAt: null,
      },
      {
        kind: 'transfer' as const,
        amount: 1,
        walletId: 'w1',
        toWalletId: 'w2',
        categoryId: null,
        note: 'baris\nbaru, dan "kutip"',
        occurredAt: at + 60_000,
        deletedAt: null,
      },
    ];
    const r = parseTransactionCsv(transactionsToCsv(txs, wallets, cats));
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toMatchObject({
      wallet: 'Tunai, utama',
      category: 'Makan "enak"',
      note: '=HYPERLINK("http://x")', // awalan pengaman ekspor dibuang saat impor
      amount: 12_500,
      occurredAt: at,
    });
    expect(r.rows[1]).toMatchObject({ kind: 'transfer', note: 'baris\nbaru, dan "kutip"' });
  });

  it('batas ukuran', () => {
    const many = HEADER + '\n' + '2026-12-21 08:00,Pengeluaran,1,BCA,,,\n'.repeat(20_001);
    expect(parseTransactionCsv(many).errors[0]).toContain('Terlalu banyak');
  });
});
