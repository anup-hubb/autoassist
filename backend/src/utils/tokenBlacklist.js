import { createHash } from 'node:crypto';
import pool from '../config/database.js';

const fingerprint = token => createHash('sha256').update(token).digest('hex');

export async function blacklistToken(token, expiry, connection = pool) {
  await connection.query(`INSERT INTO revoked_sessions (fingerprint, expires_at)
    VALUES ($1, to_timestamp($2)) ON CONFLICT DO NOTHING`, [fingerprint(token), expiry]);
}

export function sessionFingerprint(token) {
  return fingerprint(token);
}

export function initializeTokenBlacklistCleanup() {
  const cleanup = () => pool.query('DELETE FROM revoked_sessions WHERE expires_at < NOW()')
    .catch(error => console.error('Session cleanup failed:', error.message));
  const timer = setInterval(cleanup, 24 * 60 * 60 * 1000);
  timer.unref();
}
