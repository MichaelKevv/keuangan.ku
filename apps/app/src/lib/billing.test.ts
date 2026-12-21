import { describe, expect, it } from 'vitest';
import { billingLabel, fetchBilling, startCheckout, type BillingStatus } from './billing';

const base: BillingStatus = {
  premium: true,
  reason: 'none',
  until: null,
  plan: null,
  plans: [],
  checkoutAvailable: true,
};
const resp = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('billing klien', () => {
  it('label: uji coba, langganan, seumur hidup, habis', () => {
    const now = 1_000_000;
    expect(billingLabel({ ...base, reason: 'trial', until: now + 3 * 86_400_000 - 5 }, now)).toBe(
      'Uji coba premium, sisa 3 hari',
    );
    expect(billingLabel({ ...base, reason: 'subscription', until: null })).toBe(
      'Premium seumur hidup',
    );
    expect(billingLabel({ ...base, reason: 'subscription', until: now + 1e9 }, now)).toMatch(
      /^Premium sampai /,
    );
    expect(billingLabel({ ...base, premium: false, reason: 'none' })).toBe(
      'Sinkronisasi butuh Premium',
    );
  });

  it('fetchBilling: null bila gagal/offline, tidak melempar', async () => {
    expect(await fetchBilling('t', { apiUrl: 'x', fetchImpl: resp({}, 500) })).toBeNull();
    const boom = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await fetchBilling('t', { apiUrl: 'x', fetchImpl: boom })).toBeNull();
    expect(await fetchBilling('t', { apiUrl: 'x', fetchImpl: resp(base) })).toEqual(base);
  });

  it('startCheckout hanya menerima URL https', async () => {
    const ok = await startCheckout('t', 'monthly', {
      apiUrl: 'x',
      fetchImpl: resp({ redirectUrl: 'https://pay.example/a' }),
    });
    expect(ok).toBe('https://pay.example/a');
    await expect(
      startCheckout('t', 'monthly', {
        apiUrl: 'x',
        fetchImpl: resp({ redirectUrl: 'javascript:alert(1)' }),
      }),
    ).rejects.toThrow();
    await expect(
      startCheckout('t', 'monthly', { apiUrl: 'x', fetchImpl: resp({}, 503) }),
    ).rejects.toThrow();
  });
});
