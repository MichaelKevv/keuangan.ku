import { describe, expect, it } from 'vitest';
import { extractDate, parseReceipt, receiptText } from './receipt';

describe('extractDate', () => {
  it('berbagai format', () => {
    expect(extractDate('Tgl 05/03/2026 14:22')).toBe('2026-03-05');
    expect(extractDate('5-3-26')).toBe('2026-03-05');
    expect(extractDate('12 Agustus 2026')).toBe('2026-08-12');
    expect(extractDate('3 Des 2026')).toBe('2026-12-03');
  });
  it('tanggal mustahil ditolak', () => {
    expect(extractDate('31/02/2026')).toBeNull();
    expect(extractDate('10/13/2026')).toBeNull();
    expect(extractDate('tidak ada')).toBeNull();
  });
});

describe('parseReceipt', () => {
  const struk = `INDOMARET CIPETE
Jl. Fatmawati No. 12
05/03/2026 14:22
Aqua 600ml        4.000
Roti Tawar       16.500
Subtotal         20.500
PPN               2.255
TOTAL            22.755
Tunai            50.000
Kembali          27.245`;

  it('mengambil total (bukan subtotal/tunai/kembali), tanggal, dan toko', () => {
    expect(parseReceipt(struk)).toEqual({
      merchant: 'INDOMARET CIPETE',
      total: 22_755,
      date: '2026-03-05',
    });
  });
  it('tanpa kata total memakai angka terbesar', () => {
    expect(parseReceipt('Warung Bu Tini\nNasi Rp15.000\nTeh Rp5.000\nRp20.000').total).toBe(20_000);
  });
  it('kosong aman', () => {
    expect(parseReceipt('')).toEqual({ merchant: '', total: null, date: null });
  });
});

describe('struk dari OCR', () => {
  it('menyatukan kolom kanan dengan barisnya', () => {
    const line = (text: string, left: number, top: number) => ({
      text,
      left,
      right: left + text.length * 10,
      top,
      bottom: top + 20,
    });
    // ML Kit mengembalikan blok kiri dulu, baru blok nominal.
    const text = receiptText([
      line('ALFAMART', 10, 0),
      line('SUBTOTAL', 10, 100),
      line('TOTAL', 10, 131),
      line('TUNAI', 10, 160),
      line('45.500', 300, 103),
      line('45.500', 300, 128),
      line('100.000', 300, 158),
    ]);
    expect(text.split('\n')).toEqual([
      'ALFAMART',
      'SUBTOTAL 45.500',
      'TOTAL 45.500',
      'TUNAI 100.000',
    ]);
    expect(parseReceipt(text).total).toBe(45_500);
  });
  it('foto miring dan angka 0 yang terbaca huruf O (keluaran ML Kit apa adanya)', () => {
    const rows: [string, number, number, number][] = [
      ['INDOMARET', 67, 84, 127],
      ['JL. CONTOH NO. 1 JAKARTA', 65, 145, 179],
      ['24/12/2026 18:32', 66, 196, 228],
      ['ROTI TAWAR', 72, 415, 444],
      ['SUBTOTAL', 76, 541, 568],
      ['DISKON', 77, 603, 629],
      ['TOTAL', 78, 668, 692],
      ['TUNAI', 79, 727, 754],
      ['KEMBALI', 82, 788, 816],
      ['18.500', 745, 400, 427],
      ['29.500', 747, 523, 551],
      ['-2.000', 753, 586, 612],
      ['27.50O', 750, 648, 674],
      ['50.000', 753, 710, 735],
      ['22.500', 754, 771, 798],
    ];
    const text = receiptText(
      rows.map(([t, left, top, bottom]) => ({
        text: t,
        left,
        right: left + t.length * 18,
        top,
        bottom,
        angle: -1.5,
      })),
    );
    expect(text).toContain('SUBTOTAL 29.500\nDISKON -2.000\nTOTAL 27.50O\nTUNAI 50.000');
    expect(parseReceipt(text)).toEqual({
      merchant: 'INDOMARET',
      total: 27_500,
      date: '2026-12-24',
    });
  });
  it('koma sebagai pemisah ribuan, dan tunai tidak pernah dianggap total', () => {
    expect(parseReceipt('TOTAL BELANJA : 25,500').total).toBe(25_500);
    expect(parseReceipt('TOTAL Rp 45.000,00').total).toBe(45_000);
    expect(parseReceipt('Rp 20.000\nTUNAI Rp 50.000').total).toBe(20_000);
    expect(parseReceipt('TOTAL ITEM 3\nTOTAL 12.000').total).toBe(12_000);
  });

  // Kotak dan sudut asli dari ML Kit untuk foto miring; untuk angka pendek ia melapor sudut 0.
  type Box = [
    text: string,
    left: number,
    right: number,
    top: number,
    bottom: number,
    angle: number,
  ];
  const boxes = (list: Box[]) =>
    list.map(([text, left, right, top, bottom, angle]) => ({
      text,
      left,
      right,
      top,
      bottom,
      angle,
    }));
  const tilted: Box[] = [
    ['1,818', 314, 353, 428, 445, 0],
    ['PB1:', 183, 211, 437, 455, -3.8],
    ['18,181', 308, 352, 447, 465, 0],
    ['Subtota:', 144, 214, 457, 478, -4],
    ['20,000', 308, 358, 467, 486, 0],
    ['Total:', 170, 215, 477, 498, -6.3],
    ['100,000', 304, 360, 487, 507, 0],
    ['Cash:', 179, 216, 497, 517, -3.2],
    ['80,000', 316, 365, 530, 548, 0],
    ['CHANGE:', 165, 221, 542, 559, 0],
    ['10% Tax Included', 131, 268, 683, 711, -3.8],
  ];
  it('kemiringan diambil dari tulisan, bukan dari potongan angka', () => {
    const text = receiptText(boxes(tilted));
    expect(text).toContain('Total: 20,000\nCash: 100,000\nCHANGE: 80,000');
    expect(parseReceipt(text).total).toBe(20_000);
  });
  it('foto yang terputar 90, 180, atau 270 derajat terbaca sama', () => {
    // Satu putaran 90 derajat searah jarum jam: (x, y) -> (-y, x).
    const turn = ([t, l, r, top, b, a]: Box): Box => [t, -b, -top, l, r, a + 90];
    const upright = receiptText(boxes(tilted));
    const quarter = tilted.map(turn);
    const half = quarter.map(turn);
    const left = half.map(turn).map(([t, l, r, top, b, a]): Box => [t, l, r, top, b, a - 360]);
    for (const list of [quarter, half, left]) expect(receiptText(boxes(list))).toBe(upright);
  });
  it('struk melengkung: kemiringan kolom nominal beda dengan kolom tulisan', () => {
    const text = receiptText(
      boxes([
        ['ICELACK caFFE 1g', 57, 284, 561, 598, -2.4],
        ['Sub Total', 70, 140, 599, 626, -1.9],
        ['2,000,000', 310, 396, 605, 621, 0],
        ['140,000', 326, 395, 627, 641, 0],
        ['Service', 62, 124, 631, 647, 0],
        ['212,460', 324, 392, 640, 659, -0.7],
        ['Tax', 63, 91, 654, 668, 0],
        ['Discount', 62, 135, 673, 692, -1.2],
        ['2,352,460', 314, 398, 698, 720, -2.5],
        ['TOTAL', 63, 126, 716, 731, 0],
        ['2,352,460', 316, 400, 725, 748, -1.5],
        ['Card', 64, 107, 739, 754, 0],
        ['CHANGE', 66, 163, 775, 796, -1.7],
      ]),
    );
    expect(text).toContain('Discount\nTOTAL 2,352,460\nCard 2,352,460');
    expect(parseReceipt(text).total).toBe(2_352_460);
  });
});

describe('total dari struk yang tidak terbaca sempurna (keluaran ML Kit apa adanya)', () => {
  it.each([
    ['pemisah ribuan hilang atau berubah', 'SUBTOTAL 238,000\nTOTAL 281 435', 281_435],
    ['koma terbaca „', 'SUBTTL 278,000\nTAX 30,024\nTOTAL 330 „264', 330_264],
    ['spasi di pemisah', 'TOTAL 54 ,000\nCASH 100.000\nCHANGE 46. 000', 54_000],
    ['persen bukan nominal', 'TOTAL 45.000\nPB1 10%', 45_000],
    [
      'total rusak, dihitung dari tunai dan kembali',
      'TOTAL 48. 00\nCASH 50.000\nCHANGED 2.000',
      48_000,
    ],
    ['total rusak, dilengkapi uang pas', 'TOTAL 60.0\nCASH 60.000\nCHANGED', 60_000],
    [
      'total rusak, dilengkapi subtotal + pajak',
      'Sub Total 16,363\nPajak Resto 1,636\nGrand Total 17,9?9',
      17_999,
    ],
    [
      'nominal di baris berikutnya',
      'SubTotal:\n15,909\nPB1:\n1,591\nTotal:\n17,50\ncash:\nChange 20,000-\n2,500',
      17_500,
    ],
    [
      'sebagian dibayar kupon',
      'TOTAL 281,435\nCoupon 100,000\nCASH 200,000\nChange 18,565',
      281_435,
    ],
    [
      'potongan kartu anggota bukan pembayaran',
      'Club Card -9,545\nTotala 5P,500 S2\ncasha 100,000\nChange: 40,500',
      59_500,
    ],
    ['pemisah spasi dengan jumlah barang di depan', '1 Total 25 000\nCash 25 000', 25_000],
    [
      'kata kembalian terpotong',
      'Total Bayar 8,250\nJang Bayar 10,000\nTotal Kembaj ian 1,800',
      8_250,
    ],
    [
      'angka 1 terbaca huruf l',
      'Total: Rpb8000.00\nCustomer Paid Cash: Rp l00000,00\nCustomer Change: Rp42000.00',
      58_000,
    ],
    ['jumlah minuman bukan total', 'Ttl Minuman 20.000\nTOTAL 85.000', 85_000],
  ])('%s', (_, text, total) => {
    expect(parseReceipt(text).total).toBe(total);
  });
  it('kosong bila ragu: lebih baik mengetik daripada mencatat angka yang salah', () => {
    expect(parseReceipt('Kopi 32,000\nTeh 32,000\nTOTAL 3?').total).toBeNull();
    expect(parseReceipt('TOTAL 810.000\nCASH 100.000').total).toBeNull();
    expect(parseReceipt('TOTAL 5.0\nCASH 50.000').total).toBeNull();
  });
});
