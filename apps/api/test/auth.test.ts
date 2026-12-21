import { beforeEach, describe, expect, it } from 'vitest';
import { uuidv7 } from '@tl/core';
import { createApp } from '../src/app';
import { base64url, pkceChallenge, randomToken } from '../src/auth/crypto';
import { createSessionAuth, SESSION_TTL_MS } from '../src/auth/session';
import { createTestD1 } from './d1-shim';

const API = 'https://api.test';
const WEB_RETURN = 'https://app.test/auth/callback';
const NATIVE_RETURN = 'id.trilinedlabs.keuangan://auth';
const DAY = 24 * 3600 * 1000;

let db: D1Database;
let clock: number;
let challenge: string;
let claims: Record<string, unknown>;
let tokenEndpointStatus: number;

const jwt = (payload: Record<string, unknown>) =>
  `${base64url(new TextEncoder().encode('{"alg":"RS256"}'))}.${base64url(new TextEncoder().encode(JSON.stringify(payload)))}.sig`;

/** Google palsu: memeriksa client_secret, redirect_uri, dan PKCE seperti yang asli. */
const fakeGoogle = (async (url: string | URL | Request, init?: RequestInit) => {
  expect(String(url)).toBe('https://oauth2.googleapis.com/token');
  const p = new URLSearchParams(String(init?.body));
  if (tokenEndpointStatus !== 200) {
    return new Response('{"error":"invalid_grant"}', { status: tokenEndpointStatus });
  }
  expect(p.get('client_secret')).toBe('secret');
  expect(p.get('client_id')).toBe('cid');
  expect(p.get('redirect_uri')).toBe(`${API}/auth/google/callback`);
  expect(p.get('code')).toBe('google-code');
  expect(await pkceChallenge(p.get('code_verifier') ?? '')).toBe(challenge); // PKCE benar-benar dipakai
  return Response.json({ id_token: jwt(claims) });
}) as typeof fetch;

const baseEnv = () => ({
  DB: db,
  ALLOWED_ORIGINS: 'https://app.test',
  GOOGLE_CLIENT_ID: 'cid',
  GOOGLE_CLIENT_SECRET: 'secret',
  PUBLIC_API_URL: API,
  AUTH_RETURN_ALLOWLIST: `${WEB_RETURN},${NATIVE_RETURN}`,
});
let env = baseEnv();

const makeApp = () =>
  createApp({ auth: createSessionAuth(() => clock), fetchImpl: fakeGoogle, now: () => clock });
let app: ReturnType<typeof makeApp>;

const req = (path: string, init?: RequestInit) => app.request(path, init, env);
const authed = (token: string, init: RequestInit = {}) => ({
  ...init,
  headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${token}` },
});
const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

const goodClaims = (nonce: string, over: Record<string, unknown> = {}) => ({
  iss: 'https://accounts.google.com',
  aud: 'cid',
  exp: Math.floor(clock / 1000) + 3600,
  nonce,
  sub: 'sub-1',
  email: 'budi@example.com',
  email_verified: true,
  ...over,
});

/** Jalankan /auth/google/start dan kembalikan {state, nonce, authUrl}. */
async function start(returnTo = WEB_RETURN, appChallenge?: string) {
  const extra = appChallenge ? `&app_challenge=${appChallenge}` : '';
  const res = await req(`/auth/google/start?return_to=${encodeURIComponent(returnTo)}${extra}`);
  expect(res.status).toBe(302);
  const authUrl = new URL(res.headers.get('location')!);
  challenge = authUrl.searchParams.get('code_challenge')!;
  return {
    authUrl,
    state: authUrl.searchParams.get('state')!,
    nonce: authUrl.searchParams.get('nonce')!,
  };
}

/** Sampai callback: kembalikan kode tukar dari redirect. */
async function reachCode(
  over: Record<string, unknown> = {},
  returnTo = WEB_RETURN,
  appChallenge?: string,
) {
  const { state, nonce } = await start(returnTo, appChallenge);
  claims = goodClaims(nonce, over);
  const cb = await req(`/auth/google/callback?code=google-code&state=${state}`);
  expect(cb.status).toBe(302);
  return { cb, code: new URL(cb.headers.get('location')!).searchParams.get('code')! };
}

/** Login penuh sampai dapat token sesi. */
async function login(opts: { sub?: string; email?: string; returnTo?: string } = {}) {
  const native = opts.returnTo === NATIVE_RETURN;
  const verifier = randomToken();
  const { code } = await reachCode(
    { sub: opts.sub ?? 'sub-1', email: opts.email ?? 'budi@example.com' },
    opts.returnTo,
    native ? await pkceChallenge(verifier) : undefined,
  );
  expect(code).toBeTruthy();
  const tok = await req('/auth/token', json(native ? { code, verifier } : { code }));
  expect(tok.status).toBe(200);
  return (await tok.json()) as {
    token: string;
    expiresAt: number;
    user: { id: string; email: string };
  };
}

const wallet = (id: string) => ({
  id,
  name: 'Tunai',
  kind: 'cash',
  currency: 'IDR',
  openingBalance: 0,
  archived: false,
  sortOrder: 0,
  updatedAt: 1,
  deletedAt: null,
});
const pushWallet = (token: string, id: string) =>
  req(
    '/v1/sync/push',
    authed(token, json({ changes: [{ entity: 'wallet', record: wallet(id) }] })),
  );
const count = async (sql: string, ...p: unknown[]) =>
  (await db
    .prepare(sql)
    .bind(...p)
    .first<{ n: number }>())!.n;

beforeEach(() => {
  db = createTestD1();
  clock = 1_800_000_000_000;
  tokenEndpointStatus = 200;
  claims = {};
  env = baseEnv();
  app = makeApp();
});

describe('alur login Google', () => {
  it('start -> callback -> token -> /v1/me, dengan parameter OAuth yang benar', async () => {
    const { authUrl } = await start();
    expect(authUrl.origin + authUrl.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    const q = authUrl.searchParams;
    expect(q.get('response_type')).toBe('code');
    expect(q.get('client_id')).toBe('cid');
    expect(q.get('redirect_uri')).toBe(`${API}/auth/google/callback`);
    expect(q.get('scope')).toBe('openid email'); // data minimal
    expect(q.get('code_challenge_method')).toBe('S256');
    expect(authUrl.toString()).not.toContain('secret'); // client_secret tidak pernah ke browser

    const session = await login();
    expect(session.user.email).toBe('budi@example.com');
    expect(session.expiresAt).toBe(clock + SESSION_TTL_MS);
    const me = await req('/v1/me', authed(session.token));
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual(session.user);
  });

  it('return_to skema kustom (aplikasi Android) didukung', async () => {
    const { cb } = await reachCode({}, NATIVE_RETURN, await pkceChallenge(randomToken()));
    expect(cb.headers.get('location')).toMatch(/^id\.trilinedlabs\.keuangan:\/\/auth\?code=/);
  });

  describe('PKCE tahap tukar-kode (anti pembajakan skema kustom)', () => {
    const startNative = (q = '') =>
      req(`/auth/google/start?return_to=${encodeURIComponent(NATIVE_RETURN)}${q}`);

    it('return_to native tanpa app_challenge ditolak; challenge cacat ditolak', async () => {
      expect((await startNative()).status).toBe(400);
      expect((await startNative('&app_challenge=pendek')).status).toBe(400);
      expect((await startNative(`&app_challenge=${'a'.repeat(44)}`)).status).toBe(400);
    });

    it('login native berhasil dengan verifier yang benar', async () => {
      const s = await login({ returnTo: NATIVE_RETURN });
      expect(s.user.email).toBe('budi@example.com');
    });

    it('kode yang dicegat tidak berguna tanpa verifier, atau dengan verifier salah', async () => {
      const verifier = randomToken();
      const { code } = await reachCode({}, NATIVE_RETURN, await pkceChallenge(verifier));
      expect((await req('/auth/token', json({ code }))).status).toBe(400);
      // Kode sudah hangus pada percobaan gagal: verifier benar pun tidak lagi bisa memakainya.
      expect((await req('/auth/token', json({ code, verifier }))).status).toBe(400);

      const second = await reachCode({}, NATIVE_RETURN, await pkceChallenge(verifier));
      const wrong = await req('/auth/token', json({ code: second.code, verifier: randomToken() }));
      expect(wrong.status).toBe(400);
      expect(await count('SELECT COUNT(*) AS n FROM sessions')).toBe(0);
    });

    it('web (https) tetap tanpa verifier; verifier ekstra diabaikan', async () => {
      const { code } = await reachCode();
      expect((await req('/auth/token', json({ code, verifier: 'x'.repeat(50) }))).status).toBe(200);
    });
  });

  it('sesi bisa dipakai untuk sync, dan data terikat ke pengguna login', async () => {
    const a = await login({ sub: 'a', email: 'a@x.id' });
    const b = await login({ sub: 'b', email: 'b@x.id' });
    expect((await pushWallet(a.token, uuidv7())).status).toBe(200);
    const pull = async (t: string) =>
      (await (await req('/v1/sync/pull', authed(t))).json()) as { changes: unknown[] };
    expect((await pull(a.token)).changes).toHaveLength(1);
    expect((await pull(b.token)).changes).toHaveLength(0);
  });

  it('akun yang sama login dua kali = satu pengguna; sub berbeda = pengguna berbeda', async () => {
    const first = await login({ sub: 'g-1', email: 'budi@example.com' });
    const again = await login({ sub: 'g-1', email: 'budi@example.com' });
    const other = await login({ sub: 'g-2', email: 'siti@example.com' });
    expect(again.user.id).toBe(first.user.id);
    expect(other.user.id).not.toBe(first.user.id);
    expect(again.token).not.toBe(first.token);
  });

  it('email berubah di Google untuk sub yang sama: email ikut diperbarui', async () => {
    const first = await login({ sub: 'g-1', email: 'lama@example.com' });
    const later = await login({ sub: 'g-1', email: 'baru@example.com' });
    expect(later.user.id).toBe(first.user.id);
    expect(later.user.email).toBe('baru@example.com');
  });

  it('sub baru dengan email terverifikasi yang sama ditautkan ke akun yang ada', async () => {
    const first = await login({ sub: 'g-1', email: 'budi@example.com' });
    const linked = await login({ sub: 'g-OTHER', email: 'budi@example.com' });
    expect(linked.user.id).toBe(first.user.id);
  });
});

describe('return_to (anti open-redirect)', () => {
  it.each([
    ['domain lain', 'https://evil.test/auth/callback'],
    ['subdomain mirip', 'https://app.test.evil.test/auth/callback'],
    ['path lain', 'https://app.test/other'],
    ['skema lain', 'http://app.test/auth/callback'],
    ['kredensial di URL', 'https://user:pw@app.test/auth/callback'],
    ['bukan URL', 'bukan-url'],
    ['javascript:', 'javascript:alert(1)'],
  ])('menolak %s', async (_n, bad) => {
    const res = await req(`/auth/google/start?return_to=${encodeURIComponent(bad)}`);
    expect(res.status).toBe(400);
    expect(res.headers.get('location')).toBeNull();
  });

  it('menolak bila return_to tidak dikirim', async () => {
    expect((await req('/auth/google/start')).status).toBe(400);
  });

  it('query tambahan pada return_to yang valid diizinkan (hanya host+path yang dibandingkan)', async () => {
    const res = await req(
      `/auth/google/start?return_to=${encodeURIComponent(`${WEB_RETURN}?x=1`)}`,
    );
    expect(res.status).toBe(302);
  });
});

describe('state, nonce, dan kode sekali pakai', () => {
  it('state tidak dikenal -> 400 tanpa redirect', async () => {
    const res = await req('/auth/google/callback?code=google-code&state=ngawur');
    expect(res.status).toBe(400);
    expect(res.headers.get('location')).toBeNull();
    expect((await req('/auth/google/callback?code=x')).status).toBe(400);
  });

  it('state tidak bisa dipakai dua kali (anti replay)', async () => {
    const { state, nonce } = await start();
    claims = goodClaims(nonce);
    expect((await req(`/auth/google/callback?code=google-code&state=${state}`)).status).toBe(302);
    expect((await req(`/auth/google/callback?code=google-code&state=${state}`)).status).toBe(400);
  });

  it('state kedaluwarsa (>10 menit) ditolak', async () => {
    const { state } = await start();
    clock += 11 * 60 * 1000;
    expect((await req(`/auth/google/callback?code=google-code&state=${state}`)).status).toBe(400);
  });

  it('kode tukar hanya berlaku sekali', async () => {
    const { code } = await reachCode();
    expect((await req('/auth/token', json({ code }))).status).toBe(200);
    expect((await req('/auth/token', json({ code }))).status).toBe(400);
  });

  it('kode tukar kedaluwarsa setelah 60 detik', async () => {
    const { code } = await reachCode();
    clock += 61 * 1000;
    expect((await req('/auth/token', json({ code }))).status).toBe(400);
  });

  it.each([[{}], [{ code: 123 }], [{ code: 'pendek' }], [{ code: 'x'.repeat(200) }]])(
    '/auth/token menolak input buruk %j',
    async (body) => {
      expect((await req('/auth/token', json(body))).status).toBe(400);
    },
  );
});

describe('id_token Google tidak valid -> tidak ada sesi', () => {
  const attempt = async (over: Record<string, unknown>, drop?: string) => {
    const { state, nonce } = await start();
    claims = goodClaims(nonce, over);
    if (drop) delete claims[drop];
    const cb = await req(`/auth/google/callback?code=google-code&state=${state}`);
    expect(cb.status).toBe(302);
    const loc = new URL(cb.headers.get('location')!);
    expect(loc.searchParams.get('code')).toBeNull();
    return loc.searchParams.get('error');
  };

  it('nonce salah', async () => expect(await attempt({ nonce: 'lain' })).toBe('login_failed'));
  it('audience salah', async () =>
    expect(await attempt({ aud: 'client-lain' })).toBe('login_failed'));
  it('issuer salah', async () =>
    expect(await attempt({ iss: 'https://evil.test' })).toBe('login_failed'));
  it('kedaluwarsa', async () =>
    expect(await attempt({ exp: clock / 1000 - 1 })).toBe('login_failed'));
  it('email belum terverifikasi', async () =>
    expect(await attempt({ email_verified: false })).toBe('login_failed'));
  it('tanpa sub', async () => expect(await attempt({}, 'sub')).toBe('login_failed'));

  it('token endpoint Google menolak kode', async () => {
    const { state } = await start();
    tokenEndpointStatus = 400;
    const cb = await req(`/auth/google/callback?code=google-code&state=${state}`);
    expect(new URL(cb.headers.get('location')!).searchParams.get('error')).toBe('login_failed');
  });

  it('pengguna menekan Batal di Google', async () => {
    const { state } = await start();
    const cb = await req(`/auth/google/callback?error=access_denied&state=${state}`);
    expect(new URL(cb.headers.get('location')!).searchParams.get('error')).toBe('access_denied');
  });

  it('tidak ada pengguna/sesi terbentuk dari percobaan gagal', async () => {
    await attempt({ nonce: 'lain' });
    expect(await count('SELECT COUNT(*) AS n FROM users')).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM sessions')).toBe(0);
  });
});

describe('sesi', () => {
  it.each([
    ['tanpa header', undefined],
    ['bukan Bearer', 'Basic abc'],
    ['token ngawur', 'Bearer ' + 'a'.repeat(43)],
    ['token terlalu pendek', 'Bearer abc'],
  ])('401: %s', async (_n, header) => {
    const res = await req('/v1/me', { headers: header ? { authorization: header } : {} });
    expect(res.status).toBe(401);
  });

  it('hanya hash token yang tersimpan di database', async () => {
    const s = await login();
    const rows = (await db.prepare('SELECT token_hash FROM sessions').all<{ token_hash: string }>())
      .results;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash).not.toBe(s.token);
    expect(rows[0]!.token_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('kedaluwarsa setelah 60 hari tanpa dipakai', async () => {
    const s = await login();
    clock += 61 * DAY;
    expect((await req('/v1/me', authed(s.token))).status).toBe(401);
  });

  it('diperpanjang saat dipakai (sliding) bila sisa < separuh TTL', async () => {
    const s = await login();
    clock += 40 * DAY; // sisa 20 hari -> diperpanjang
    expect((await req('/v1/me', authed(s.token))).status).toBe(200);
    clock += 40 * DAY; // 80 hari sejak login: tanpa perpanjangan sudah mati
    expect((await req('/v1/me', authed(s.token))).status).toBe(200);
  });

  it('logout mencabut sesi itu saja', async () => {
    const s1 = await login();
    const s2 = await login();
    expect((await req('/v1/auth/logout', authed(s1.token, { method: 'POST' }))).status).toBe(200);
    expect((await req('/v1/me', authed(s1.token))).status).toBe(401);
    expect((await req('/v1/me', authed(s2.token))).status).toBe(200);
  });
});

describe('hapus akun', () => {
  it('menghapus akun, sesi, identitas, dan semua data server; data pengguna lain utuh', async () => {
    const me = await login({ sub: 'me', email: 'me@x.id' });
    const other = await login({ sub: 'other', email: 'other@x.id' });
    await pushWallet(me.token, uuidv7());
    await pushWallet(other.token, uuidv7());

    expect((await req('/v1/me', authed(me.token, { method: 'DELETE' }))).status).toBe(200);

    expect((await req('/v1/me', authed(me.token))).status).toBe(401); // sesi ikut hilang
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE id = ?', me.user.id)).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM identities WHERE user_id = ?', me.user.id)).toBe(
      0,
    );
    expect(await count('SELECT COUNT(*) AS n FROM records WHERE user_id = ?', me.user.id)).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM user_seq WHERE user_id = ?', me.user.id)).toBe(0);
    // pengguna lain tidak tersentuh
    expect(await count('SELECT COUNT(*) AS n FROM records WHERE user_id = ?', other.user.id)).toBe(
      1,
    );
    expect((await req('/v1/me', authed(other.token))).status).toBe(200);
  });

  it('login ulang setelah hapus akun membuat akun baru yang kosong', async () => {
    const first = await login({ sub: 'me', email: 'me@x.id' });
    await req('/v1/me', authed(first.token, { method: 'DELETE' }));
    const again = await login({ sub: 'me', email: 'me@x.id' });
    expect(again.user.id).not.toBe(first.user.id);
  });
});

describe('konfigurasi', () => {
  it('tanpa konfigurasi Google, /auth menjawab 503 (fail-closed)', async () => {
    env = { ...baseEnv(), GOOGLE_CLIENT_ID: undefined } as unknown as typeof env;
    expect(
      (await req(`/auth/google/start?return_to=${encodeURIComponent(WEB_RETURN)}`)).status,
    ).toBe(503);
    expect((await req('/auth/google/callback?state=x')).status).toBe(503);
  });

  it('allowlist kosong -> 503', async () => {
    env = { ...baseEnv(), AUTH_RETURN_ALLOWLIST: '' } as unknown as typeof env;
    expect(
      (await req(`/auth/google/start?return_to=${encodeURIComponent(WEB_RETURN)}`)).status,
    ).toBe(503);
  });
});
