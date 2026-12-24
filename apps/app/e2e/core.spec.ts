import { expect, test, type Page } from '@playwright/test';

/** Catat lewat kolom "Catat cepat" inline di Beranda (HP dan web; dimuat lazy, jadi ditunggu). */
async function quickAdd(page: Page, text: string) {
  const input = page.getByLabel('Catat cepat').first();
  await expect(input).toBeVisible();
  await input.fill(text);
  await input.press('Enter');
  // Tersimpan = kolom dikosongkan. Teks nominal juga muncul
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
  // Service worker mengunduh seluruh cache dulu; di mesin sibuk bisa lebih dari 20 dtk.
  test.setTimeout(90_000);
  // Muat ulang sampai halaman dikendalikan service worker (cache sudah terisi).
  await expect(async () => {
    await page.reload();
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  }).toPass({ timeout: 45_000 });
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
    // Di HP, halaman turunan menampilkan judul di app bar; h1 tetap ada untuk pembaca layar.
    await expect(page.locator('h1').first()).toBeAttached();
    await expect(page.locator('main').first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('bahasa Inggris: dipilih di Profil, berlaku setelah muat ulang dan bisa dikembalikan', async ({
  page,
}) => {
  await page.goto('/profile');
  await page.getByRole('radio', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: 'Profile', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.goto('/wallets');
  await expect(page.getByRole('heading', { name: 'Wallets', exact: true })).toBeVisible();
  await page.goto('/profile');
  await page.getByRole('radio', { name: 'Indonesia' }).click();
  await expect(page.getByRole('heading', { name: 'Profil', exact: true })).toBeVisible();
});

test('bahasa Inggris: nama bawaan diterjemahkan hanya di tampilan', async ({ page }) => {
  // Tunggu data awal dibuat, lalu ganti bahasa.
  await quickAdd(page, 'parkir 2rb');
  await page.goto('/profile');
  await page.getByRole('radio', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: 'Profile', exact: true })).toBeVisible();

  await page.goto('/categories');
  await expect(page.getByText('Food & Drinks')).toBeVisible();
  // Simpan formulir ubah tanpa mengganti nama: data tersimpan tidak boleh jadi bahasa Inggris.
  await page.getByRole('button', { name: 'Edit Food & Drinks' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeHidden();

  await page.goto('/profile');
  await page.getByRole('radio', { name: 'Indonesia' }).click();
  await expect(page.getByRole('heading', { name: 'Profil', exact: true })).toBeVisible();
  await page.goto('/categories');
  await expect(page.getByText('Makan & Minum')).toBeVisible();
});

test('kolom nominal: titik ribuan otomatis, sufiks tetap terbaca benar', async ({ page }) => {
  await page.goto('/budget');
  const total = page.getByLabel('Batas anggaran total');
  await total.click();
  await page.keyboard.type('1250000');
  await expect(total).toHaveValue('1.250.000');
  // Menyisipkan di tengah: kursor tetap di belakang digit yang diketik.
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('99');
  await expect(total).toHaveValue('199.250.000');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('1500rb');
  await expect(total).toHaveValue('1500rb');
  await total.press('Enter');
  await expect(page.getByText('Rp 1.500.000').first()).toBeVisible();
  // Kolom dikosongkan setelah simpan; ketikan berikutnya mulai bersih.
  await total.click();
  await page.keyboard.type('75000');
  await expect(total).toHaveValue('75.000');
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
