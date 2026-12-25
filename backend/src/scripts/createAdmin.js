import bcrypt from 'bcryptjs';
import pool from '../config/database.js';

try {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME?.trim() || 'Workshop Administrator';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255 ||
      !password || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 12 characters, at most 72 bytes).');
  }
  const hash = await bcrypt.hash(password, 12);
  const result = await pool.query(`
    INSERT INTO users (name, email, password, role)
    SELECT $1, $2::varchar, $3, 'admin' WHERE NOT EXISTS (SELECT 1 FROM users WHERE LOWER(email) = $2::varchar)
    ON CONFLICT (email) DO NOTHING`, [name, email, hash]);
  if (!result.rowCount) throw new Error('This email already exists; no account was changed.');
  console.log('Administrator created.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
