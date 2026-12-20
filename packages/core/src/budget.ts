import { daysLeftInMonth } from './time';

export interface SafeToSpend {
  /** Batas belanja aman per hari untuk sisa bulan (termasuk hari ini). 0 bila anggaran habis. */
  perDay: number;
  remaining: number;
  daysLeft: number;
  over: boolean;
}

/** "Aman dibelanjakan hari ini" = sisa anggaran ÷ sisa hari (dibulatkan ke bawah). */
export function safeToSpend(limit: number, spent: number, nowMs: number): SafeToSpend {
  const daysLeft = daysLeftInMonth(nowMs);
  const remaining = limit - spent;
  const over = remaining < 0;
  return { perDay: over ? 0 : Math.floor(remaining / daysLeft), remaining, daysLeft, over };
}
