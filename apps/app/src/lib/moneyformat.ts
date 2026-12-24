import { amountTextOf, caretAfter, groupsWhileTyping, typeAmount } from '@tl/core';

/** Pasang pemformat titik ribuan pada satu kolom; mengembalikan fungsi pelepas. */
export function attachMoneyFormat(node: HTMLInputElement, currency: string): () => void {
  if (!groupsWhileTyping(currency)) return () => {};
  let state = amountTextOf(node.value);
  // Nilai bisa diubah program (formulir dibuka/dikosongkan) di antara dua ketikan.
  const sync = () => {
    if (node.value !== state.text) state = amountTextOf(node.value);
  };
  const format = () => {
    const raw = node.value;
    const caret = node.selectionStart ?? raw.length;
    state = typeAmount(state, raw);
    if (state.text === raw) return;
    node.value = state.text;
    const at = caret === raw.length ? state.text.length : caretAfter(raw, caret, state.text);
    node.setSelectionRange(at, at);
  };
  // Fase capture: berjalan sebelum pendengar bind:value, yang lalu membaca teks yang sudah rapi.
  node.addEventListener('beforeinput', sync);
  node.addEventListener('input', format, true);
  return () => {
    node.removeEventListener('beforeinput', sync);
    node.removeEventListener('input', format, true);
  };
}
