// Membuat PNG ikon web dari satu gambar logo (huruf S dua garis: uang masuk dan uang keluar).
// Jalankan: node scripts/gen-icons.mjs (memakai Chromium Playwright; set CHROME=/path/browser
// untuk memakai browser terpasang).
// Bentuk yang sama ditulis ulang sebagai vektor di res/drawable/ic_launcher_*.xml, favicon.svg,
// dan Sidebar.svelte: ubah bersama-sama.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Kotak 72 = bagian ikon adaptif Android yang terlihat; isi di dalam zona aman maskable. */
const svg = (px) => `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}"
  viewBox="0 0 72 72" style="display:block">
  <defs><radialGradient id="g" cx="1" cy="0" r="1.1">
    <stop stop-color="#2e9bff" stop-opacity=".26"/>
    <stop offset=".6" stop-color="#2e9bff" stop-opacity="0"/>
  </radialGradient></defs>
  <path fill="#0a1230" d="M0 0h72v72H0z"/><path fill="url(#g)" d="M0 0h72v72H0z"/>
  <g fill="none" stroke-width="9" stroke-linecap="round">
    <path stroke="#2e9bff" d="M36 36h4.8a7.7 7.7 0 0 1 0 15.4H23.5"/>
    <path stroke="#fff" d="M48.5 20.6H31.2a7.7 7.7 0 0 0 0 15.4H36"/>
  </g></svg>`;

const browser = await chromium.launch({ executablePath: process.env.CHROME });
const page = await browser.newPage();
// Kotak penuh: sudutnya dipotong sendiri oleh sistem (maskable, apple-touch-icon).
for (const px of [192, 512]) {
  await page.setViewportSize({ width: px, height: px });
  await page.setContent(`<style>body{margin:0}</style>${svg(px)}`);
  await page.screenshot({ path: join(root, `static/icon-${px}.png`) });
  console.log(`icon-${px}.png`);
}
await browser.close();
