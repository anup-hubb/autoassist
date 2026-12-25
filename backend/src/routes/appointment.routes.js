import express from 'express';
import {
  getAllAppointments,
  getAppointmentById,
  createAppointment,
  updateAppointment,
  deleteAppointment
} from '../controllers/appointment.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { validId } from '../../../shared/workshop.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

// Reject non-positive-integer record IDs before they reach the controller (URL-manipulation guard).
router.param('id', (req, res, next, value) => {
  if (!validId(value)) return res.status(400).json({ error: 'Invalid record ID.' });
  next();
});

router.get('/', getAllAppointments);
router.get('/:id', getAppointmentById);
router.post('/', createAppointment);
router.put('/:id', updateAppointment);
router.delete('/:id', deleteAppointment);

export default router;

