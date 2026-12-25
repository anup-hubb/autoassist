import pool from '../config/database.js';
import bcrypt from 'bcryptjs';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const getAllUsers = async (req, res) => {
  try {
    // Only admin can see all users
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }

    const { role } = req.query;
    let query = 'SELECT id, email, name, role, phone, created_at FROM users WHERE 1=1';
    const params = [];
    let paramCount = 1;

    if (role) {
      query += ` AND role = $${paramCount++}`;
      params.push(role);
    }

    query += ' ORDER BY created_at DESC';

    const result = await pool.query(query, params);
    res.json({ users: result.rows });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
};

export const getUserById = async (req, res) => {
  try {
    const { id } = req.params;

    // Users can only see their own profile unless admin
    if (req.user.role !== 'admin' && req.user.id !== parseInt(id)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const result = await pool.query(
      'SELECT id, email, name, role, phone, created_at FROM users WHERE id = $1',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ user: result.rows[0] });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
};

export const updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, phone, email } = req.body;

    // Users can only update their own profile unless admin
    if (req.user.role !== 'admin' && req.user.id !== parseInt(id)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const updates = [];
    const values = [];
    let paramCount = 1;

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
        return res.status(400).json({ error: 'Name must have 2–100 characters' });
      }
      updates.push(`name = $${paramCount++}`);
      values.push(name.trim());
    }
    if (phone !== undefined) {
      if (typeof phone !== 'string' || phone.length > 20) return res.status(400).json({ error: 'Enter a valid phone number' });
      updates.push(`phone = $${paramCount++}`);
      values.push(phone);
    }
    if (email !== undefined && req.user.role === 'admin') {
      if (typeof email !== 'string' || email.length > 255 || !emailPattern.test(email.trim())) {
        return res.status(400).json({ error: 'Enter a valid email address' });
      }
      const normalized = email.trim().toLowerCase();
      const duplicate = await pool.query('SELECT 1 FROM users WHERE LOWER(email) = $1 AND id <> $2', [normalized, id]);
      if (duplicate.rowCount) return res.status(409).json({ error: 'Email is already in use' });
      updates.push(`email = $${paramCount++}`);
      values.push(normalized);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    values.push(id);
    const query = `UPDATE users SET ${updates.join(', ')}, updated_at = NOW() WHERE id = $${paramCount} RETURNING id, email, name, role, phone, created_at`;

    const result = await pool.query(query, values);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({
      message: 'User updated successfully',
      user: result.rows[0]
    });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Email is already in use' });
    console.error('Update user error:', error);
    res.status(500).json({ error: 'Failed to update user' });
  }
};

export const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;

    // Only admin can delete users
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (req.user.id === parseInt(id)) {
      return res.status(400).json({ error: 'Cannot delete your own account' });
    }

    const result = await pool.query(`DELETE FROM users u WHERE id = $1 AND role = 'mechanic'
      AND NOT EXISTS (SELECT 1 FROM vehicles WHERE owner_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM appointments WHERE customer_id = u.id)
      RETURNING id`, [id]);

    if (result.rows.length === 0) {
      return res.status(409).json({ error: 'Mechanic not found or this account has customer vehicles or service history' });
    }

    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({ error: 'Failed to delete user' });
  }
};

export const promoteToMechanic = async (req, res) => {
  try {
    const { email, name, phone, password } = req.body ?? {};

    // Only admin can promote users
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (typeof email !== 'string' || email.length > 255 || !emailPattern.test(email.trim()) ||
        typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100 ||
        (phone != null && (typeof phone !== 'string' || phone.length > 20))) {
      return res.status(400).json({ error: 'Enter a valid email, name and optional phone number' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await pool.query('SELECT id, role FROM users WHERE LOWER(email) = $1 LIMIT 2', [normalizedEmail]);

    let user;
    if (existing.rows.length > 0) {
      if (existing.rows.length !== 1 || existing.rows[0].role !== 'customer') {
        return res.status(409).json({ error: 'This email does not identify a single customer account' });
      }
      const result = await pool.query(
        `UPDATE users SET role = 'mechanic', name = $1, phone = $2, updated_at = NOW() 
         WHERE id = $3 AND role = 'customer'
         RETURNING id, email, name, role, phone, created_at`,
        [name.trim(), phone || null, existing.rows[0].id]
      );
      if (!result.rowCount) return res.status(409).json({ error: 'Customer account changed. Refresh and try again.' });
      user = result.rows[0];
    } else {
      if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
        return res.status(400).json({ error: 'New mechanics need an initial password of at least 8 characters and at most 72 bytes' });
      }
      const passwordHash = await bcrypt.hash(password, 12);
      const result = await pool.query(
        `INSERT INTO users (email, password, name, role, phone, email_verified, created_at)
         VALUES ($1, $2, $3, $4, $5, FALSE, NOW())
         RETURNING id, email, name, role, phone, created_at`,
        [normalizedEmail, passwordHash, name.trim(), 'mechanic', phone || null]
      );
      user = result.rows[0];
    }

    res.status(201).json({
      status: 'success',
      message: 'Mechanic created/updated successfully',
      user,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Email is already in use' });
    console.error('Promote to mechanic error:', error);
    res.status(500).json({ error: 'Failed to promote user to mechanic' });
  }
};

