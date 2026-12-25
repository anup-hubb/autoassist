import express from 'express';
import {
  getAllMechanics,
  getMechanicById,
  getMechanicAppointments
} from '../controllers/mechanic.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

router.get('/', getAllMechanics);
router.get('/:id', getMechanicById);
router.get('/:id/appointments', getMechanicAppointments);

export default router;

