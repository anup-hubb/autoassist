import express from 'express';
import {
  getAllInventory,
  getInventoryItemById,
  createInventoryItem,
  updateInventoryItem,
  deleteInventoryItem
} from '../controllers/inventory.controller.js';
import { authenticate, authorize } from '../middleware/auth.middleware.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

// Get routes - all authenticated users can view
router.get('/', getAllInventory);
router.get('/:id', getInventoryItemById);

// Create, update, delete - only admin
router.post('/', authorize('admin'), createInventoryItem);
router.put('/:id', authorize('admin'), updateInventoryItem);
router.delete('/:id', authorize('admin'), deleteInventoryItem);

export default router;

