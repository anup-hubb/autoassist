import pool from '../config/database.js';

export const LOG_TYPES = { USER_REGISTRATION: 'USER_REGISTRATION' };
export const getClientIP = req => req.ip;

export async function logActivity(type, userId, details, address) {
  try {
    await pool.query(`INSERT INTO activity_logs (log_type, user_id, details, ip_address)
      VALUES ($1, $2, $3, $4)`, [type, userId, details, address]);
  } catch (error) {
    console.error('Could not log activity:', error.code);
  }
}
