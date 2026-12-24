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
      'Tidak ada iklan, pelacak, atau alat analitik dari kami. Data Anda tidak dijual.',
      'Anda bisa mengunduh semua catatan dan menghapus akun kapan saja dari Profil.',
    ],
  },
  {
    title: 'Data di perangkat Anda',
    text: [
      'Dompet, transaksi, anggaran, tagihan, tujuan, utang piutang, dan pengaturan disimpan di perangkat. Data ini tidak dienkripsi oleh aplikasi. Kunci PIN dan sidik jari mencegah orang lain membuka aplikasi, tetapi bukan enkripsi. Pemeriksaan sidik jari dilakukan Android; kami tidak menerima data sidik jari.',
      'Foto struk hanya disimpan di perangkat tempat Anda melampirkannya. Fotonya tidak dikirim ke server dan tidak ikut dalam berkas cadangan.',
      'Bila Anda memasang widget, jatah belanja hari ini terlihat di layar utama HP tanpa membuka kunci PIN. Pengingat tagihan menampilkan nama dan nominal tagihan sebagai notifikasi.',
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
      'Google, bila Anda masuk akun: untuk memeriksa akun Anda.',
      'Google, bila Anda memindai struk di Android: teksnya dibaca di HP oleh komponen Google (ML Kit), fotonya tidak dikirim. Komponen itu dapat mengirim data teknis ke Google, seperti jenis perangkat, pengenal pemasangan, dan kinerjanya.',
      'Penyedia suara di HP atau browser Anda (biasanya Google; Apple di iPhone), bila Anda mencatat lewat suara: rekaman diproses oleh mereka menurut kebijakan mereka. Kami hanya menerima teksnya di perangkat dan tidak menyimpan rekaman.',
      'GitHub, hanya di aplikasi Android: paling sering sekali sehari aplikasi menanyakan apakah ada versi baru. GitHub menerima alamat IP Anda, bukan catatan Anda.',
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
      'No ads, trackers, or analytics tools of ours. Your data is not sold.',
      'You can download all your records and delete your account at any time from Profile.',
    ],
  },
  {
    title: 'Data on your device',
    text: [
      'Wallets, transactions, budgets, bills, goals, debts, and settings are stored on your device. The app does not encrypt this data. The PIN and fingerprint lock keep other people from opening the app, but they are not encryption. Android checks the fingerprint; we never receive fingerprint data.',
      'Receipt photos are stored only on the device where you attached them. They are not sent to the server and are not part of backup files.',
      'If you add the widget, today’s allowance is visible on your home screen without unlocking the PIN. Bill reminders show the bill’s name and amount as a notification.',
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
      'Google, if you sign in: to verify your account.',
      'Google, if you scan a receipt on Android: the text is read on your phone by a Google component (ML Kit) and the photo is not sent. That component may send technical data to Google, such as device type, an installation identifier, and its performance.',
      'The speech provider on your phone or browser (usually Google; Apple on iPhone), if you add entries by voice: they process the recording under their own policy. We only receive the text on your device and do not keep recordings.',
      'GitHub, in the Android app only: at most once a day the app asks whether a new version exists. GitHub receives your IP address, not your records.',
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
