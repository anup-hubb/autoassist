import { Router } from 'express';
import pool from '../config/database.js';
import { authenticate, authorize } from '../middleware/auth.middleware.js';
import { validId, states } from '../../../shared/workshop.js';

export function requireThat(condition, status, message) {
  if (!condition) throw Object.assign(new Error(message), { status, expose: true });
}

export const endpoint = handler => (req, res, next) => {
  Promise.resolve(handler(req, res)).catch(next);
};

export async function transaction(action) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export const text = (value, max = 2000) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
export const optionalText = (value, max = 2000) => value == null || (typeof value === 'string' && value.length <= max);
export const statusFilter = value => Object.hasOwn(states, value);
export const only = (body, allowed, status = 400) => {
  requireThat(Object.keys(body).every(key => allowed.includes(key)), status, 'This request contains fields you cannot change.');
};
export const fields = (...names) => (req, res, next) => {
  only(req.body, names);
  next();
};

// Each resource explicitly lists its roles and filter names. IDs must fit PostgreSQL integer keys.
export function resourceRouter(roles, filters = {}) {
  const router = Router();
  router.use(authenticate, authorize(...roles));
  router.param('id', (req, res, next, value) => {
    if (!validId(value)) return res.status(400).json({ error: 'Invalid record ID.' });
    next();
  });
  router.use((req, res, next) => {
    const list = req.path === '/' || /^\/\d+\/appointments\/?$/.test(req.path);
    for (const [key, value] of Object.entries(req.query)) {
      requireThat(list && req.method === 'GET' && Object.hasOwn(filters, key) &&
        typeof value === 'string' && filters[key](value), 400, 'Invalid filter.');
    }
    next();
  });
  return router;
}

export async function addEvent(client, id, user, summary, staffOnly = false) {
  await client.query(`INSERT INTO service_events (appointment_id, actor_id, actor_role, summary, staff_only)
    VALUES ($1, $2, $3, $4, $5)`, [id, user.id, user.role, summary, staffOnly]);
}
