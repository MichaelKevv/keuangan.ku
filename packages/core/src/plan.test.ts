import { describe, expect, it } from 'vitest';
import { FREE_LIMITS, limitMessage, remaining, withinLimit } from './plan';

describe('batas paket gratis', () => {
  it('angka sesuai keputusan pemilik', () => {
    expect(FREE_LIMITS).toMatchObject({ wallets: 3, budgets: 3, bills: 3, goals: 2 });
  });
  it('withinLimit: gratis berhenti di batas, premium tanpa batas', () => {
    expect(withinLimit('wallets', 2, false)).toBe(true);
    expect(withinLimit('wallets', 3, false)).toBe(false);
    expect(withinLimit('wallets', 99, true)).toBe(true);
    expect(withinLimit('goals', 1, false)).toBe(true);
    expect(withinLimit('goals', 2, false)).toBe(false);
  });
  it('remaining tidak negatif; premium = null', () => {
    expect(remaining('quickText', 0, false)).toBe(FREE_LIMITS.quickText);
    expect(remaining('quickText', 999, false)).toBe(0);
    expect(remaining('quickText', 5, true)).toBeNull();
  });
  it('pesan menyebut batas dan jalan keluarnya', () => {
    expect(limitMessage('wallets')).toMatch(/maksimal 3 dompet/);
    expect(limitMessage('goals')).toMatch(/Premium/);
  });
});
