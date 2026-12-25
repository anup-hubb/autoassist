import { resourceRouter, statusFilter } from '../utils/http.js';
import {
  getAllMechanics,
  getMechanicById
} from '../controllers/mechanic.controller.js';
import { getAllAppointments } from '../controllers/appointment.controller.js';

const router = resourceRouter(['admin', 'mechanic'], { status: statusFilter });

router.get('/', getAllMechanics);
router.get('/:id', getMechanicById);
router.get('/:id/appointments', getAllAppointments);

export default router;

