import type { BillReminder, OcrLine } from '@tl/core';
import { isNative } from './native';

/**
 * Kemampuan HP Android selain login dan notifikasi bank (lihat native.ts): widget, pengingat, suara,
 * foto struk, dan sidik jari. Modul ini hanya diimpor lazy. Proxy plugin tidak boleh dikembalikan
 * langsung dari fungsi async (lihat catatan di native.ts), jadi selalu dibungkus objek.
 */
interface GlancePlugin {
  update(opts: { data: string }): Promise<void>;
  pin(): Promise<{ supported: boolean }>;
  takeAction(): Promise<{ action: string | null }>;
  addListener(event: 'action', fn: () => void): Promise<unknown>;
}
interface VoicePlugin {
  listen(opts: { language: string; prompt: string }): Promise<{ text: string | null }>;
}
interface ReceiptPlugin {
  scan(opts: { title: string }): Promise<{
    cancelled?: boolean;
    jpeg?: string;
    lines?: OcrLine[];
    /** Pembaca teks (Google Play Services) belum terunduh atau tidak ada di HP ini. */
    unreadable?: boolean;
  }>;
}
interface BiometricPlugin {
  available(): Promise<{ available: boolean }>;
  verify(opts: { title: string; cancel: string }): Promise<{ ok: boolean }>;
}

async function plugin<T>(name: string): Promise<{ api: T }> {
  const { registerPlugin } = await import('@capacitor/core');
  return { api: registerPlugin<T>(name) };
}

// ---------------------------------------------------------------- widget & pintasan

export async function updateWidget(data: unknown): Promise<void> {
  await (await plugin<GlancePlugin>('Glance')).api.update({ data: JSON.stringify(data) });
}

/** Minta launcher memasang widget; false bila launcher tidak mendukung permintaan ini. */
export async function pinWidget(): Promise<boolean> {
  return (await (await plugin<GlancePlugin>('Glance')).api.pin()).supported;
}

/** Tindakan dari widget atau pengingat ("entry", "bills"), sekarang dan setiap kali diketuk lagi. */
export async function listenForActions(run: (action: string) => void): Promise<void> {
  const { api } = await plugin<GlancePlugin>('Glance');
  const take = async () => {
    const { action } = await api.takeAction();
    if (action) run(action);
  };
  await api.addListener('action', () => void take());
  await take();
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  await LocalNotifications.addListener('localNotificationActionPerformed', () => run('bills'));
}

// ---------------------------------------------------------------- pengingat tagihan

const CHANNEL = 'tagihan';

export async function askNotificationPermission(): Promise<boolean> {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  return (await LocalNotifications.requestPermissions()).display === 'granted';
}

/** Ganti seluruh jadwal pengingat. Daftar kosong = matikan semua. */
export async function scheduleReminders(
  reminders: readonly BillReminder[],
  channelName: string,
): Promise<void> {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const { notifications: pending } = await LocalNotifications.getPending();
  const keep = new Set(reminders.map((r) => r.id));
  const gone = pending.filter((p) => !keep.has(p.id)).map((p) => ({ id: p.id }));
  if (gone.length) await LocalNotifications.cancel({ notifications: gone });
  if (reminders.length === 0) return;
  await LocalNotifications.createChannel({ id: CHANNEL, name: channelName, importance: 4 });
  await LocalNotifications.schedule({
    notifications: reminders.map((r) => ({
      id: r.id,
      title: r.title,
      body: r.body,
      channelId: CHANNEL,
      smallIcon: 'ic_stat_secukupnya',
      // Bawaan plugin `true` membuka layar izin "Alarm & pengingat"; selisih beberapa menit tak apa.
      isExactNotification: false,
      schedule: { at: new Date(r.at), allowWhileIdle: true },
    })),
  });
}

// ---------------------------------------------------------------- suara

interface WebRecognition {
  lang: string;
  onresult: (e: { results: { [i: number]: { [i: number]: { transcript: string } } } }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start(): void;
}
const webRecognition = (): (new () => WebRecognition) | undefined => {
  const w = globalThis as {
    SpeechRecognition?: new () => WebRecognition;
    webkitSpeechRecognition?: new () => WebRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export const voiceSupported = (): boolean => isNative() || webRecognition() !== undefined;

/** Dengarkan satu kalimat; null = dibatalkan atau tidak ada suara. Melempar bila tidak tersedia. */
export async function listen(language: string, prompt: string): Promise<string | null> {
  if (isNative()) {
    return (await (await plugin<VoicePlugin>('Voice')).api.listen({ language, prompt })).text;
  }
  const Recognition = webRecognition();
  if (!Recognition) throw new Error('unavailable');
  return new Promise((resolve, reject) => {
    const r = new Recognition();
    r.lang = language;
    r.onresult = (e) => resolve(e.results[0]?.[0]?.transcript ?? null);
    r.onerror = (e) =>
      e.error === 'no-speech' || e.error === 'aborted' ? resolve(null) : reject(new Error(e.error));
    r.onend = () => resolve(null);
    r.start();
  });
}

// ---------------------------------------------------------------- foto struk

export interface ScannedReceipt {
  photo: Blob;
  lines: OcrLine[];
  unreadable: boolean;
}

/** Kamera atau galeri lewat dialog Android, lalu teksnya dibaca di HP. null = dibatalkan. */
export async function scanReceipt(title: string): Promise<ScannedReceipt | null> {
  const r = await (await plugin<ReceiptPlugin>('Receipt')).api.scan({ title });
  if (r.cancelled || !r.jpeg) return null;
  const bytes = Uint8Array.from(atob(r.jpeg), (c) => c.charCodeAt(0));
  return {
    photo: new Blob([bytes], { type: 'image/jpeg' }),
    lines: r.lines ?? [],
    unreadable: r.unreadable === true,
  };
}

// ---------------------------------------------------------------- sidik jari / wajah

export async function biometricAvailable(): Promise<boolean> {
  if (!isNative()) return false;
  return (await (await plugin<BiometricPlugin>('Biometric')).api.available()).available;
}

export async function biometricVerify(title: string, cancel: string): Promise<boolean> {
  return (await (await plugin<BiometricPlugin>('Biometric')).api.verify({ title, cancel })).ok;
}
