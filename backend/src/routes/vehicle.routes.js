import { resourceRouter, fields } from '../utils/http.js';
import {
  getAllVehicles,
  getVehicleById,
  createVehicle,
  updateVehicle,
  deleteVehicle
} from '../controllers/vehicle.controller.js';

const router = resourceRouter(['admin', 'customer']);
const vehicleFields = ['make', 'model', 'year', 'license_plate', 'vin', 'color'];

router.get('/', getAllVehicles);
router.get('/:id', getVehicleById);
router.post('/', fields(...vehicleFields, 'owner_id'), createVehicle);
router.put('/:id', fields(...vehicleFields), updateVehicle);
router.delete('/:id', deleteVehicle);

export default router;

