import { createApp } from './app';
import { createSessionAuth } from './auth/session';

/**
 * Entry Worker. Sesi diverifikasi dari tabel `sessions` (token Bearer). Login Google aktif hanya
 * bila GOOGLE_CLIENT_ID/SECRET, PUBLIC_API_URL, dan AUTH_RETURN_ALLOWLIST diisi; bila tidak,
 * /auth/* menjawab 503 dan tidak ada yang bisa login (fail-closed).
 */
export default createApp({ auth: createSessionAuth() });
