import { resourceRouter } from '../utils/http.js';
import {
  getAllUsers,
  getUserById,
  updateUser,
  deleteUser,
  promoteToMechanic,
  getPendingMechanicRegistrations,
  reviewMechanicRegistration
} from '../controllers/user.controller.js';
import { authorize } from '../middleware/auth.middleware.js';

const roles = ['admin', 'customer', 'mechanic'];
const router = resourceRouter(roles, { role: value => roles.includes(value) });

router.get('/', authorize('admin'), getAllUsers);
router.post('/promote', authorize('admin'), promoteToMechanic);
router.get('/pending-mechanics', authorize('admin'), getPendingMechanicRegistrations);
router.put('/:id/review-mechanic', authorize('admin'), reviewMechanicRegistration);
router.get('/:id', getUserById);
router.put('/:id', updateUser);
router.delete('/:id', authorize('admin'), deleteUser);

export default router;

