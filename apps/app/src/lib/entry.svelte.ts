/**
 * Status lembar "Catat transaksi" yang bisa dibuka dari mana saja (tombol tengah di HP,
 * tombol sidebar / pintasan N di web). Komponennya dimuat saat pertama dibuka agar JS awal tetap kecil.
 */
let open = $state(false);

export const entry = {
  get open() {
    return open;
  },
  show() {
    open = true;
  },
  hide() {
    open = false;
  },
};
