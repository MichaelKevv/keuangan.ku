import { parseNotification, parseQuickEntry, type NotificationInput } from '@tl/core';
import { recentEntries } from './history';
import { db } from './db';
import { addTransaction } from './repo';

/** Notifikasi mentah dari antrean native. Diproses di perangkat; tidak ada yang dikirim ke server. */
export interface RawNotification extends NotificationInput {
  postedAt: number;
}

export interface AutoRecordResult {
  recorded: number;
  /** Bukan transaksi (OTP/promo/saldo) atau arahnya tidak jelas. */
  ignored: number;
  /** Notifikasi kembar dalam jendela dedupe. */
  duplicates: number;
  /** Sumber yang tidak punya dompet bernama sama (mis. "BCA"): pengguna perlu membuatnya. */
  unmatchedSources: string[];
}

const SEEN_KEY = 'notifSeen';
/** Notifikasi yang sama (sumber, arah, nominal, pihak lawan) dalam 2 menit dianggap satu. */
const DEDUPE_MS = 2 * 60_000;

type Seen = { key: string; at: number }[];

/**
 * Mencatat transaksi dari notifikasi bank/e-wallet. Dompet dicocokkan lewat NAMA (nama dompet
 * memuat nama sumber, mis. "BCA Tabungan" cocok untuk BCA). Tanpa dompet yang cocok, notifikasi
 * TIDAK dicatat (tidak menebak), dan sumbernya dilaporkan agar pengguna bisa membuat dompetnya.
 */
export async function processNotifications(
  items: readonly RawNotification[],
): Promise<AutoRecordResult> {
  const result: AutoRecordResult = { recorded: 0, ignored: 0, duplicates: 0, unmatchedSources: [] };
  const wallets = await db.wallets.filter((w) => w.deletedAt === null && !w.archived).toArray();
  const categories = await db.categories.filter((c) => c.deletedAt === null).toArray();
  const seenRow = await db.meta.get(SEEN_KEY);
  const past = await recentEntries();
  let seen: Seen = Array.isArray(seenRow?.value) ? (seenRow!.value as Seen) : [];
  const horizon = Math.max(0, ...items.map((i) => i.postedAt)) - DEDUPE_MS * 5;
  seen = seen.filter((s) => s.at >= horizon);

  /** Dompet yang namanya memuat `text`, atau sebaliknya ("BANK BRI" -> dompet "BRI"). */
  const named = (text: string) => {
    const s = text.toLowerCase();
    if (!s) return undefined;
    return (
      wallets.find((w) => w.name.toLowerCase().includes(s)) ??
      wallets.find((w) => s.split(/[^a-z0-9]+/).includes(w.name.toLowerCase()))
    );
  };

  for (const item of [...items].sort((a, b) => a.postedAt - b.postedAt)) {
    const parsed = parseNotification(item);
    if (!parsed) {
      result.ignored++;
      continue;
    }
    const wallet = named(parsed.source);
    // Isi saldo antar dompet sendiri = transfer. Bank dan e-wallet sama-sama memberi tahu, jadi
    // kuncinya memakai pasangan dompet agar tercatat sekali.
    const other = parsed.topUp ? named(parsed.counterparty) : undefined;
    const transfer =
      wallet && other && other !== wallet && other.currency === wallet.currency
        ? parsed.kind === 'income'
          ? { from: other.id, to: wallet.id }
          : { from: wallet.id, to: other.id }
        : null;
    const key = transfer
      ? `transfer|${transfer.from}|${transfer.to}|${parsed.amount}`
      : parsed.fingerprint;
    if (seen.some((s) => s.key === key && Math.abs(item.postedAt - s.at) <= DEDUPE_MS)) {
      result.duplicates++;
      continue;
    }
    if (!wallet) {
      if (!result.unmatchedSources.includes(parsed.source))
        result.unmatchedSources.push(parsed.source);
      continue;
    }
    if (transfer) {
      await addTransaction({
        kind: 'transfer',
        amount: parsed.amount,
        walletId: transfer.from,
        toWalletId: transfer.to,
        categoryId: null,
        note: '(otomatis)',
        occurredAt: item.postedAt,
      });
      seen.push({ key, at: item.postedAt });
      result.recorded++;
      continue;
    }
    // Kategori dari pihak lawan memakai riwayat dan kamus kata kunci yang sama dengan catat cepat.
    const guess = parsed.counterparty
      ? parseQuickEntry(`${parsed.counterparty} ${parsed.amount}`, [], categories, undefined, past)
      : null;
    const kindMatches = guess && guess.kind === parsed.kind;
    await addTransaction({
      kind: parsed.kind,
      amount: parsed.amount,
      walletId: wallet.id,
      categoryId: kindMatches ? guess.categoryId : null,
      note: `${parsed.source}${parsed.counterparty ? ': ' + parsed.counterparty : ''} (otomatis)`.slice(
        0,
        500,
      ),
      occurredAt: item.postedAt,
    });
    seen.push({ key, at: item.postedAt });
    result.recorded++;
  }
  await db.meta.put({ key: SEEN_KEY, value: seen });
  return result;
}
