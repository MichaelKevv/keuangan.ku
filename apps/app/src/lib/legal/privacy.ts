import { lang } from '@tl/core';

/**
 * Kebijakan privasi. Isinya harus sama dengan yang benar-benar dilakukan aplikasi dan server: ubah
 * di sini bila menambah data yang disimpan, izin, atau layanan luar, lalu perbarui PRIVACY_DATE.
 */
export const PRIVACY_DATE = Date.UTC(2026, 11, 25);

export interface PrivacySection {
  title: string;
  text: string[];
  list?: string[];
}

const id: PrivacySection[] = [
  {
    title: 'Ringkasnya',
    text: [],
    list: [
      'Tanpa masuk akun, catatan Anda hanya ada di perangkat Anda. Kami tidak menerimanya.',
      'Bila Anda masuk dengan Google, catatan disalin ke server kami agar HP dan web isinya sama.',
      'Tidak ada iklan, pelacak, atau alat analitik. Data Anda tidak dijual.',
      'Anda bisa mengunduh semua catatan dan menghapus akun kapan saja dari Profil.',
    ],
  },
  {
    title: 'Data di perangkat Anda',
    text: [
      'Dompet, transaksi, anggaran, tagihan, tujuan, utang piutang, dan pengaturan disimpan di perangkat. Data ini tidak dienkripsi oleh aplikasi. Kunci PIN mencegah orang lain membuka aplikasi, tetapi bukan enkripsi.',
      'Bila pencadangan Android di HP Anda aktif, Google dapat menyimpan salinan data aplikasi di akun Google Anda. Ini diatur di pengaturan HP, bukan oleh kami.',
    ],
  },
  {
    title: 'Data di server bila Anda masuk',
    text: ['Masuk akun bersifat opsional. Bila Anda masuk, server kami menyimpan:'],
    list: [
      'Alamat email dan nomor pengenal akun Google Anda. Kami tidak meminta nama, foto, kontak, atau kata sandi.',
      'Isi catatan yang disinkronkan: dompet, kategori, transaksi beserta catatannya, anggaran, tagihan, tujuan, utang piutang, dan tanggal awal bulan.',
      'Tanda sesi masuk dalam bentuk teracak, berlaku 60 hari sejak terakhir dipakai.',
      'Bila berlangganan: nomor pesanan, paket, nominal, dan statusnya.',
    ],
  },
  {
    title: 'Siapa yang bisa melihatnya',
    text: [
      'Data dikirim lewat koneksi terenkripsi (HTTPS). Data di server belum dienkripsi dari ujung ke ujung, jadi secara teknis pengelola server bisa mengaksesnya. Kami hanya memakainya untuk menjalankan sinkronisasi dan memperbaiki gangguan.',
      'Kami memakai layanan berikut untuk menjalankan aplikasi:',
    ],
    list: [
      'Cloudflare: tempat server, basis data, dan situs web. Cloudflare memproses alamat IP Anda, yang juga kami pakai untuk membatasi permintaan berlebihan. Servernya dapat berada di luar Indonesia.',
      'Google: hanya untuk masuk akun.',
      'Midtrans: hanya bila Anda membayar. Kami mengirim nomor pesanan dan nominal; data kartu atau rekening Anda isi langsung di halaman Midtrans dan tidak kami terima.',
    ],
  },
  {
    title: 'Pencatatan dari notifikasi (Android)',
    text: [
      'Fitur ini mati sampai Anda memberi akses notifikasi di pengaturan Android, dan bisa dimatikan lagi di tempat yang sama.',
      'Aplikasi hanya memproses notifikasi dari BCA, Mandiri, BRI, Gojek/GoPay, OVO, DANA, dan Shopee. Isinya dibaca di HP dan tidak dikirim ke server. Transaksi yang dihasilkan (nominal, waktu, dan nama pihak lawan) diperlakukan seperti catatan biasa, jadi ikut disinkronkan bila Anda masuk akun.',
    ],
  },
  {
    title: 'Berapa lama disimpan',
    text: [
      'Data di server disimpan selama akun Anda ada. Saat Anda memilih Hapus akun di Profil, email, catatan, sesi, dan riwayat pesanan langsung dihapus dari server. Salinan pemulihan basis data hilang sendiri paling lama 30 hari kemudian. Data transaksi di Midtrans mengikuti kebijakan Midtrans.',
      'Menghapus akun tidak menghapus catatan di perangkat Anda. Untuk itu, hapus data aplikasi (atau data situs, di browser) lewat pengaturan perangkat.',
    ],
  },
  {
    title: 'Hak Anda',
    text: ['Semuanya bisa dilakukan sendiri di aplikasi:'],
    list: [
      'Melihat dan memperbaiki catatan kapan saja.',
      'Mengunduh catatan lewat Profil (cadangan lengkap, CSV, Excel, atau PDF).',
      'Berhenti menyinkronkan dengan keluar dari akun.',
      'Menghapus akun beserta semua datanya di server.',
    ],
  },
  {
    title: 'Perubahan',
    text: [
      'Bila cara kami mengelola data berubah, halaman ini dan tanggal di atas diperbarui sebelum perubahannya berlaku.',
    ],
  },
];

const en: PrivacySection[] = [
  {
    title: 'In short',
    text: [],
    list: [
      'Without signing in, your records exist only on your device. We never receive them.',
      'If you sign in with Google, your records are copied to our server so your phone and the web match.',
      'No ads, trackers, or analytics tools. Your data is not sold.',
      'You can download all your records and delete your account at any time from Profile.',
    ],
  },
  {
    title: 'Data on your device',
    text: [
      'Wallets, transactions, budgets, bills, goals, debts, and settings are stored on your device. The app does not encrypt this data. The PIN lock keeps other people from opening the app, but it is not encryption.',
      'If Android backup is on, Google may keep a copy of the app data in your Google account. This is controlled in your phone settings, not by us.',
    ],
  },
  {
    title: 'Data on the server if you sign in',
    text: ['Signing in is optional. If you do, our server stores:'],
    list: [
      'Your email address and Google account identifier. We do not ask for your name, photo, contacts, or password.',
      'The records you sync: wallets, categories, transactions and their notes, budgets, bills, goals, debts, and your month start date.',
      'A hashed sign-in session, valid for 60 days after its last use.',
      'If you subscribe: the order number, plan, amount, and status.',
    ],
  },
  {
    title: 'Who can see it',
    text: [
      'Data travels over an encrypted connection (HTTPS). Data on the server is not end-to-end encrypted yet, so the server operator could technically access it. We use it only to run sync and fix problems.',
      'We use these services to run the app:',
    ],
    list: [
      'Cloudflare: hosts the server, database, and website. Cloudflare processes your IP address, which we also use to limit excessive requests. Its servers may be outside Indonesia.',
      'Google: only for signing in.',
      'Midtrans: only if you pay. We send the order number and amount; you enter card or account details directly on the Midtrans page and we do not receive them.',
    ],
  },
  {
    title: 'Recording from notifications (Android)',
    text: [
      'This feature is off until you grant notification access in Android settings, and you can turn it off again in the same place.',
      'The app only processes notifications from BCA, Mandiri, BRI, Gojek/GoPay, OVO, DANA, and Shopee. They are read on your phone and not sent to the server. The resulting transactions (amount, time, and the other party’s name) are treated like any other record, so they sync if you are signed in.',
    ],
  },
  {
    title: 'How long we keep it',
    text: [
      'Server data is kept for as long as your account exists. When you choose Delete account in Profile, your email, records, sessions, and order history are deleted from the server right away. Database recovery copies expire on their own within 30 days. Transaction data at Midtrans follows Midtrans’ policy.',
      'Deleting your account does not remove the records on your device. To do that, clear the app data (or the site data, in a browser) in your device settings.',
    ],
  },
  {
    title: 'Your rights',
    text: ['You can do all of this yourself in the app:'],
    list: [
      'View and correct your records at any time.',
      'Download your records from Profile (full backup, CSV, Excel, or PDF).',
      'Stop syncing by signing out.',
      'Delete your account and all of its data on the server.',
    ],
  },
  {
    title: 'Changes',
    text: [
      'If the way we handle data changes, this page and the date above are updated before the change takes effect.',
    ],
  },
];

export const privacySections = (): PrivacySection[] => (lang() === 'en' ? en : id);
