/**
 * Activity logging utilities
 * Tracks important actions for audit trail and monitoring
 */

import pool from '../config/database.js';

/**
 * Log types for different activities
 */
export const LOG_TYPES = {
  // Authentication
  USER_REGISTRATION: 'USER_REGISTRATION',
  USER_LOGIN: 'USER_LOGIN',
  USER_LOGOUT: 'USER_LOGOUT',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  
  // User Management
  USER_CREATED: 'USER_CREATED',
  USER_UPDATED: 'USER_UPDATED',
  USER_DELETED: 'USER_DELETED',
  ROLE_ASSIGNED: 'ROLE_ASSIGNED',
  USER_SUSPENDED: 'USER_SUSPENDED',
  
  // Appointments
  APPOINTMENT_CREATED: 'APPOINTMENT_CREATED',
  APPOINTMENT_UPDATED: 'APPOINTMENT_UPDATED',
  APPOINTMENT_DELETED: 'APPOINTMENT_DELETED',
  APPOINTMENT_CANCELLED: 'APPOINTMENT_CANCELLED',
  APPOINTMENT_STATUS_CHANGED: 'APPOINTMENT_STATUS_CHANGED',
  
  // Inventory
  INVENTORY_ADDED: 'INVENTORY_ADDED',
  INVENTORY_UPDATED: 'INVENTORY_UPDATED',
  INVENTORY_DELETED: 'INVENTORY_DELETED',
  
  // Mechanics
  MECHANIC_ASSIGNED: 'MECHANIC_ASSIGNED',
  MECHANIC_UNASSIGNED: 'MECHANIC_UNASSIGNED',
  
  // System
  SYSTEM_ERROR: 'SYSTEM_ERROR',
  UNAUTHORIZED_ACCESS_ATTEMPT: 'UNAUTHORIZED_ACCESS_ATTEMPT'
};

/**
 * Log an activity
 * @param {string} logType - Type of activity (from LOG_TYPES)
 * @param {number} userId - ID of user performing action
 * @param {object} details - Additional details about the action
 * @param {string} ipAddress - IP address of the request
 */
export const logActivity = async (logType, userId, details = {}, ipAddress = null) => {
  try {
    // Ensure activity_logs table exists
    await ensureActivityLogsTable();

    await pool.query(
      `INSERT INTO activity_logs 
       (log_type, user_id, details, ip_address, created_at)
       VALUES ($1, $2, $3, $4, NOW())`,
      [logType, userId || null, JSON.stringify(details), ipAddress]
    );

    console.log(`[ActivityLog] ${logType} - User: ${userId}, Details:`, details);
  } catch (error) {
    console.error('[ActivityLog] Failed to log activity:', error.message);
    // Don't throw - logging failures shouldn't break the app
  }
};

/**
 * Ensure activity_logs table exists
 */
export const ensureActivityLogsTable = async () => {
  try {
    // Check if table exists
    const result = await pool.query(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_name = 'activity_logs'
      )`
    );

    if (!result.rows[0].exists) {
      await pool.query(`
        CREATE TABLE activity_logs (
          id SERIAL PRIMARY KEY,
          log_type VARCHAR(50) NOT NULL,
          user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          details JSONB,
          ip_address VARCHAR(45),
          created_at TIMESTAMP DEFAULT NOW()
        );

        CREATE INDEX idx_activity_logs_user_id ON activity_logs(user_id);
        CREATE INDEX idx_activity_logs_log_type ON activity_logs(log_type);
        CREATE INDEX idx_activity_logs_created_at ON activity_logs(created_at DESC);
      `);
      console.log('[ActivityLog] ✅ Created activity_logs table');
    }
  } catch (error) {
    console.error('[ActivityLog] Failed to ensure table exists:', error.message);
  }
};

/**
 * Get activity logs for admin
 */
export const getActivityLogs = async (filters = {}) => {
  try {
    let query = 'SELECT * FROM activity_logs WHERE 1=1';
    const params = [];
    let paramCount = 1;

    if (filters.userId) {
      query += ` AND user_id = $${paramCount}`;
      params.push(filters.userId);
      paramCount++;
    }

    if (filters.logType) {
      query += ` AND log_type = $${paramCount}`;
      params.push(filters.logType);
      paramCount++;
    }

    if (filters.startDate) {
      query += ` AND created_at >= $${paramCount}`;
      params.push(filters.startDate);
      paramCount++;
    }

    if (filters.endDate) {
      query += ` AND created_at <= $${paramCount}`;
      params.push(filters.endDate);
      paramCount++;
    }

    query += ' ORDER BY created_at DESC LIMIT 1000';

    const result = await pool.query(query, params);
    return result.rows;
  } catch (error) {
    console.error('[ActivityLog] Failed to fetch logs:', error.message);
    return [];
  }
};

/**
 * Middleware to extract IP address from request
 */
export const getClientIP = (req) => {
  return req.headers['x-forwarded-for']?.split(',')[0].trim() || 
         req.connection.remoteAddress || 
         req.socket.remoteAddress ||
         req.ip ||
         'unknown';
};
