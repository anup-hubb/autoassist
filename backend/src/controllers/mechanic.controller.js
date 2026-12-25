import pool from '../config/database.js';

export const getAllMechanics = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT 
        u.id, u.name, u.email, u.phone, u.created_at,
        COUNT(DISTINCT a.id) as total_appointments,
        COUNT(DISTINCT CASE WHEN a.status = 'completed' THEN a.id END) as completed_appointments
      FROM users u
      LEFT JOIN appointments a ON u.id = a.mechanic_id
      WHERE u.role = 'mechanic'
      GROUP BY u.id, u.name, u.email, u.phone, u.created_at
      ORDER BY u.name ASC`
    );

    res.json({ mechanics: result.rows });
  } catch (error) {
    console.error('Get mechanics error:', error);
    res.status(500).json({ error: 'Failed to fetch mechanics' });
  }
};

export const getMechanicById = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `SELECT 
        u.id, u.name, u.email, u.phone, u.created_at,
        COUNT(DISTINCT a.id) as total_appointments,
        COUNT(DISTINCT CASE WHEN a.status = 'completed' THEN a.id END) as completed_appointments,
        COUNT(DISTINCT CASE WHEN a.status = 'in_progress' THEN a.id END) as active_appointments
      FROM users u
      LEFT JOIN appointments a ON u.id = a.mechanic_id
      WHERE u.id = $1 AND u.role = 'mechanic'
      GROUP BY u.id, u.name, u.email, u.phone, u.created_at`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Mechanic not found' });
    }

    res.json({ mechanic: result.rows[0] });
  } catch (error) {
    console.error('Get mechanic error:', error);
    res.status(500).json({ error: 'Failed to fetch mechanic' });
  }
};

export const getMechanicAppointments = async (req, res) => {
  try {
    const { id } = req.params;
    if (req.user.role !== 'admin' && (req.user.role !== 'mechanic' || req.user.id !== Number(id))) {
      return res.status(403).json({ error: 'You cannot view another mechanic’s appointments' });
    }
    const { status } = req.query;

    let query = `
      SELECT 
        a.*,
        u.name as customer_name,
        u.email as customer_email,
        u.phone as customer_phone,
        v.make, v.model, v.year, v.license_plate
      FROM appointments a
      LEFT JOIN users u ON a.customer_id = u.id
      LEFT JOIN vehicles v ON a.vehicle_id = v.id
      WHERE a.mechanic_id = $1
    `;
    const params = [id];

    if (status) {
      query += ' AND a.status = $2';
      params.push(status);
    }

    query += ' ORDER BY a.appointment_date DESC';

    const result = await pool.query(query, params);
    res.json({ appointments: result.rows });
  } catch (error) {
    console.error('Get mechanic appointments error:', error);
    res.status(500).json({ error: 'Failed to fetch mechanic appointments' });
  }
};

