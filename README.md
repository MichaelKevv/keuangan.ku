# Keuangan (nama produk belum final)

Pencatat keuangan pribadi untuk **web (PWA) dan Android**, offline-first dengan sinkronisasi opsional.
Milik TrilinedLabs. Panduan lengkap untuk pengembang dan Claude Code ada di [CLAUDE.md](CLAUDE.md).

## Struktur

```
apps/app        SvelteKit (SPA statis) = web PWA + sumber build Android (Capacitor)
apps/api        Hono di Cloudflare Workers + D1 (sync server)
packages/core   logika murni: uang, saldo, anggaran, LWW, UUIDv7
packages/shared skema Zod + kontrak sync + identitas produk (brand.ts)
```

## Mulai

Butuh Node 22+ dan pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm dev            # web di http://localhost:5173
pnpm test           # semua tes (core, api, app)
pnpm check          # typecheck semua paket
pnpm build          # build web statis -> apps/app/build
```

### API lokal
```bash
pnpm --filter @tl/api db:migrate:local   # buat DB D1 lokal
pnpm dev:api                             # http://localhost:8787
```
Login memakai Google. Tanpa konfigurasi, `/auth/*` menjawab 503 dan `/v1/*` 401 (fail-closed); `/health`
terbuka. Cara mengaktifkan: lihat "Setup login Google" di CLAUDE.md dan `apps/api/.dev.vars.example`.

### Android
Butuh JDK 17+ dan Android Studio (SDK).
```bash
pnpm android:sync   # build web + salin ke proyek Android
pnpm android:open   # buka di Android Studio
```

## Deploy (rencana)
Web: Cloudflare Pages. API: `wrangler deploy` (buat D1 dulu: `wrangler d1 create keuangan`, isi `database_id`
di `apps/api/wrangler.toml`). Android: AAB bertanda tangan lewat Play Console. Detail di CLAUDE.md.
