import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-static';
import { withPwa } from '@vite-pwa/sveltekit';
import { defineConfig } from 'vite';
import { BRAND } from '../../packages/shared/src/brand';

const THEME = '#0A1230';

export default defineConfig({
  plugins: [
    tailwindcss(),
    // withPwa(configSvelteKit, opsiPwa) menggantikan sveltekit() (API @vite-pwa/sveltekit v2).
    withPwa(
      {
        compilerOptions: {
          // Force runes mode for the project, except for libraries. Can be removed in svelte 6.
          runes: ({ filename }) =>
            filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
        },
        // SPA statis: satu build dipakai untuk web (PWA) dan Capacitor (Android).
        adapter: adapter({ fallback: 'index.html' }),
      },
      {
        registerType: 'autoUpdate',
        manifest: {
          name: BRAND.fullName,
          short_name: BRAND.name,
          description: 'Pencatat keuangan pribadi yang cepat dan bisa dipakai offline.',
          lang: 'id',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          background_color: '#ffffff',
          theme_color: THEME,
          icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        // Mode SPA: fallback index.html ikut di-precache agar navigasi offline jalan.
        kit: { spa: true, adapterFallback: 'index.html' },
        // Tidak ada halaman prerender (SPA), jadi pola prerendered/ bawaan boleh kosong.
        generateSW: { globStrict: false },
      },
    ),
  ],
});
