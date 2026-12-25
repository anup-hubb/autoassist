import express from 'express';
import {
  getAllUsers,
  getUserById,
  updateUser,
  deleteUser,
  promoteToMechanic
} from '../controllers/user.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

router.get('/', getAllUsers);
router.post('/promote', promoteToMechanic);
router.get('/:id', getUserById);
router.put('/:id', updateUser);
router.delete('/:id', deleteUser);

export default router;

