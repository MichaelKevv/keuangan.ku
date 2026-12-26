import { expect, test, type Page } from '@playwright/test';

/** Catat lewat kolom "Catat cepat" di Hari ini (dimuat lazy, jadi ditunggu). */
async function quickAdd(page: Page, text: string) {
  const input = page.getByLabel('Catat cepat').first();
  await expect(input).toBeVisible();
  await input.fill(text);
  await input.press('Enter');
  // Tersimpan = kolom dikosongkan. Teks nominal juga muncul di pratinjau sebelum disimpan,
  // jadi memeriksa "Rp …" saja tidak cukup.
  await expect(input).toHaveValue('');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main, #isi').first()).toBeVisible();
});

test('catat pengeluaran dengan teks bebas lalu tampil di daftar', async ({ page }) => {
  await quickAdd(page, 'bensin 20rb');
  await expect(page.getByText('Rp 20.000').first()).toBeVisible();
});

test('jatah harian: atur batas di Hari ini, belanja langsung memotongnya', async ({ page }) => {
  const amount = async () => {
    const text = await page.locator('section[aria-labelledby="daily-title"] p').first().innerText();
    return Number(text.replace(/\D/g, ''));
  };
  // 31 jt: jatah per hari minimal 1 jt, berapa pun sisa hari bulan ini.
  await page.getByLabel(/^Berapa batas belanja Anda sampai/).fill('31jt');
  await page.getByRole('button', { name: 'Pakai batas ini' }).click();
  await expect(page.getByText('Masih boleh belanja hari ini')).toBeVisible();
  const before = await amount();
  expect(before).toBeGreaterThanOrEqual(1_000_000);
  await quickAdd(page, 'bensin 20rb');
  await expect.poll(amount).toBe(before - 20_000);
});

test('lembar Catat: efek ke jatah hari ini terlihat sebelum disimpan', async ({ page }) => {
  await page.getByLabel(/^Berapa batas belanja Anda sampai/).fill('31jt');
  await page.getByRole('button', { name: 'Pakai batas ini' }).click();
  await expect(page.getByText('Masih boleh belanja hari ini')).toBeVisible();
  const wide = await page.evaluate(() => matchMedia('(min-width: 64rem)').matches);
  if (!wide) await page.setViewportSize({ width: 360, height: 640 }); // HP kecil
  const open = wide
    ? page.getByRole('button', { name: 'Catat transaksi' })
    : page.getByRole('navigation').getByRole('button', { name: 'Catat' });
  await open.click();

  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Ketik' }).click();
  await expect(sheet.getByLabel('Catat cepat')).toBeVisible();
  await sheet.getByRole('button', { name: 'Keypad' }).click();
  const left = sheet.getByText('Sisa jatah hari ini').locator('..').locator('b');
  const before = Number((await left.innerText()).replace(/\D/g, ''));
  await sheet.getByRole('textbox', { name: /Nominal/ }).pressSequentially('20000');
  const rp = (n: number) => `Rp ${new Intl.NumberFormat('id-ID').format(n)}`;
  await expect(left).toHaveText(rp(before - 20_000));
  // Pemasukan tidak memotong jatah.
  await sheet.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(left).toBeHidden();
  await sheet.getByRole('button', { name: 'Keluar', exact: true }).click();
  // Simpan selalu terlihat tanpa menggulir, juga di layar kecil.
  const save = sheet.getByRole('button', { name: 'Simpan' }).filter({ visible: true });
  await expect(save).toBeInViewport({ ratio: 1 });
  await save.click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(rp(before - 20_000)).first()).toBeVisible();
});

test('riwayat: transaksi hari ini tampil dan bisa disaring per jenis', async ({ page }) => {
  await quickAdd(page, 'bensin 20rb');
  await page.getByRole('link', { name: 'Lihat semua di Riwayat' }).click();
  await expect(page.getByRole('heading', { name: 'Riwayat', exact: true })).toBeVisible();
  const row = page.getByRole('button', { name: /Ubah transaksi:/ });
  await expect(row).toHaveCount(1);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole('button', { name: 'Keluar', exact: true }).click();
  await expect(row).toHaveCount(1);
});

test('catat cepat: jenis bisa diganti dari pratinjau sebelum disimpan', async ({ page }) => {
  await page.goto('/');
  const field = page.getByPlaceholder('bensin 20rb bca').first();
  await field.fill('uang saku 50k');
  await expect(page.getByRole('button', { name: /^Pemasukan\. Ketuk/ })).toBeVisible();
  await field.fill('titipan 50k');
  await page.getByRole('button', { name: /^Pengeluaran\. Ketuk/ }).click();
  await expect(page.getByRole('button', { name: /^Pemasukan\. Ketuk/ })).toBeVisible();
  await expect(field).toBeFocused();
  await field.press('Enter');
  await expect(page.getByText('+Rp 50.000').filter({ visible: true }).first()).toBeVisible();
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
    '/history',
    '/plan',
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

test('Riwayat: pencarian mencakup semua bulan', async ({ page }) => {
  await quickAdd(page, 'bensin 20rb');
  await page.goto('/history');
  await page.getByRole('button', { name: 'Bulan sebelumnya' }).locator('visible=true').click();
  await expect(page.getByText('Belum ada transaksi di bulan ini.', { exact: false })).toBeVisible();
  await page.getByRole('searchbox').fill('BENSIN');
  await expect(page.getByText('1 transaksi di semua bulan')).toBeVisible();
  await expect(page.getByRole('button', { name: /bensin/ })).toBeVisible();
});

test('subkategori: dibuat di bawah kategori utama dan bisa dipilih', async ({ page }) => {
  await quickAdd(page, 'bensin 20rb'); // kategori awal sudah dibuat
  await page.goto('/categories');
  await page.getByRole('button', { name: 'Tambah kategori' }).click();
  await page.getByLabel('Nama').fill('Ngopi');
  await page.getByLabel('Bagian dari').selectOption({ label: '🍜 Makan & Minum' });
  await page.getByRole('button', { name: 'Simpan' }).click();
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Ngopi' }).getByText('Makan & Minum'),
  ).toBeVisible();
  // Tampil tepat setelah induknya.
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Makan & Minum' }).nth(1),
  ).toContainText('Ngopi');
});

test('foto struk: dilampirkan saat mencatat, terlihat lagi saat diubah', async ({ page }) => {
  const wide = await page.evaluate(() => matchMedia('(min-width: 64rem)').matches);
  await (
    wide
      ? page.getByRole('button', { name: 'Catat transaksi' })
      : page.getByRole('navigation').getByRole('button', { name: 'Catat' })
  ).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('textbox', { name: /Nominal/ }).pressSequentially('45000');
  await sheet.locator('input[type=file]').setInputFiles('static/icon-192.png');
  await expect(sheet.getByText('Foto hanya tersimpan di perangkat ini.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Simpan' }).click();
  await page.goto('/history');
  await page
    .getByRole('button', { name: /45\.000/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Lihat foto struk' }).click();
  await expect(page.getByRole('img', { name: 'Foto struk' })).toBeVisible();
});

test('utang piutang mengubah saldo dompet, tanpa dihitung sebagai pemasukan', async ({ page }) => {
  const total = async (rp: string) => {
    await page.goto('/wallets');
    // HP dan web menampilkan total di tempat berbeda; saldo per dompet sama-sama ada di daftar.
    await expect(
      page.getByRole('region', { name: 'Daftar dompet' }).getByText(rp, { exact: true }),
    ).toBeVisible();
  };
  await page.goto('/debts');
  await page
    .getByRole('button', { name: /^Tambah/ })
    .first()
    .click();
  await page.getByRole('radio', { name: 'Utang (saya meminjam)' }).click();
  await page.getByLabel('Nama orang').fill('Arjuna');
  await page.getByLabel('Nominal').fill('150000');
  await expect(page.getByLabel('Uang masuk ke').locator('option:checked')).toHaveText('Tunai');
  await page.getByRole('button', { name: 'Simpan' }).click();
  await expect(page.getByRole('article')).toContainText('Rp 150.000');
  await total('Rp 150.000');

  await page.goto('/debts');
  await page.getByRole('button', { name: 'Bayar', exact: true }).click();
  await page.getByLabel('Nominal pembayaran').fill('50000');
  await page.getByRole('button', { name: 'Simpan' }).click();
  await expect(page.getByRole('article')).toContainText('dari Rp 150.000');
  await total('Rp 100.000');

  // Terlihat di Riwayat, dan ringkasan pemasukan tetap nol.
  await page.goto('/history');
  await expect(page.getByRole('link', { name: /Pinjam dari Arjuna/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Bayar utang ke Arjuna/ })).toBeVisible();
  const income = page.locator('dl > div').filter({ hasText: 'Pemasukan' });
  await expect(income).toContainText('Rp 0');

  // Catatan dari versi lama (tanpa dompet) menunggu pilihan pengguna.
  await page.evaluate(
    () =>
      new Promise<void>((done, fail) => {
        const open = indexedDB.open('keuangan');
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction(['debts', 'debtPayments'], 'readwrite');
          for (const name of ['debts', 'debtPayments']) {
            const store = tx.objectStore(name);
            store.getAll().onsuccess = (e) => {
              for (const row of (e.target as IDBRequest).result) {
                delete row.walletId;
                store.put(row);
              }
            };
          }
          tx.oncomplete = () => (open.result.close(), done());
        };
      }),
  );
  await total('Rp 0');
  await page.goto('/debts');
  await expect(page.getByText('Belum memengaruhi saldo.', { exact: false })).toBeVisible();
  if (process.env.SHOT)
    await page.screenshot({ path: `${process.env.SHOT}-${test.info().project.name}.png` });
  await page.getByRole('button', { name: 'Terapkan' }).click();
  await expect(page.getByRole('button', { name: 'Terapkan' })).toHaveCount(0);
  await total('Rp 100.000');
});

test('ubah saldo dompet: selisihnya dicatat, atau dibetulkan saja', async ({ page }) => {
  await quickAdd(page, 'gaji 100rb');
  await page.goto('/wallets');
  const wallets = page.getByRole('region', { name: 'Daftar dompet' });
  const edit = async (text: string) => {
    await page.getByRole('button', { name: 'Ubah Tunai' }).click();
    await page.getByLabel('Saldo saat ini').fill(text);
  };
  await page.getByRole('button', { name: 'Ubah Tunai' }).click();
  await expect(page.getByLabel('Saldo saat ini')).toHaveValue('100.000');

  await edit('60000');
  await expect(page.getByText('−Rp 40.000')).toBeVisible();
  await page.getByLabel('Kategori').selectOption({ label: '🍜 Makan & Minum' });
  if (process.env.SHOT) {
    await page.screenshot({ path: `${process.env.SHOT}-${test.info().project.name}.png` });
  }
  await page.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(wallets.getByText('Rp 60.000', { exact: true })).toBeVisible();

  await edit('0');
  await page.getByRole('radio', { name: 'Betulkan saja' }).click();
  await page.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(wallets.getByText('Rp 0', { exact: true })).toBeVisible();

  await page.goto('/history');
  await expect(page.getByText('Penyesuaian saldo').first()).toBeAttached();
  await expect(page.locator('dl > div').filter({ hasText: 'Pengeluaran' })).toContainText(
    'Rp 40.000',
  );
});
