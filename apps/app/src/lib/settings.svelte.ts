import { assertStartDay, type Lang } from '@tl/core';

/**
 * Pengaturan per perangkat (localStorage, TIDAK disinkronkan): awal bulan keuangan, tema, bahasa.
 * Reaktif (Svelte 5 rune) supaya halaman otomatis menghitung ulang saat nilainya berubah.
 */
export type Theme = 'system' | 'light' | 'dark';
const KEY = 'settings';

interface Stored {
  startDay: number;
  theme: Theme;
  lang: Lang;
}

const DEFAULTS: Stored = { startDay: 1, theme: 'system', lang: 'id' };

/** Baca dan bersihkan nilai tersimpan; nilai rusak/di luar rentang jatuh ke bawaan. */
export function parseSettings(raw: string | null): Stored {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<Stored> | null;
    const startDay = Number.isInteger(v?.startDay) ? (v!.startDay as number) : DEFAULTS.startDay;
    let valid = true;
    try {
      assertStartDay(startDay);
    } catch {
      valid = false;
    }
    const theme: Theme =
      v?.theme === 'light' || v?.theme === 'dark' || v?.theme === 'system'
        ? v.theme
        : DEFAULTS.theme;
    const lang: Lang = v?.lang === 'en' ? 'en' : 'id';
    return { startDay: valid ? startDay : DEFAULTS.startDay, theme, lang };
  } catch {
    return { ...DEFAULTS };
  }
}

const storage = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

const state = $state<Stored>(parseSettings(storage()?.getItem(KEY) ?? null));

function persist() {
  storage()?.setItem(
    KEY,
    JSON.stringify({ startDay: state.startDay, theme: state.theme, lang: state.lang }),
  );
}

function applyTheme() {
  if (typeof document === 'undefined') return;
  const dark =
    state.theme === 'dark' ||
    (state.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

export const settings = {
  get startDay() {
    return state.startDay;
  },
  get theme() {
    return state.theme;
  },
  get lang() {
    return state.lang;
  },
  /** Bahasa dipasang saat aplikasi mulai (hooks.client.ts), jadi perlu muat ulang setelah diganti. */
  setLang(lang: Lang) {
    state.lang = lang;
    persist();
  },
  setStartDay(day: number) {
    assertStartDay(day);
    state.startDay = day;
    persist();
  },
  setTheme(theme: Theme) {
    state.theme = theme;
    persist();
    applyTheme();
  },
  /** Panggil sekali saat aplikasi mulai; juga mengikuti perubahan tema sistem saat mode "system". */
  init() {
    applyTheme();
    if (typeof matchMedia !== 'undefined') {
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
    }
  },
};
