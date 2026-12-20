import { createApp } from './app';
import { notConfiguredAuth } from './auth';

/**
 * Entry Worker. Auth belum dipasang => semua /v1 menjawab 401 (fail-closed) sampai provider
 * sungguhan diimplementasikan di auth.ts dan diteruskan di sini.
 */
export default createApp({ auth: notConfiguredAuth });
