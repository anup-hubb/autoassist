import { Router } from 'express';
import pool from '../config/database.js';
import { authenticate, authorize } from '../middleware/auth.middleware.js';

const router = Router();
router.use(authenticate, authorize('admin', 'mechanic'));

router.get('/', async (req, res, next) => {
  try {
    const mechanicId = req.user.role === 'admin' ? null : req.user.id;
    const { rows } = await pool.query(`
      SELECT p.*, a.service_type, u.name AS mechanic_name
      FROM parts_requests p
      JOIN appointments a ON a.id = p.appointment_id
      LEFT JOIN users u ON u.id = p.mechanic_id
      WHERE ($1::integer IS NULL OR p.mechanic_id = $1)
      ORDER BY p.created_at DESC`, [mechanicId]);
    res.json({ requests: rows });
  } catch (error) { next(error); }
});

router.post('/', authorize('mechanic'), async (req, res, next) => {
  const { appointment_id, items, quantity, cost, notes } = req.body ?? {};
  if (!Number.isInteger(Number(appointment_id)) || Number(appointment_id) < 1 ||
      typeof items !== 'string' || !items.trim() || items.length > 255 ||
      !Number.isInteger(Number(quantity)) || quantity < 1 || quantity > 100000 ||
      !Number.isFinite(Number(cost ?? 0)) || cost < 0 || cost > 99999999.99 ||
      (notes != null && (typeof notes !== 'string' || notes.length > 2000))) {
    return res.status(400).json({ error: 'Enter a job, part name, valid quantity and cost.' });
  }
  try {
    const { rows } = await pool.query(`
      INSERT INTO parts_requests (appointment_id, mechanic_id, items, quantity, cost, notes)
      SELECT id, mechanic_id, $3, $4, $5, $6
      FROM appointments WHERE id = $1 AND mechanic_id = $2 AND status IN ('pending', 'in_progress')
      RETURNING *`, [appointment_id, req.user.id, items.trim(), quantity, Number(cost ?? 0), notes || null]);
    if (!rows.length) return res.status(404).json({ error: 'Active assigned job not found.' });
    res.status(201).json({ request: rows[0] });
  } catch (error) { next(error); }
});

router.put('/:id(\\d+)', async (req, res, next) => {
  const { status, canceled_reason } = req.body ?? {};
  const previousStatuses = { ordered: ['pending'], received: ['ordered'], canceled: ['pending', 'ordered'] };
  if (!Object.hasOwn(previousStatuses, status) ||
      (status === 'canceled' && (typeof canceled_reason !== 'string' || !canceled_reason.trim() || canceled_reason.length > 500))) {
    return res.status(400).json({ error: 'Choose a valid next status and enter a reason when canceling.' });
  }
  try {
    const mechanicId = req.user.role === 'admin' ? null : req.user.id;
    const { rows } = await pool.query(`
      UPDATE parts_requests SET status = $3::text, canceled_reason = $4,
        canceled_date = CASE WHEN $3::text = 'canceled' THEN NOW() END
      WHERE id = $1 AND ($2::integer IS NULL OR mechanic_id = $2) AND status = ANY($5)
      RETURNING *`, [req.params.id, mechanicId, status, canceled_reason || null, previousStatuses[status]]);
    if (!rows.length) return res.status(409).json({ error: 'This request is unavailable or has already changed.' });
    res.json({ request: rows[0] });
  } catch (error) { next(error); }
});

export default router;
