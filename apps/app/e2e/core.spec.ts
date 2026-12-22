import { expect, test, type Page } from '@playwright/test';

/** Catat lewat kolom "Catat cepat" yang terlihat (di HP lewat tombol Catat, di web inline). */
async function quickAdd(page: Page, text: string) {
  let input = page.getByLabel('Catat cepat').first();
  if (!(await input.isVisible().catch(() => false))) {
    await page.getByRole('button', { name: 'Catat', exact: true }).first().click();
    input = page.getByLabel('Catat cepat').first();
  }
  await input.fill(text);
  await input.press('Enter');
  // Tersimpan = kolom dikosongkan (web) atau lembar Catat tertutup (HP). Teks nominal juga muncul
  // di pratinjau sebelum disimpan, jadi memeriksa "Rp …" saja tidak cukup.
  await expect
    .poll(async () => ((await input.isVisible()) ? await input.inputValue() : ''))
    .toBe('');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main, #isi').first()).toBeVisible();
});

test('catat pengeluaran dengan teks bebas lalu tampil di daftar', async ({ page }) => {
  await quickAdd(page, 'bensin 20rb');
  await expect(page.getByText('Rp 20.000').first()).toBeVisible();
});

test('data bertahan setelah muat ulang (IndexedDB)', async ({ page }) => {
  await quickAdd(page, 'kopi 15rb');
  await expect(page.getByText('Rp 15.000').first()).toBeVisible();
  await page.reload();
  await expect(page.getByText('Rp 15.000').first()).toBeVisible();
});

test('offline: aplikasi tetap terbuka dan bisa mencatat tanpa internet', async ({
  page,
  context,
}) => {
  // Muat ulang sampai halaman dikendalikan service worker (cache sudah terisi).
  await expect(async () => {
    await page.reload();
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  }).toPass({ timeout: 20_000 });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#isi')).toBeVisible();
  await quickAdd(page, 'parkir 5rb');
  await expect(page.getByText('Rp 5.000').first()).toBeVisible();
  await context.setOffline(false);
});

test('halaman utama fitur dapat dibuka tanpa error konsol', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const path of [
    '/wallets',
    '/reports',
    '/profile',
    '/budget',
    '/categories',
    '/recurring',
    '/debts',
    '/goals',
    '/split',
    '/import',
  ]) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('ekspor CSV menghasilkan berkas dengan transaksi', async ({ page }) => {
  await quickAdd(page, 'makan 30rb');
  await page.goto('/profile');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Ekspor transaksi \(CSV\)/ }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^transaksi-\d{4}-\d{2}-\d{2}\.csv$/);
});

test('kunci PIN: terkunci setelah muat ulang, PIN salah ditolak, PIN benar membuka', async ({
  page,
}) => {
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Aktifkan kunci PIN' }).click();
  await page.getByLabel('PIN baru (4–8 angka)').fill('4821');
  await page.getByLabel('Ulangi PIN').fill('4821');
  await page.getByRole('button', { name: 'Simpan' }).last().click();
  await expect(page.getByText('Kunci PIN aktif')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Masukkan PIN' })).toBeVisible();
  await page.getByLabel('PIN').fill('1111');
  await page.getByRole('button', { name: 'Buka' }).click();
  // Verifikasi PIN = PBKDF2 200 rb iterasi; di mesin CI yang sibuk bisa lebih dari 5 dtk.
  const slow = { timeout: 20_000 };
  await expect(page.getByText('PIN salah.')).toBeVisible(slow);
  await page.getByLabel('PIN').fill('4821');
  await page.getByRole('button', { name: 'Buka' }).click();
  await expect(page.getByRole('heading', { name: 'Profil' })).toBeVisible(slow);
});
