<p align="center">
  <img src="apps/app/static/icon-192.png" width="88" alt="Logo Secukupnya">
</p>

<h1 align="center">Secukupnya</h1>

<p align="center">
  Pencatat keuangan yang memberi tahu berapa yang <b>masih boleh dibelanjakan hari ini</b>.<br>
  Untuk web dan Android, bisa dipakai tanpa internet dan tanpa akun.
</p>

<p align="center">
  <a href="https://keuanganku.project-kevin.my.id"><b>Buka di browser</b></a> ·
  <a href="https://github.com/MichaelKevv/secukupnya/releases/latest"><b>Unduh APK Android</b></a> ·
  <a href="https://keuanganku.project-kevin.my.id/privacy">Kebijakan privasi</a>
</p>

<p align="center">
  <img src="docs/screenshots/hari-ini.png" width="24%" alt="Hari ini: masih boleh belanja Rp 71.214, tagihan terdekat, dan transaksi hari ini">
  <img src="docs/screenshots/catat.png" width="24%" alt="Lembar Catat: mengetik Rp 25.000 langsung menunjukkan sisa jatah turun ke Rp 46.214">
  <img src="docs/screenshots/riwayat.png" width="24%" alt="Riwayat: kalender pengeluaran per hari">
  <img src="docs/screenshots/ringkasan.png" width="24%" alt="Ringkasan: perbandingan dengan bulan lalu dan komposisi per kategori">
</p>

<p align="center"><sub>Semua angka pada gambar adalah data contoh.</sub></p>

## Kenapa Secukupnya

Kebanyakan pencatat keuangan menunjukkan uang yang sudah habis. Secukupnya menjawab pertanyaan sebelum
belanja: _hari ini masih boleh keluar berapa?_

- **Satu angka jatah harian.** Tagihan yang belum dibayar disisihkan dulu, sisa anggaran dibagi ke sisa
  hari. Boros hari ini, jatah besok menyesuaikan.
- **Akibatnya terlihat sebelum disimpan.** Selagi nominal diketik, sisa jatah hari ini ikut berubah.
- **Catat seperti mengirim pesan.** Ketik `bensin 20rb bca`, `gaji 5jt`, atau `tf 100rb bca ke tunai`;
  jenis, nominal, kategori, dan dompet terisi sendiri. Teksnya diproses di perangkat, dan kategori yang
  pernah Anda koreksi diingat. Bisa juga diucapkan.
- **Tetap jalan tanpa internet.** Data utama ada di perangkat. Akun hanya diperlukan untuk
  menyinkronkan HP dan web.
- **Tanpa iklan dan pelacak.** Ukuran APK di bawah 2 MB.
- **Mengikuti kebiasaan di Indonesia.** Bulan bisa dimulai dari tanggal gajian, utang piutang dicatat per
  orang, dan tagihan makan bersama bisa dibagi.
- **Data mudah dibawa.** Impor dari Money Manager, Money Lover, mutasi bank, atau spreadsheet; ekspor ke
  CSV, Excel, PDF, atau cadangan lengkap.

<p align="center">
  <img src="docs/screenshots/web.png" width="90%" alt="Tampilan web: jatah harian, tagihan terdekat, dan formulir catat di satu layar">
</p>

## Fitur

| Kelompok  | Isi                                                                                         |
| --------- | ------------------------------------------------------------------------------------------- |
| Mencatat  | Keypad kalkulator, catat lewat teks atau suara, foto struk, transfer, dompet mata uang asing |
| Rencana   | Anggaran total dan per kategori, tagihan, transaksi berulang, tujuan tabungan               |
| Melihat   | Daftar dan kalender, pencarian di semua bulan, perbandingan bulan, kategori dan subkategori |
| Android\* | Widget jatah harian, pengingat tagihan, baca total dari struk, kunci sidik jari              |
| Orang lain | Utang piutang per orang, bagi tagihan rata atau berbobot                                   |
| Akun      | Masuk dengan Google, sinkronisasi otomatis HP dan web, hapus akun beserta datanya di server |
| Lainnya   | Kunci PIN, mode gelap, bahasa Indonesia dan Inggris                                         |

\* Mulai v0.5.0. Foto struk disimpan di perangkat saja, tidak ikut sinkronisasi maupun cadangan.

**Gratis:** mencatat tanpa batas dan semua fitur di atas, dengan batas 3 dompet aktif, 3 anggaran kategori
per bulan, 3 tagihan atau jadwal, 2 tujuan tabungan, dan 10 catat lewat teks per hari. Sinkronisasi
gratis untuk saat ini. Paket Premium yang membuka batas tersebut belum dijual.

## Yang belum ada

- Aplikasi iPhone di App Store. Di iPhone, versi web bisa dipasang ke layar utama.
- Dompet bersama keluarga.
- Pencatatan otomatis dari notifikasi bank dan e-wallet sudah ada di Android, tetapi masih percobaan:
  polanya cocok dengan contoh notifikasi GoPay, OVO, DANA, ShopeePay, dan BRI yang tersedia umum, sedangkan
  BCA dan Mandiri belum terbukti.
- Data di server belum dienkripsi dari ujung ke ujung. Rinciannya di
  [kebijakan privasi](https://keuanganku.project-kevin.my.id/privacy).

## Memasang

**Web:** buka [keuanganku.project-kevin.my.id](https://keuanganku.project-kevin.my.id), lalu pilih _Instal
aplikasi_ atau _Tambahkan ke layar utama_ di menu browser bila ingin dibuka seperti aplikasi.

**Android (8 ke atas):** unduh berkas `.apk` dari [rilis terbaru](https://github.com/MichaelKevv/secukupnya/releases/latest)
dan izinkan pemasangan dari browser saat diminta. Belum ada di Play Store, jadi versi baru dipasang dengan
mengunduh APK berikutnya; data lama tetap ada.

---

## Untuk pengembang

Satu basis kode UI untuk web dan Android: SvelteKit yang dibungkus Capacitor, data lokal di IndexedDB,
server sinkronisasi di Cloudflare Workers.

```
apps/app         antarmuka (SvelteKit, Dexie, Tailwind) dan proyek Android (Capacitor)
apps/api         server sinkronisasi, login, dan pembayaran (Hono, Cloudflare Workers, D1)
packages/core    logika murni: uang, jatah harian, anggaran, parser teks, resolusi konflik
packages/shared  skema Zod, kontrak sinkronisasi, identitas produk
```

Butuh Node 22+ dan pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm dev                          # web di http://localhost:5173
pnpm test                         # tes unit semua paket
pnpm check                        # pemeriksaan tipe
pnpm build                        # web statis ke apps/app/build
pnpm --filter @tl/app e2e         # tes browser (Playwright), setelah pnpm build
```

**Server lokal.** Tanpa konfigurasi Google, `/auth/*` menjawab 503 dan `/v1/*` menjawab 401. Contoh isian
ada di [.dev.vars.example](apps/api/.dev.vars.example).

```bash
pnpm --filter @tl/api db:migrate:local
pnpm dev:api                      # http://localhost:8787
```

**Android.** Butuh JDK 21, Node 24, dan Android SDK.

```bash
pnpm android:sync                 # build web lalu salin ke proyek Android
pnpm android:open                 # buka di Android Studio
```

**Rilis.** Push ke `main-prod` menjalankan tes lalu memperbarui web dan server. Tag `vX.Y.Z` membuat APK
bertanda tangan di GitHub Releases.

Keputusan produk, aturan data, dan status tiap fitur ada di [CLAUDE.md](CLAUDE.md).

## Hak cipta

© 2026 TrilinedLabs. Kode ini bisa dibaca publik, tetapi belum memakai lisensi sumber terbuka.
