import { decodeJwtPayload, pkceChallenge } from './crypto';

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  /** URL publik API (tanpa slash akhir); callback = `${publicApiUrl}/auth/google/callback`. */
  publicApiUrl: string;
}

export const callbackUrl = (cfg: GoogleConfig) => `${cfg.publicApiUrl}/auth/google/callback`;

export async function buildAuthUrl(
  cfg: GoogleConfig,
  p: { state: string; nonce: string; codeVerifier: string },
): Promise<string> {
  const u = new URL(AUTHORIZE_URL);
  u.search = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.clientId,
    redirect_uri: callbackUrl(cfg),
    // Minimal: hanya identitas & email. Tidak meminta profil/kontak.
    scope: 'openid email',
    state: p.state,
    nonce: p.nonce,
    code_challenge: await pkceChallenge(p.codeVerifier),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return u.toString();
}

export interface GoogleIdentity {
  subject: string;
  email: string;
}

export type GoogleFailure =
  | 'exchange_failed'
  | 'no_id_token'
  | 'bad_token'
  | 'bad_issuer'
  | 'bad_audience'
  | 'expired'
  | 'bad_nonce'
  | 'email_unverified';

/**
 * Menukar authorization code dengan id_token lalu memverifikasinya.
 * Tanda tangan tidak diperiksa karena token diterima langsung dari token endpoint Google lewat TLS
 * (OIDC Core §3.1.3.7); klaim iss/aud/exp/nonce/email_verified tetap diperiksa ketat.
 */
export async function exchangeAndVerify(
  cfg: GoogleConfig,
  p: { code: string; codeVerifier: string; nonce: string; nowMs: number },
  fetchImpl: typeof fetch,
): Promise<{ ok: true; identity: GoogleIdentity } | { ok: false; reason: GoogleFailure }> {
  let res: Response;
  try {
    res = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: p.code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: callbackUrl(cfg),
        code_verifier: p.codeVerifier,
      }),
    });
  } catch {
    return { ok: false, reason: 'exchange_failed' };
  }
  if (!res.ok) return { ok: false, reason: 'exchange_failed' };

  const body = (await res.json().catch(() => null)) as { id_token?: unknown } | null;
  if (typeof body?.id_token !== 'string') return { ok: false, reason: 'no_id_token' };

  const c = decodeJwtPayload(body.id_token);
  if (!c) return { ok: false, reason: 'bad_token' };
  if (typeof c.iss !== 'string' || !ISSUERS.has(c.iss)) return { ok: false, reason: 'bad_issuer' };
  if (c.aud !== cfg.clientId) return { ok: false, reason: 'bad_audience' };
  if (typeof c.exp !== 'number' || c.exp * 1000 <= p.nowMs) return { ok: false, reason: 'expired' };
  if (c.nonce !== p.nonce) return { ok: false, reason: 'bad_nonce' };
  if (c.email_verified !== true) return { ok: false, reason: 'email_unverified' };
  if (typeof c.sub !== 'string' || !c.sub || typeof c.email !== 'string' || !c.email) {
    return { ok: false, reason: 'bad_token' };
  }
  return { ok: true, identity: { subject: c.sub, email: c.email.toLowerCase() } };
}
