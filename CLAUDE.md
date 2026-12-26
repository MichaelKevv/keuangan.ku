# CLAUDE.md — Secukupnya

**Secukupnya** adalah aplikasi pencatat keuangan pribadi untuk **Android + Web** dari satu basis kode UI. Target pasar: pengguna Indonesia, termasuk HP Android kelas bawah dan koneksi lambat. Referensi kategori: aplikasi "Catat Pengeluaran" (`id.catatpengeluaran`) dan sejenisnya (Money Manager, Money Lover, Dompetku, Finku, Buku Kas).

> **Status repo: scaffolding selesai (belum rilis).** Struktur, perintah, dan tes di bawah sudah nyata dan diverifikasi. Lihat "Status implementasi" untuk yang sudah/belum dibuat. Nama produk ada di `packages/shared/src/brand.ts` (manifest PWA membacanya langsung) dan ditulis ulang di `apps/app/capacitor.config.ts` serta `strings.xml` Android; `brand.test.ts` menjaga ketiganya sama. Pengenal teknis sengaja tetap memakai nama lama `keuangan` (applicationId, skema deep link, basis data Dexie, penanda cadangan JSON, D1, Worker, subdomain): mengubahnya memutus pembaruan aplikasi atau data pengguna. Pemilik bisnis: TrilinedLabs.

## Tujuan produk

Lebih baik dari aplikasi sejenis dengan cara yang bisa diukur, bukan klaim:

| Target                            | Batas                                   |
| --------------------------------- | --------------------------------------- |
| Catat 1 transaksi                 | ≤ 3 ketukan dari layar utama, ≤ 5 detik |
| Cold start di HP Android 3 GB RAM | ≤ 1,5 detik sampai bisa input           |
| Ukuran APK (release, per-ABI)     | ≤ 10 MB                                 |
| JS awal untuk web (gzip)          | ≤ 100 KB                                |
| Fungsi inti tanpa internet        | 100% (catat, lihat, anggaran, laporan)  |
| Iklan / tracker pihak ketiga      | Tidak ada                               |
| Wajib login untuk mulai pakai     | Tidak                                   |

### Pembeda utama (urutan prioritas)

1. **Offline-first + sync**: data utama di perangkat, sinkron ke web/HP lain saat login.
2. **Input super cepat**: keypad kalkulator, kategori/dompet terakhir otomatis, template & transaksi berulang, widget layar utama.
3. **Auto-catat dari notifikasi** bank/e-wallet (BCA, Mandiri, BRI, GoPay, OVO, DANA, ShopeePay). Parsing **di perangkat**, tidak ada teks notifikasi yang dikirim ke server. Android saja.
4. **"Masih boleh belanja hari ini"**: satu angka jatah harian yang langsung berkurang saat belanja, setelah tagihan disisihkan; bukan tumpukan grafik.
5. **Anggaran amplop**, target tabungan, hutang-piutang dengan pengingat, split bill.
6. **Scan struk (OCR on-device)** — fase lanjut.
7. **Privasi**: kunci biometrik/PIN, ekspor CSV/XLSX/PDF kapan saja, impor dari aplikasi lain, opsi enkripsi end-to-end.
8. **Bahasa Indonesia dulu**: format Rupiah (`Rp 1.250.000`), kategori lokal (bensin, parkir, pulsa, arisan, zakat, dll.).

## Tech stack (pilihan final, ringan)

| Lapisan       | Pilihan                                                                       | Alasan singkat                                                        |
| ------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Bahasa        | TypeScript (strict)                                                           | Satu bahasa di UI, API, dan shared                                    |
| UI            | **Svelte 5 + SvelteKit** (`adapter-static`, mode SPA)                         | Compile-time, bundle terkecil di kelasnya                             |
| Styling       | **Tailwind CSS v4**, komponen sendiri / headless                              | Tanpa library UI berat                                                |
| Grafik        | SVG buatan sendiri atau uPlot                                                 | Hindari Chart.js/ECharts                                              |
| Web           | **PWA** (service worker, installable, offline)                                | Web = build yang sama dengan app                                      |
| Android       | **Capacitor** membungkus build web                                            | APK kecil, satu UI, plugin native hanya jika perlu                    |
| Plugin native | Kotlin kecil: `NotificationListenerService`, widget; ML Kit OCR (fase lanjut) | Hanya untuk yang web tidak bisa                                       |
| Data lokal    | **Dexie (IndexedDB)** di balik interface `Repository`                         | Jalan identik di web & WebView; bisa diganti SQLite native bila perlu |
| API           | **Hono** di **Cloudflare Workers**                                            | Sangat ringan, tier gratis besar                                      |
| DB server     | **Cloudflare D1 (SQLite)** + **Drizzle ORM**                                  | Murah, skema sama gaya SQLite                                         |
| Validasi      | **Zod** di `packages/shared`                                                  | Skema dipakai klien & server                                          |
| Auth          | Email + Google OAuth (library auth ringan; jangan tulis kripto sendiri)       | Opsional, tidak memblokir pemakaian lokal                             |
| Monorepo      | **pnpm workspaces**                                                           | Cepat, hemat disk                                                     |
| Test          | Vitest (unit), Playwright (E2E web)                                           |                                                                       |

Alternatif yang **sengaja tidak dipilih**:

- Flutter: web berat (engine ±2 MB+), SEO buruk.
- React Native: web via react-native-web kurang ringan.
- Dua codebase native: biaya dua kali.
- Laravel + VPS: bagus dan cepat dibangun, tapi ada biaya server bulanan tetap dan ops sendiri; bertentangan dengan prioritas anggaran minimum.
- Rust (Axum): performa tidak dibutuhkan, waktu pengembangan jauh lebih lama.

Jangan ganti stack tanpa alasan terukur terhadap tabel target di atas.

## Anggaran biaya (prioritas: sehemat mungkin)

Prinsip: biaya tetap bulanan di awal **nol**; biaya baru muncul seiring pengguna/pendapatan.

| Item                                          | Biaya                                                                                                     |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Web (Cloudflare Pages)                        | Gratis                                                                                                    |
| API (Workers) + DB (D1)                       | Gratis dalam batas tier gratis (cek batas terbaru di dokumentasi Cloudflare sebelum menghitung kapasitas) |
| Backup (R2 atau ekspor D1 terjadwal)          | Gratis/sangat murah                                                                                       |
| Domain                                        | ± Rp 150–300 ribu/tahun                                                                                   |
| Akun Google Play Console                      | ± USD 25, sekali bayar                                                                                    |
| Monitoring (Sentry, UptimeRobot, tier gratis) | Gratis                                                                                                    |
| Pembayaran web (Midtrans/Xendit)              | Tanpa biaya bulanan, potongan per transaksi                                                               |
| Pembayaran Android (Play Billing)             | Potongan Google dari penjualan                                                                            |

Aturan: jangan menambah layanan berbayar bulanan tanpa pendapatan yang menutupnya. Bila batas tier gratis tercapai, optimalkan dulu (cache, batching sync) sebelum upgrade.

## Struktur

```
apps/
  app/            SvelteKit SPA (web PWA + sumber build Capacitor)
    src/lib/      db.ts (Dexie), repo.ts (akses data), sync.ts (klien sync), live.svelte.ts
    android/      proyek Android (Capacitor); plugin Kotlin menyusul
  api/            Hono + Drizzle (Cloudflare Workers + D1)
    src/          app.ts (rute), sync.ts (inti sync), auth.ts (BELUM ada provider), db/schema.ts
    migrations/   SQL dihasilkan drizzle-kit (jangan edit migrasi lama)
    test/         d1-shim.ts = D1 palsu berbasis SQLite asli untuk tes
packages/
  shared/         skema Zod, tipe, protokol sync, brand.ts
  core/           logika murni: uang, saldo, anggaran, LWW, UUIDv7, waktu WIB (tanpa I/O)
.github/workflows/ci.yml   format + typecheck + tes + build + batas bundle
```

`packages/core` harus murni dan teruji penuh; UI dan API hanya memanggilnya. Paket workspace dipakai langsung dari `src/*.ts` (tanpa langkah build).

Alias impor di `apps/app`: `#lib/*` (peta `imports` di package.json menunjuk ke `src/lib/*.ts`; komponen `.svelte` taruh di `src/lib/components/`). SvelteKit 3 tidak memakai `$lib`.

## Perintah

```
pnpm install
pnpm dev                          # web dev server (http://localhost:5173)
pnpm dev:api                      # API lokal (wrangler dev, :8787)
pnpm --filter @tl/api db:migrate:local   # terapkan migrasi ke D1 lokal
pnpm --filter @tl/api db:generate        # buat migrasi baru dari db/schema.ts
pnpm test                         # vitest semua paket
pnpm check                        # typecheck (tsc + svelte-check)
pnpm lint                         # prettier --check + check
pnpm build                        # build web statis -> apps/app/build
pnpm android:sync                 # build web lalu `cap sync android`
pnpm android:open                 # buka Android Studio (butuh JDK + Android SDK)
```

Versi dikunci oleh `pnpm-lock.yaml` (jangan menebak versi dari ingatan; Svelte, Tailwind, Capacitor, Hono, `@vite-pwa/sveltekit` bergerak cepat dan API-nya berubah antar mayor).

## Status implementasi

**Sudah (diuji):**

- `core`: format/parse Rupiah ("15rb", "1,5jt"), UUIDv7, waktu WIB, saldo & ringkasan bulan, jatah harian, LWW deterministik.
- `shared`: skema Zod semua entitas + kontrak sync (batas 200 perubahan/push, 500/pull).
- `api`: `/health`, `POST /v1/sync/push`, `GET /v1/sync/pull`; push atomik (satu `batch`), idempoten, konvergen, terisolasi per user; CORS allowlist, batas body 1 MB. Diuji dengan SQLite asli.
- `app`: halaman utama (ringkasan, input cepat, daftar transaksi, hapus), data lokal Dexie, seed kategori Indonesia, PWA (manifest + service worker), klien sync (diuji end-to-end ke API), **login Google (web)**: tombol masuk/keluar/sinkron/hapus akun (`AccountBar`), route `/auth/callback`, sesi di localStorage. Tombol login hanya muncul bila `VITE_API_URL` diisi.
- **Auth (API)**: Google OAuth code flow + PKCE + `state` + `nonce`, id_token divalidasi (iss/aud/exp/nonce/email_verified), tukar kode sekali-pakai 60 dtk → sesi Bearer 60 hari (sliding), hanya hash token disimpan, `GET/DELETE /v1/me`, `POST /v1/auth/logout`, hapus akun menghapus semua data server. `return_to` dibatasi allowlist (anti open-redirect). Tanpa konfigurasi Google, `/auth/*` menjawab 503 dan `/v1/*` 401 (fail-closed; jangan dilonggarkan). 45 tes, termasuk uji mutasi (merusak pemeriksaan nonce/state/kode/allowlist membuat tes gagal).
- Keputusan auth: **Google saja** (tanpa password): Workers membatasi PBKDF2 ke 100 ribu iterasi (di bawah rekomendasi OWASP) dan magic link butuh layanan email berbayar. Email login ditambah nanti bila perlu (tabel `identities` sudah mendukung banyak provider).
- **Sinkronisasi otomatis** (`lib/autosync.svelte.ts`, dimulai layout; status untuk tampilan di `account.svelte.ts`): saat aplikasi dibuka/kembali ke depan, 1,5 dtk setelah ada perubahan, saat internet kembali, dan tiap 60 dtk selama layar terlihat. Tanpa login tidak menghubungi server. Yang dikirim = isi tabel `outbox`, diisi middleware Dexie di `db.ts` untuk SETIAP baris entitas yang ditulis (dalam transaksi yang sama), jadi penulis baru tidak perlu melakukan apa pun. Jangan kembali ke "updatedAt terbesar yang sudah terkirim": cara itu melewatkan baris dari cadangan dan saat jam perangkat berbeda. Menyunting/menghapus baris wajib memakai `nextStamp(lama.updatedAt)` atau `.modify(tombstone)`, bukan `Date.now()` saja. Transaksi hasil jadwal bercap waktu jatuh tempo agar kalah dari suntingan pengguna. Anggaran memakai id deterministik (`budgetId`); duplikat lama digabung `mergeBudgets`. Diuji dengan dua browser + `wrangler dev` + D1 lokal (HP↔web, offline, keluar dan hapus data).
- Sync lintas akun: `claimSyncUser()` memulai dari nol saat akun berganti (tarik semua, antrekan semua data lokal); data lokal tetap di perangkat dan ikut terkirim ke akun yang baru login (perangkat bersama = data bercampur). Di Profil, "Keluar" menawarkan "Keluar dan hapus data dari HP ini" (`wipeLocalData`), hanya bila sync terakhir berhasil dan outbox kosong. Sesi yang berakhir (bukan keluar sendiri) ditandai titik merah di ikon Profil dan teks di sidebar.
- **UI (diuji logikanya, belum diuji di browser/perangkat)**: dompet (tambah/ubah/arsip/hapus, transfer antar dompet); kategori (tambah/ubah/arsip/hapus dengan penolakan bila terpakai); anggaran total + per kategori dengan progres; laporan bulanan (ringkasan, rincian per kategori, grafik batang harian SVG) dan ekspor CSV (aman dari formula injection, BOM UTF-8). Logika di `packages/core/src/report.ts` dan `apps/app/src/lib/manage.ts`; aturan integritas (dompet/kategori terpakai tidak bisa dihapus, dompet aktif terakhir tidak bisa diarsipkan/dihapus, jenis kategori harus cocok) dites di `manage.test.ts`.
- **Hari ini** (`/`, dulu Beranda): jatah harian (`DailyHero`), isian anggaran bila belum ada batas total (`BudgetSetup`), tagihan terdekat (`UpcomingBills`), transaksi hari ini dan kemarin. Hitungan di `packages/core/src/daily.ts` (`dailyAllowance`, `upcomingBills`): (batas − pengeluaran lain − tagihan belum keluar) ÷ sisa hari, lalu dikurangi belanja hari ini; tagihan yang dibayar hari ini tidak memotong jatah karena sudah disisihkan (dikenali dari `occurrenceId`).
- **Efek belanja di lembar Catat** (`AllowanceEffect.svelte`, `afterSpending` di core): "Rp 95.612 → Rp 75.612" selagi mengetik, di keypad dan mode Ketik; hanya untuk pengeluaran Rupiah tanggal hari ini bila ada anggaran total, dan tidak pernah menghalangi Simpan. Keypad menempel di bawah lembar (`position: sticky`, layar ≥ 30rem) agar Simpan terlihat di HP kecil.
- **Riwayat** (`/history`): navigasi bulan, ringkasan, filter jenis, daftar/kalender, dan pencarian di SEMUA bulan (100 hasil per halaman). Daftar per hari WIB dengan ubah inline ada di `TransactionDays.svelte` (dipakai Hari ini dan Riwayat; kolomnya mengikuti lebar wadah lewat container query). **Rencana** (`/plan`): pintu ke anggaran, tagihan, tujuan (tab HP; di web ada di sidebar).
- Catat cepat: kolom teks di Hari ini (HP: satu baris di bawah jatah, `compact`; web: di sisi kanan) dan di lembar Catat > Ketik ("bensin 20rb bca", "gaji 5jt", "tf 100rb bca ke tunai") dengan pratinjau; parser murni di `packages/core/src/quick.ts` (nama dompet/kategori pengguna + kamus kata kunci kategori bawaan, tanpa AI, tanpa kirim ke server). Jenis hasil tebakan bisa diganti dengan mengetuknya di pratinjau (`forced`); "uang saku", "kiriman", dll. dianggap pemasukan kecuali ada kata memberi (`GIVING_WORDS`: anak, untuk, kasih). Tebakan kategori memakai riwayat lebih dulu (`learnCategory` di `core/learn.ts`, 400 catatan terakhir dari `lib/history.ts`), jadi koreksi pengguna berlaku untuk catatan berikutnya. Suara: `VoiceButton.svelte` → `spokenToQuick` (`core/spoken.ts`, "dua puluh ribu" → 20rb) mengisi kolom teks, pengguna tetap memeriksa pratinjau.
- Ringkasan (`/reports`): donut komposisi per kategori dan garis kumulatif bulan ini vs bulan lalu pada tanggal yang sama (`monthCompare` di core), SVG buatan sendiri (`Donut.svelte`, `CompareChart.svelte`).
- Jadwal berulang & tagihan (`/recurring`, entitas sync `recurring`, tabel Dexie `recurrings` versi 2): autoPost membuat transaksi saat jatuh tempo (dijalankan saat Hari ini dibuka, mengejar maksimal 12 bulan); tagihan = pengingat dengan centang "sudah bayar". Transaksi hasil jadwal memakai id deterministik (`occurrenceId`) sehingga dua perangkat tidak menggandakan setelah sync, dan yang sengaja dihapus pengguna tidak dibuat ulang. Jadwal mingguan/2 mingguan, tiap 1/3/6/12 bulan, dan transfer berulang sudah ada (lihat butir "Jadwal berulang" di bawah). Belum ada: jadwal tahunan per tanggal.
- **Utang piutang** (`/debts`): pinjaman dan pembayaran mengubah saldo dompet `walletId`-nya, tetapi BUKAN pemasukan/pengeluaran, jadi tidak masuk laporan, anggaran, dan jatah harian. Barisnya dibentuk `core/debtmoves.ts` (jenis `transfer`), dibaca lewat `lib/debtmoves.ts`, ikut di saldo (`walletBalance` parameter ketiga, wajib) dan daftar Hari ini/Riwayat. `walletId`: null = tidak lewat dompet, tidak ada = catatan sebelum v0.5.1 yang menunggu pengguna memilih di kartunya (jangan diberi default). Bagi tagihan mode 'mine' memotong dompet untuk bagian teman, mode 'all' tidak (sudah keluar sebagai pengeluaran). **Tujuan tabungan** (`/goals`): pelacak sederhana, TIDAK mengubah saldo dompet. Pembayaran/setoran adalah baris terpisah (entitas `debtPayment`, `goalDeposit`) agar dua perangkat tidak saling menimpa; logika di `packages/core/src/ledger.ts`, `apps/app/src/lib/debts.ts`, `goals.ts`. Pembayaran melebihi sisa dan penarikan melebihi tabungan ditolak.
- **Awal bulan (tanggal gajian)**: `packages/core/src/period.ts` (hari 1..28; label periode = bulan tempat periode BERAKHIR, mis. mulai tgl 25: "2026-12" = 25 Nov..24 Des). Fungsi periode menerima `startDay` opsional. Dibaca dari localStorage (`settings.svelte.ts`) dan ikut akun lewat entitas `setting` (`lib/prefs.ts`); tema, bahasa, dan PIN tetap per perangkat.
- **Profil** (`/profile`): akun/sync, tema (sistem/terang/gelap lewat override variabel CSS `.dark`), awal bulan, ekspor CSV, cadangan/pulihkan JSON (`backup.ts`, merge LWW, idempoten), impor CSV (format sama dengan ekspor, dedupe, dompet/kategori baru dibuat), hapus semua transaksi. Bahasa Indonesia/English (lihat i18n di bawah). Backup Drive belum ada. AccountBar hanya di Profil.
- **Gerbang premium (server)**: `apps/api/src/billing.ts`. **Sedang dibuka untuk semua akun** lewat `SYNC_FREE = "true"` di `wrangler.toml` (keputusan pemilik 24 Des 2026, sampai pembayaran aktif); hapus baris itu untuk mengembalikan aturan berikut. Sync (`/v1/sync/*`) hanya untuk akun dengan langganan aktif atau masih dalam uji coba 14 hari sejak dibuat; selain itu 402 `premium_required` (fail-closed, juga untuk user tanpa baris `users`). Tabel `subscriptions` + `payments` (migrasi 0003). Checkout web: `POST /v1/billing/checkout` membuat pesanan lalu Midtrans Snap; webhook `POST /webhooks/midtrans` memverifikasi tanda tangan SHA-512, nominal, dan pesanan milik kita, idempoten. Paket/harga di `PLANS`. **Belum diuji terhadap Midtrans sungguhan** (tes memakai Midtrans palsu; format respons dan notifikasi ditulis dari dokumentasi yang diingat). Tombol paket (`Subscription.svelte`) tampil di web DAN APK bila `MIDTRANS_SERVER_KEY` ada (kalau tidak: "Langganan segera dibuka."); APK membukanya di Custom Tab (`openExternal`). Setelah membayar, Midtrans mengarahkan ke `<PUBLIC_WEB_URL>/paid` (parameternya sengaja tidak dibaca) dan aplikasi memeriksa status beberapa kali (`watchPayment`, penanda `pay_started` berlaku 1 jam). Build untuk Play Store WAJIB memakai `VITE_STORE=play` (menyembunyikan tombol Midtrans, karena Google mewajibkan Play Billing); Play Billing sendiri BELUM ada.
- **Kebijakan privasi** (`/privacy`, isi id/en di `apps/app/src/lib/legal/privacy.ts`): ditautkan dari Profil dan tombol masuk. Harus selalu cocok dengan kenyataan; ubah bersama data yang disimpan server, izin Android, atau layanan luar baru. Kontak tampil bila `BRAND.contactEmail` diisi (masih kosong).
- **Pembatas laju** (`ratelimit.ts`): binding Cloudflare Rate Limiting, per IP untuk `/auth` dan `/webhooks`, per user untuk `/v1`; tanpa binding diteruskan. Sintaks `[[unsafe.bindings]]` di wrangler.toml belum diuji di akun nyata. Backup D1: pakai Time Travel bawaan Cloudflare (restore titik waktu); belum ada ekspor terjadwal ke R2.
- **Jadwal berulang**: selang tiap 1/3/6/12 bulan (`everyMonths`) dan transfer berulang (`kind: 'transfer'` + `toWalletId`). Juga mingguan/2 mingguan (`freq: 'weekly'`, `everyWeeks`, `startDate`; id kejadian per tanggal).
- **Ubah saldo dompet**: formulir ubah menampilkan saldo SEKARANG (bukan saldo awal). Bila angkanya diganti, `editWallet` (`lib/manage.ts`) mencatat selisihnya sebagai transaksi hari ini "Penyesuaian saldo" atau, bila dipilih "Betulkan saja", menggeser `openingBalance`. Isiannya dibaca `parseBalance` (boleh 0 dan minus).
- **Multi-mata uang** (`core/money.ts` `formatMoney`/`parseMoneyInput`, `core/currency.ts` `CURRENCIES`/`plainAmount`): dompet bisa USD/SGD/EUR/dll., mata uang tidak bisa diubah setelah dibuat. Ringkasan, anggaran, laporan, subtotal harian hanya menghitung Rupiah (`isBaseCurrency`); saldo non-Rupiah tampil terpisah. Transfer/pindah dompet hanya antar mata uang sama; catat cepat dan bagi tagihan hanya Rupiah. CSV punya kolom 8 "Mata uang" (nominal non-Rupiah bertitik desimal "12.50").
- **Kolom nominal**: titik ribuan otomatis saat mengetik lewat `{@attach moneyInput(currency)}` (`lib/moneyinput.ts`, pemformat dimuat lazy; logika di `core/amountinput.ts`). Titik otomatis dibuang lagi begitu huruf diketik, karena parser membaca "1.500rb" sebagai 1,5 ribu. Mata uang berdesimal tidak diformat. Isi kolom ubah pakai `editableAmount`, bukan `plainAmount`. Kolom nominal baru wajib memakai ini.
- **i18n** (`core/i18n.ts`): gaya gettext, teks Indonesia = kunci. Di `.svelte` pakai `import { t as _ } from '@tl/core'` (banyak file memakai `t` sebagai variabel transaksi), di core `t`, kata pendek bermakna ganda lewat `tc('konteks', 'teks')` (kunci kamus `konteks|teks`). Kamus Inggris `apps/app/src/lib/locales/en.ts` dimuat lazy di `src/hooks.client.ts` (`init`, sebelum rute pertama) bila Profil > Bahasa = English; ganti bahasa = muat ulang. `en.test.ts` gagal bila ada teks `_()`/`t()`/`tc()` di kode tanpa terjemahan atau placeholder `{n}` tidak cocok. Tanggal lewat `dateLocale()`; angka/uang tetap format Indonesia. Teks baru: bungkus dengan `_()` lalu tambahkan ke en.ts. Nama dompet/kategori bawaan diterjemahkan HANYA di tampilan: pakai `nameOf(item)` (kunci kamus `seed|<nama>`), dan `storedName(item, teks)` saat menyimpan formulir ubah; data tersimpan, CSV, dan Excel tetap Indonesia. Catat cepat menerima kata kunci Indonesia dan Inggris di semua bahasa. Belum: CSV ekspor (header tetap agar bisa diimpor ulang), judul laporan cetak/PDF.
- **Batas paket gratis (klien)**: angka di `FREE_LIMITS` (`packages/core/src/plan.ts`; catat cepat 10/hari WIB, anggaran 3 kategori per bulan tanpa menghitung anggaran total), ditegakkan lewat `assertWithinLimit` (`apps/app/src/lib/plan.ts`) dengan salinan status langganan di localStorage. Impor CSV/Excel/JSON sengaja tidak dibatasi (keputusan pemilik 24 Des 2026, agar mudah pindah dari aplikasi lain).
- **Utang piutang per orang**: catatan dengan nama sama (`personKey`, tanpa beda huruf besar/spasi) digabung jadi satu kartu dengan riwayat; pembayaran dialokasikan ke pinjaman terlama dulu (`allocatePayment`).
- **Bagi tagihan** (`/split`, `core/split.ts`, `lib/split.ts`): bagi rata atau berbobot (metode sisa terbesar, jumlah selalu pas); bagian teman jadi piutang di Utang piutang.
- **Kunci PIN** (`lib/lock.ts`, `LockScreen`, `SecuritySection`): PBKDF2-SHA256 200 rb iterasi, jeda bertahap setelah salah, kunci ulang setelah 30 dtk di latar. Ini perlindungan layar, BUKAN enkripsi data (IndexedDB tidak terenkripsi). Sidik jari/wajah (`BiometricPlugin.java`, dialog sistem Android 10+) hanya pengganti mengetik PIN; penanda `lock.bio` ikut hilang saat PIN dimatikan.
- **Ekspor**: CSV, Excel (`core/xlsx.ts`, penulis XLSX tanpa dependensi, strukturnya divalidasi dengan pembaca ZIP/XML .NET tapi belum dibuka di Excel sungguhan), PDF lewat dialog cetak (`core/htmlreport.ts`; di WebView Android `window.print` belum diuji). Semua dimuat lazy. Impor (`/import`): JSON cadangan, CSV/Excel bebas kolom dengan pencocokan kolom dan pratinjau (`core/tableimport.ts`, `core/xlsxread.ts`); belum .xls lama.
- **Auto-catat notifikasi (Android)**: `core/notifparse.ts` (parser murni; myBCA diuji dengan satu contoh asli dari HP pemilik; GoPay, OVO, DANA, ShopeePay, dan BRI dengan contoh publik; BCA mobile, Mandiri, dan pemasukan myBCA BELUM punya contoh nyata, tambahkan ke tesnya bila ada), `lib/autocatat.ts` (cocokkan dompet lewat nama, dedupe 2 menit, tidak menebak dompet; isi saldo antar dompet sendiri = transfer), plugin Java `NotifListenerService` + `NotificationCapturePlugin` (daftar putih paket, antrean lokal, tes paritas daftar paket Java<->TS). "Catatan Finansial" myBCA (`summary`) adalah ringkasan yang bisa kembar dengan pemberitahuan aplikasi lain, jadi dipasangkan lewat dompet, arah, dan nominal. Nama paket baru harus diperiksa ke Play Store: sampai v0.5.2 paket myBCA keliru, jadi notifikasinya tidak pernah terbaca. Antrean dibaca dengan `pending()` dan baru dihapus `done()` setelah tercatat. Sampai v0.4.1 fitur ini tidak pernah mencatat apa pun (`JSArray.from(JSONArray)` = null); sejak itu diuji ujung ke ujung di emulator dengan notifikasi buatan berpaket `id.dana`, belum dengan notifikasi asli di HP. Pemberian akses notifikasi dilakukan pengguna sendiri di pengaturan sistem.
- **Berkas di APK** (`SaveFilePlugin.java`, `lib/download.ts`, `lib/pickfile.ts`): simpan (cadangan, CSV, Excel) dan buka (pulihkan, impor) lewat dialog sistem, dibaca/ditulis kode native. WebView mengabaikan unduhan blob tanpa pesan, dan di HP (WebView 161) cadangan yang sah pernah ditolak saat dibaca lewat `<input type="file">` (penyebab pasti belum terbukti). Input berkas baru wajib memakai `filePicker`, dan `downloadText`/`downloadBytes` harus ditunggu: false = dibatalkan. Jangan spread `{...}` di elemen Svelte (menambah ±1,5 KB ke semua rute). Pemulihan diuji di emulator dengan APK rilis; impor CSV/Excel lewat native belum diuji.
- **Struk** (`PhotoField.svelte`, `ReceiptPlugin.java`, `core/receipt.ts`): di Android foto dari kamera/galeri dibaca ML Kit di HP lalu mengisi nominal dan tanggal yang masih kosong (nama toko hanya untuk menebak kategori, tidak ditulis ke catatan); di web foto hanya dilampirkan. Modelnya diunduh Google Play Services (APK tetap kecil), jadi pemindaian pertama bisa menjawab "belum siap". Total dicari `core/receipttotal.ts`: label longgar ("T0TAL"), diperiksa silang dengan tunai-kembali dan subtotal+pajak, dan null bila ragu (salah lebih buruk daripada kosong). `receiptText` meluruskan foto miring, melengkung, dan terputar 90/180 derajat; ML Kit melapor sudut 0 untuk potongan angka pendek, jadi sudutnya diambil dari baris panjang. Aturan `ComponentRegistrar { <init>(); }` di `proguard-rules.pro` WAJIB ada: tanpanya pemindaian gagal hanya di APK rilis. Foto disimpan di tabel Dexie `photos` (diperkecil), hanya di perangkat: tidak ikut sync maupun cadangan JSON.
- **Widget & pengingat (Android)** (`lib/glance.ts`, `core/glance.ts`, `GlancePlugin`, `AllowanceWidget`): widget menampilkan teks siap pakai per tanggal yang dihitung aplikasi sampai akhir periode, jadi tetap benar saat hari berganti; jangan menaruh hitungan uang di Java. Pengingat tagihan (H-1 dan hari-H, 09.00 WIB) lewat `@capacitor/local-notifications` dengan `isExactNotification: false`; bawaannya membuka layar izin "Alarm & pengingat" setiap aplikasi dibuka. `lib/android.ts` dijalankan layout hanya di APK.
- **Pemberitahuan versi baru** (`lib/updates.ts`, `UpdateNotice.svelte`): APK di luar Play Store menanyakan rilis terbaru ke GitHub paling sering sekali sehari. iPhone di Safari mendapat petunjuk memasang ke layar utama (`InstallHint.svelte`), karena Safari bisa menghapus data situs yang lama tidak dibuka.
- **Subkategori** (`core/categories.ts`, `Category.parentId`): satu tingkat, jenis sama dengan induknya. Laporan menggabungkan ke induk dengan rinciannya; anggaran induk mencakup belanja subkategori. Pilihan kategori di formulir memakai `CategoryOptions.svelte`.
- **E2E (Playwright)**: `apps/app/e2e`, jalankan `pnpm --filter @tl/app e2e` setelah `pnpm build` (server statis `e2e/serve.mjs` menyajikan `build/`, BUKAN `vite preview` yang tak punya index.html). Lokal memakai Chrome terpasang; CI memakai Chromium (`E2E_CHANNEL=chromium`). Mencakup catat, persisten, **offline dengan service worker**, ekspor CSV, kunci PIN; HP (Pixel 7) dan desktop. Uji satu kali pernah gagal karena timeout visibilitas saat mesin sibuk (lulus saat diulang).
- Skema fitur lanjutan dipisah ke `packages/shared/src/schemas-extra.ts` + `sideEffects: false` agar tidak ikut JS awal rute lain; `runDueRecurring`, auto-catat, ekspor, PIN dimuat lazy.
- Proyek Android (Capacitor): **berhasil di-build 24 Des 2026** (debug 5,2 MB; rilis dengan R8 1,45 MB, belum ditandatangani); **diuji sebagian di HP (Xiaomi, Android 16)**: catat lewat keypad, simpan tanpa internet, dan data bertahan setelah ditutup paksa. Di APK service worker sengaja dimatikan (`lib/sw.ts`), karena cache-nya menyajikan kode lama setelah APK diperbarui. Proxy plugin Capacitor jangan dikembalikan langsung dari fungsi async (`await` memanggil `then()` di native); bungkus dalam objek. Belum diuji di HP: tirai status bar saat digulir, tombol kembali. Butuh JDK 21, Node >= 24 (Capacitor CLI), SDK platform 37.0. Di mesin dev semuanya ada di `~/Android` (`jdk-21`, `node-24`, `Sdk`), tidak mengganti versi sistem. Build: `export JAVA_HOME=~/Android/jdk-21 ANDROID_HOME=~/Android/Sdk PATH=~/Android/node-24/bin:$PATH`, lalu build web dengan `VITE_API_URL` terisi, `cap sync android`, dan `./gradlew assembleDebug` di `apps/app/android`.

**Belum (urutan kerja berikutnya):**

1. **Login di Android native: kode selesai, sudah terkompilasi, BELUM diuji di perangkat** (allowlist skema kustom dan migrasi `0002` sudah diterapkan di produksi). Alur: `@capacitor/browser` (Custom Tabs) → Google → server mengalihkan ke `id.trilinedlabs.keuangan://auth?code=…` (intent-filter di manifest) → `@capacitor/app` `appUrlOpen`/`getLaunchUrl` → tukar kode. Skema kustom bisa dibajak aplikasi lain, jadi tahap tukar-kode memakai PKCE sendiri (`app_challenge` di `/auth/google/start`, `verifier` di `POST /auth/token`; wajib untuk return_to non-http; kode hangus bila verifier salah). Token sesi disimpan terenkripsi AES-GCM di Android Keystore lewat plugin lokal `SecureToken` (tidak memakai plugin pihak ketiga karena yang ada baru mendukung Capacitor 8). Kode: `apps/app/src/lib/native.ts`, `auth.ts`, `AccountBar.svelte`. **Sebelum rilis:** uji login di perangkat (termasuk cold start via deep link dan batal di Custom Tab), tambahkan `id.trilinedlabs.keuangan://auth` ke `AUTH_RETURN_ALLOWLIST`, dan terapkan migrasi `0002`.
2. **Gerbang premium**: sync sudah ditegakkan di server; sisanya: Play Billing, auto-catat sebagai fitur premium (keputusan produk), uji Midtrans sungguhan.
3. Bisa dikerjakan di mesin ini: terjemahan judul laporan cetak/PDF, kurs/konversi bila diputuskan.
4. Butuh perangkat: uji redesign (app bar, tirai status bar, tombol kembali) di HP kelas bawah, uji auto-catat dengan notifikasi asli, uji widget, pengingat, sidik jari, suara, dan struk di HP sungguhan (baru diuji di emulator Android 16), Play Billing.
5. Butuh akun/layanan luar: backup Google Drive, Sentry/UptimeRobot, dompet keluarga & split bill lintas perangkat (butuh desain berbagi data di server), enkripsi end-to-end.

**Menunggu pemilik (konfigurasi, bukan kode):**

- **Login Google (sync):** OAuth client dan `GOOGLE_CLIENT_ID` sudah ada; tinggal secret `GOOGLE_CLIENT_SECRET` di Worker `keuangan-api` (`wrangler secret put` atau dashboard Cloudflare) dan layar persetujuan dipublikasikan (bukan mode Testing). Sampai secret ada, `/auth/*` menjawab 503.
- **Midtrans:** `wrangler secret put MIDTRANS_SERVER_KEY` dan Notification URL `https://api-keuanganku.project-kevin.my.id/webhooks/midtrans`. Sampai itu, checkout menjawab 503. Kunci sandbox jangan dipasang di Worker produksi (siapa pun bisa "membayar" dengan kartu uji dan mendapat Premium); untuk kunci produksi aktifkan juga `MIDTRANS_ENV = "production"` di `wrangler.toml`.
- **Email kontak privasi:** isi `BRAND.contactEmail`.

**Deploy (sudah jalan):** web `https://keuanganku.project-kevin.my.id` (Worker `keuangan-web`, aset statis + fallback SPA, `apps/app/wrangler.toml`), API `https://api-keuanganku.project-kevin.my.id` (Worker `keuangan-api`), D1 `keuangan`. Setiap push ke `main-prod` menjalankan job `verify` lalu `deploy` (migrasi D1 remote → deploy API → build web dengan `VITE_API_URL` → deploy web → smoke test). Secret GitHub: `CLOUDFLARE_API_TOKEN` (butuh izin Workers + D1 Edit + zona) dan `CLOUDFLARE_ACCOUNT_ID`.

**Setup login Google (sekali):** Google Cloud Console → OAuth client "Web application" → Authorized redirect URI `<PUBLIC_API_URL>/auth/google/callback`; isi `GOOGLE_CLIENT_ID`, `PUBLIC_API_URL`, `AUTH_RETURN_ALLOWLIST` di `wrangler.toml`, dan `GOOGLE_CLIENT_SECRET` via `wrangler secret put` (lokal: `apps/api/.dev.vars`, lihat `.dev.vars.example`). Terapkan migrasi `0001_auth`. Di `apps/app/.env` isi `VITE_API_URL`. Belum pernah dicoba terhadap Google sungguhan (tes memakai Google palsu).

**Anggaran performa saat ini:** JS awal terbesar per rute ±99 KB gzip dari batas 100 KB (rute `nodes/15`, Dompet); Tagihan ±74 KB sejak `#lib/recurring` dimuat lazy, Hari ini ±76 KB dan Profil ±75 KB sejak `#lib/repo` dan `#lib/sync` (menyeret Zod ±24 KB) dimuat lazy di sana. Diukur `node apps/app/scripts/bundle-size.mjs` setelah `pnpm build`: entry + layout + node halaman, import statis saja. Rute yang mengimpor repo/skema secara statis (Dompet, Tagihan, dll.) mendekati batas: fitur baru di sana harus lazy. Opsi pelonggaran terbesar: ganti Zod di klien dengan validasi ringan. Jangan impor `BRAND` dari `@tl/shared` (menyeret Zod); pakai `@tl/shared/brand`. Jangan impor `$app/navigation` di layout (menambah ±14 KB ke setiap rute).

**Logo:** huruf S dari dua garis (putih = uang keluar, biru = uang masuk) di atas ink. Bentuknya ditulis di `apps/app/scripts/gen-icons.mjs` (menghasilkan `static/icon-*.png`), `favicon.svg`, `Sidebar.svelte`, dan vektor `res/drawable/ic_launcher_{background,foreground,monochrome}.xml` (ikon adaptif, ikon bertema, dan layar pembuka Android); ubah bersama-sama.

**Desain (TrilinedLabs):** token warna semantik di `apps/app/src/routes/layout.css` (ink `#0A1230` utama, sky `#2E9BFF` aksen; kelas `bg-surface`, `text-muted`, `text-income`, `text-expense`, dst.; mode gelap = menukar variabel di `.dark`). Komponen dasar CSS: `.page`, `.card`, `.btn btn-primary|secondary|ghost|danger`, `.field`, `.field-label`, `.seg`, `.hero`, `.empty`, `.num`. Font Plus Jakarta Sans (variable, self-host via `@fontsource-variable`). Jangan pakai kelas `slate-*`/`emerald-*` langsung. Dua tampilan dari satu kode, batas `lg` (1024px): **HP** = tab bawah (Hari ini, Riwayat, Rencana, Dompet; Profil lewat ikon di Hari ini) + tombol Catat tengah (lembar bawah `EntrySheet`), satu kolom; **web** = sidebar ink (`Sidebar.svelte`, dimuat lazy hanya di layar lebar), grid dua kolom, dialog catat dengan pintasan `N`. **Redesign UX (commit 0a4a9ff, dari riset Money Manager/Monarch/Material 3):** lembar Catat = keypad kalkulator (`KeypadEntry.svelte`, `evalMoneyExpr` di `core/calc.ts`; kategori diurutkan dari yang paling sering dipakai 90 hari, dompet/kategori terakhir di localStorage `entry.last`; keypad disembunyikan bila pointer halus/desktop) dengan mode "Ketik" (QuickEntry); Riwayat punya tampilan Daftar/Kalender (`MonthCalendar.svelte`, `calendarMonth` di `core/calendar.ts`, hanya Rupiah) dan kolom cari; di HP halaman turunan (peta `SUB` di `+layout.svelte`: Anggaran, Tagihan, Tujuan, Ringkasan, Utang, Bagi tagihan, Profil, Kategori, Impor) memakai app bar dengan tombol kembali dan tab bawah disembunyikan. Diuji di browser (Playwright, 360 px dan 1440 px), di HP Android baru Beranda dan keypad yang diuji. Ikon: SVG garis dari `#lib/icons` (navigasi di `#lib/icons-nav` agar layout tetap kecil), `<Icon svg={icons.x} />`; jangan pakai emoji untuk ikon UI.

## Aturan data (penting, mudah salah)

- **Uang = integer satuan terkecil, tidak pernah float.** Rupiah tanpa desimal; simpan `amount` (integer) + `currency` (ISO 4217). Format hanya di lapisan tampilan.
- **ID dibuat di klien** (UUIDv7) agar bisa membuat data saat offline.
- Setiap baris punya `updated_at` (UTC, ms) dan `deleted_at` (soft delete). Semua waktu disimpan UTC; tampil di zona waktu pengguna (default `Asia/Jakarta`).
- **Sync**: endpoint `push` (kirim perubahan sejak kursor) dan `pull` (ambil perubahan sejak kursor), resolusi konflik last-write-wins per baris berdasarkan `updated_at`. Operasi harus idempoten. Saldo dompet **dihitung dari transaksi**, bukan disimpan sebagai sumber kebenaran.
- Transfer antar-dompet = **satu baris** transaksi `kind: 'transfer'` dengan `walletId` (asal) dan `toWalletId` (tujuan), bukan pemasukan+pengeluaran lepas; ringkasan bulan mengabaikan transfer (agar laporan tidak berlipat). Transfer lintas mata uang belum didukung.
- Nama tabel Dexie jamak (`transactions`, dst.) karena `db.transaction` bentrok dengan method Dexie.
- Server menyimpan semua entitas di satu tabel `records` (payload JSON tervalidasi Zod); menambah entitas/kolom di `packages/shared` tidak butuh migrasi server.
- Migrasi skema Dexie dan D1 selalu maju (versioned), tidak pernah mengedit migrasi lama.

## Privasi & keamanan

- Data keuangan = sensitif. Tidak ada analytics yang memuat nominal, catatan, atau nama merchant. Crash report dengan data dibersihkan.
- Parsing notifikasi/SMS **hanya on-device**. Hindari izin `READ_SMS` (kebijakan Play Store ketat); pakai Notification Listener dengan penjelasan izin yang jelas dan bisa dimatikan.
- Semua endpoint API: validasi Zod, otorisasi per pengguna (`user_id` dari sesi, bukan dari body), rate limit, tanpa secret di repo (`.env`, `wrangler` secrets).
- Jangan log token, email, atau isi transaksi.
- Pengguna harus bisa **ekspor semua data** dan **hapus akun + data** dari dalam aplikasi (syarat Play Store dan prinsip produk).

## Konvensi kode

- TypeScript `strict`, tanpa `any` kecuali dikomentari alasannya.
- Fungsi kecil, file < ~300 baris, logika bisnis di `packages/core`, bukan di komponen Svelte.
- Dependensi: sebelum menambah paket, cek ukuran bundle (bundlephobia/`vite-bundle-visualizer`). Menambah >10 KB gzip ke JS awal butuh alasan di PR.
- UI: mobile-first, target sentuh ≥ 44 px, kontras WCAG AA, mendukung mode gelap, teks via i18n (`id` default, `en` tersedia), tidak ada string hard-coded.
- Teks/komentar kode: istilah teknis Inggris, teks UI dan dokumen produk Bahasa Indonesia.
- Commit kecil dan Conventional Commits (`feat:`, `fix:`, dst.).

## Definisi selesai

- Tes unit untuk logika di `core`; E2E untuk alur kritis (catat transaksi, offline lalu sync, ekspor).
- Alur diuji **offline** (mode pesawat) dan di perangkat/emulator Android berspesifikasi rendah.
- Anggaran performa di tabel "Tujuan produk" tidak dilanggar (cek ukuran bundle/APK di CI).
- Tidak ada temuan keamanan terbuka pada endpoint atau penanganan data baru.

## Roadmap

1. **MVP** — dompet, kategori, transaksi (pemasukan/pengeluaran/transfer), keypad cepat, laporan bulanan, anggaran, ekspor CSV, penyimpanan lokal, PWA.
2. **Sync & akun** — login, sync multi-perangkat, backup/restore, kunci biometrik.
3. **Android native** — Capacitor, widget input cepat, notifikasi pengingat, transaksi berulang.
4. **Auto-catat** — parser notifikasi bank/e-wallet (Notification Listener), aturan kategori otomatis.
5. **Lanjutan** — hutang-piutang, split bill, target tabungan, scan struk, dompet bersama keluarga, impor dari aplikasi lain, multi-mata uang, E2E encryption.

## Monetisasi (disetujui pemilik: freemium)

Freemium, tanpa iklan. Sync web ↔ aplikasi termasuk dalam paket premium.

- **Gratis**: catat tanpa batas, beberapa dompet, anggaran dasar, laporan bulanan, ekspor CSV.
- **Premium**: sync multi-perangkat, auto-catat notifikasi, scan struk, dompet keluarga, hutang-piutang, laporan lanjutan/ekspor PDF-XLSX, dompet & anggaran tanpa batas.
- Harga awal (hipotesis untuk diuji): Rp 15–25 rb/bulan, Rp 99–149 rb/tahun, lifetime Rp 199–299 rb, uji coba 14 hari.
- Android via Google Play Billing (wajib untuk langganan digital); web via Midtrans/Xendit.
- Tidak menjual data pengguna; tidak ada afiliasi produk investasi/pinjaman.

## Deploy

- Web: Cloudflare Pages, otomatis dari GitHub.
- API: `wrangler deploy` dari GitHub Actions; migrasi D1 dijalankan sebelum deploy; secret lewat `wrangler secret`.
- Android (sekarang): push tag `vX.Y.Z` pada commit yang sudah ada di `main-prod` menjalankan `.github/workflows/release-android.yml` → APK bertanda tangan di GitHub Releases (repo publik, jadi siapa pun bisa mengunduh). `versionCode` dihitung dari tag (1.2.3 → 10203). "Run workflow" manual hanya menghasilkan artifact uji. Keystore rilis ada di `~/.keuangan-keystore` mesin dev dan di secret `ANDROID_KEYSTORE_BASE64`/`ANDROID_KEYSTORE_PASSWORD`; kalau hilang, pengguna APK tidak bisa memperbarui tanpa pasang ulang. APK debug dan rilis beda kunci, jadi tidak bisa saling menimpa.
- Android (nanti, Play Store): AAB bertanda tangan (Play App Signing), jalur uji internal → tertutup → produksi bertahap.
- Dua lingkungan: `staging` dan `production`, database terpisah.
- CI: lint + typecheck + vitest → build → deploy. Cek ukuran bundle/APK di CI.

## Repo

- Remote: `https://github.com/MichaelKevv/secukupnya.git` (dulu `keuangan.ku`; GitHub mengalihkan alamat lama), branch default `main-prod`.
- Isi lama (proyek Laravel) sudah dikosongkan atas permintaan pemilik; tidak ada kode lama yang dipakai ulang.
- Jangan force-push ke `main-prod` tanpa persetujuan pemilik.

## Keputusan yang sudah diambil

- Model: freemium, tanpa iklan, sync web ↔ aplikasi di premium.
- **Nama produk: Secukupnya** (24 Des 2026); di tempat orang belum mengenalnya ditulis "Secukupnya - Pencatat Keuangan" (`BRAND.fullName`), di bawah ikon tetap "Secukupnya", dari ide jatah harian. "Keuangan.ku" tidak dipakai karena beberapa aplikasi sejenis di Play Store sudah bernama KeuanganKu.
- iOS: **ditunda** (setelah Android + web stabil).
- Domain: sementara subdomain `project-kevin.my.id` (lihat bagian Deploy).
- Hosting: Cloudflare (Workers + aset statis + D1).
- **Batas paket gratis (22 Des 2026):** 3 dompet aktif, 3 anggaran, 3 tagihan, 2 tujuan tabungan, dan kuota catat cepat lewat teks (10 per hari). Premium membuka semua batas itu. **Tidak ada fitur yang wajib login**; belum login = paket gratis. Data yang sudah ada tidak pernah dikunci/dihapus saat langganan berakhir, hanya menambah baru di atas batas yang ditolak.
- **Multi-mata uang:** dompet non-IDR ditampilkan terpisah, tidak pernah dikonversi atau dijumlahkan ke total Rupiah (tanpa kurs).
- **Cadangan D1 terjadwal ke R2:** ditunda; cukup Time Travel D1.

## Distribusi Android (hemat biaya)

1. Awal: rilis sebagai **PWA** (gratis, tanpa toko, tanpa potongan Google; bayar via Midtrans/Xendit). Catatan: auto-catat notifikasi butuh APK native, tidak bisa di PWA.
2. Setelah ada pendapatan yang menutup biaya: daftar Google Play Console (USD 25 sekali bayar) untuk reach, kepercayaan, dan auto-update.
3. Distribusi APK langsung / toko alternatif hanya pelengkap. Android developer verification di Indonesia sejak 30 Sep 2026 baru berlaku untuk toko aplikasi yang ikut serta, belum untuk APK yang diunduh langsung (dicek 24 Des 2026 dari sumber sekunder); perluasan global direncanakan 2027, cek lagi sebelum itu.

## Pertanyaan terbuka (putuskan lalu hapus dari sini)

- Merek "Secukupnya" belum dicek di PDKI dan App Store, dan handle sosial belum diamankan.
- Auto-catat notifikasi: premium atau gratis (usulan: premium dengan uji coba 14 hari)?
