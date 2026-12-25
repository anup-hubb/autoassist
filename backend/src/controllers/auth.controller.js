import bcrypt from 'bcryptjs';
import { issueSession, clearSession } from '../utils/session.js';
import pool from '../config/database.js';
import { blacklistToken } from '../utils/tokenBlacklist.js';
import { logActivity, LOG_TYPES, getClientIP } from '../utils/activityLog.js';

export const register = async (req, res) => {
  try {
    const { email, password, name, phone, role } = req.body;
    const normalizedEmail = email.toLowerCase();

    // Validation
    if (!email || !password || !name) {
      return res.status(400).json({ error: 'Email, password, and name are required' });
    }

    // Only customers can self-register directly. Mechanics register as pending approval.
    const requestedRole = role === 'mechanic' ? 'mechanic' : 'customer';

    // Check if user exists
    if (Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({ error: 'Password must be at most 72 bytes' });
    }
    const existingUser = await pool.query('SELECT id, role, registration_status FROM users WHERE LOWER(email) = $1', [normalizedEmail]);

    if (existingUser.rows.length > 0) {
      return res.status(400).json({ error: 'User already exists' });
    }

    // Hash password with bcrypt (at least 10 salt rounds)
    const hashedPassword = await bcrypt.hash(password, 12);

    // Mechanics self-register as pending approval; customers are approved immediately.
    const registrationStatus = requestedRole === 'mechanic' ? 'pending' : 'approved';

    const result = await pool.query(
      `INSERT INTO users (email, password, name, role, phone, email_verified, registration_status, created_at)
       VALUES ($1, $2, $3, $4, $5, FALSE, $6, NOW())
       RETURNING id, email, name, role, phone, registration_status, created_at`,
      [normalizedEmail, hashedPassword, name, requestedRole, phone || null, registrationStatus]
    );

    const user = result.rows[0];

    // Mechanics cannot sign in until an admin approves their registration.
    if (requestedRole === 'mechanic') {
      res.status(201).json({
        status: 'success',
        message: 'Mechanic registration submitted. An administrator must approve your account before you can sign in.',
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          phone: user.phone,
          registration_status: user.registration_status
        },
        timestamp: new Date().toISOString()
      });
    } else {
      res.status(201).json({
        status: 'success',
        message: 'User registered successfully',
        ...issueSession(req, res, user),
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          phone: user.phone
        },
        timestamp: new Date().toISOString()
      });
    }

    // Log activity
    await logActivity(LOG_TYPES.USER_REGISTRATION, user.id, { role: requestedRole }, getClientIP(req));
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'User already exists' });
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Get user
    const result = await pool.query(
      `SELECT id, email, password, password_version, name, role, phone, registration_status FROM users
       WHERE LOWER(email) = LOWER($1) AND disabled_at IS NULL ORDER BY (email = $1) DESC, id LIMIT 1`,
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = result.rows[0];

    // Block sign-in for mechanics whose registration has not been approved.
    if (user.role === 'mechanic' && user.registration_status !== 'approved') {
      const message = user.registration_status === 'rejected'
        ? 'This mechanic registration was rejected. Contact the workshop administrator.'
        : 'Your mechanic registration is pending approval. An administrator will activate your account.';
      return res.status(403).json({ error: message });
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password);

    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    res.json({
      message: 'Login successful',
      ...issueSession(req, res, user),
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        phone: user.phone
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
};

export const getProfile = async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, email, name, role, phone, created_at FROM users WHERE id = $1',
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ user: result.rows[0] });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ error: 'Failed to get profile' });
  }
};

export const logout = async (req, res) => {
  try {
    await blacklistToken(req.session.token, req.session.expiry);
    clearSession(req, res);

    res.json({
      status: 'success',
      message: 'Logout successful',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ 
      status: 'error',
      message: 'Logout failed'
    });
  }
};

export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ 
        status: 'error',
        message: 'Current password and new password are required' 
      });
    }

    // Validate new password strength
    if (newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72) {
      return res.status(400).json({ 
        status: 'error',
        message: 'New password must have at least 8 characters and at most 72 bytes'
      });
    }

    // Get user
    const result = await pool.query(
      'SELECT id, password FROM users WHERE id = $1',
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ 
        status: 'error',
        message: 'User not found' 
      });
    }

    const user = result.rows[0];

    // Verify current password
    const isValidPassword = await bcrypt.compare(currentPassword, user.password);
    if (!isValidPassword) {
      return res.status(401).json({ 
        status: 'error',
        message: 'Current password is incorrect' 
      });
    }

    // Hash new password
    const hashedNewPassword = await bcrypt.hash(newPassword, 12);

    // Update password
    const update = await pool.query(
      `UPDATE users SET password = $1, password_version = password_version + 1
       WHERE id = $2 AND password = $3`,
      [hashedNewPassword, req.user.id, user.password]
    );
    if (!update.rowCount) return res.status(409).json({ error: 'The password has already changed. Sign in again.' });
    clearSession(req, res);

    res.json({
      status: 'success',
      message: 'Password changed successfully. Please login again.',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ 
      status: 'error',
      message: 'Failed to change password' 
    });
  }
};
