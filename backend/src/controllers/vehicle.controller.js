import pool from '../config/database.js';

const validText = (value, max) => typeof value === 'string' && Boolean(value.trim()) && value.length <= max;
const validYear = year => /^\d{4}$/.test(String(year)) && Number(year) >= 1886 && Number(year) <= new Date().getFullYear() + 1;

export const getAllVehicles = async (req, res) => {
  try {
    // Customers can only see their own vehicles, admin can see all
    let query = 'SELECT * FROM vehicles WHERE 1=1';
    const params = [];
    let paramCount = 1;

    if (req.user.role === 'customer') {
      query += ` AND owner_id = $${paramCount++}`;
      params.push(req.user.id);
    }

    query += ' ORDER BY created_at DESC';

    const result = await pool.query(query, params);
    res.json({ vehicles: result.rows });
  } catch (error) {
    console.error('Get vehicles error:', error);
    res.status(500).json({ error: 'Failed to fetch vehicles' });
  }
};

export const getVehicleById = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('SELECT * FROM vehicles WHERE id = $1', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }

    const vehicle = result.rows[0];

    // Customers can only see their own vehicles
    if (req.user.role === 'customer' && vehicle.owner_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    res.json({ vehicle });
  } catch (error) {
    console.error('Get vehicle error:', error);
    res.status(500).json({ error: 'Failed to fetch vehicle' });
  }
};

export const createVehicle = async (req, res) => {
  try {
    const { make, model, year, license_plate, vin, color } = req.body;

    if (!validText(make, 100) || !validText(model, 100) || !validYear(year) || !validText(license_plate, 50)) {
      return res.status(400).json({ error: 'Enter a make, model, valid year and license plate' });
    }

    const result = await pool.query(
      `INSERT INTO vehicles (owner_id, make, model, year, license_plate, vin, color, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       RETURNING *`,
      [
        req.user.id,
        make,
        model,
        year,
        license_plate.trim().toUpperCase(),
        vin || null,
        color || null
      ]
    );

    res.status(201).json({
      message: 'Vehicle registered successfully',
      vehicle: result.rows[0]
    });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'This license plate is already registered' });
    console.error('Create vehicle error:', error);
    res.status(500).json({ error: 'Failed to register vehicle' });
  }
};

export const updateVehicle = async (req, res) => {
  try {
    const { id } = req.params;
    const { make, model, year, license_plate, vin, color } = req.body;
    if ((make !== undefined && !validText(make, 100)) || (model !== undefined && !validText(model, 100)) ||
        (year !== undefined && !validYear(year)) || (license_plate !== undefined && !validText(license_plate, 50))) {
      return res.status(400).json({ error: 'Enter a make, model, valid year and license plate' });
    }

    // Check if vehicle exists and user has permission
    const existing = await pool.query('SELECT * FROM vehicles WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }

    const vehicle = existing.rows[0];
    if (req.user.role === 'customer' && vehicle.owner_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const updates = [];
    const values = [];
    let paramCount = 1;

    if (make !== undefined) {
      updates.push(`make = $${paramCount++}`);
      values.push(make);
    }
    if (model !== undefined) {
      updates.push(`model = $${paramCount++}`);
      values.push(model);
    }
    if (year !== undefined) {
      updates.push(`year = $${paramCount++}`);
      values.push(year);
    }
    if (license_plate !== undefined) {
      updates.push(`license_plate = $${paramCount++}`);
      values.push(license_plate.trim().toUpperCase());
    }
    if (vin !== undefined) {
      updates.push(`vin = $${paramCount++}`);
      values.push(vin);
    }
    if (color !== undefined) {
      updates.push(`color = $${paramCount++}`);
      values.push(color);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    values.push(id);
    const query = `UPDATE vehicles SET ${updates.join(', ')}, updated_at = NOW() WHERE id = $${paramCount} RETURNING *`;

    const result = await pool.query(query, values);
    res.json({
      message: 'Vehicle updated successfully',
      vehicle: result.rows[0]
    });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'This license plate is already registered' });
    console.error('Update vehicle error:', error);
    res.status(500).json({ error: 'Failed to update vehicle' });
  }
};

export const deleteVehicle = async (req, res) => {
  try {
    const { id } = req.params;

    const existing = await pool.query('SELECT * FROM vehicles WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }

    const vehicle = existing.rows[0];
    if (req.user.role === 'customer' && vehicle.owner_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const removed = await pool.query(`DELETE FROM vehicles v WHERE id = $1
      AND NOT EXISTS (SELECT 1 FROM appointments WHERE vehicle_id = v.id) RETURNING id`, [id]);
    if (!removed.rowCount) return res.status(409).json({ error: 'Vehicles with service history cannot be deleted' });
    res.json({ message: 'Vehicle deleted successfully' });
  } catch (error) {
    console.error('Delete vehicle error:', error);
    res.status(500).json({ error: 'Failed to delete vehicle' });
  }
};

