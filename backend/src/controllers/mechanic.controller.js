import pool from '../config/database.js';
import { endpoint, requireThat } from '../utils/http.js';

async function roster(id) {
  const { rows } = await pool.query(`
    SELECT u.id, u.name, u.email, u.phone, u.created_at, u.specialties, u.accepting_jobs, u.disabled_at,
      COUNT(a.id)::int AS total_appointments,
      COUNT(a.id) FILTER (WHERE a.status = 'completed')::int AS completed_appointments,
      COUNT(a.id) FILTER (WHERE a.status = 'in_progress')::int AS active_appointments,
      COUNT(a.id) FILTER (WHERE a.status IN ('pending','in_progress'))::int AS open_jobs,
      COALESCE(SUM(a.duration_minutes) FILTER (WHERE a.status IN ('pending','in_progress')),0)::int AS booked_minutes
    FROM users u LEFT JOIN appointments a ON a.mechanic_id = u.id
    WHERE u.role='mechanic' AND ($1::integer IS NULL OR u.id=$1)
    GROUP BY u.id ORDER BY u.disabled_at NULLS FIRST, u.name`, [id]);
  return rows;
}

export const getAllMechanics = endpoint(async (req, res) => {
  res.json({ mechanics: await roster(req.user.role === 'admin' ? null : req.user.id) });
});

export const getMechanicById = endpoint(async (req, res) => {
  requireThat(req.user.role === 'admin' || Number(req.params.id) === req.user.id, 403, 'Access denied.');
  const [mechanic] = await roster(req.params.id);
  requireThat(mechanic, 404, 'Mechanic not found.');
  res.json({ mechanic });
});
