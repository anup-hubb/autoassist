import { resourceRouter, fields, text } from '../utils/http.js';
import {
  getAllInventory,
  getInventoryItemById,
  createInventoryItem,
  updateInventoryItem,
  deleteInventoryItem
} from '../controllers/inventory.controller.js';
import { authorize } from '../middleware/auth.middleware.js';

const router = resourceRouter(['admin', 'mechanic'], {
  category: value => text(value, 100), lowStock: value => ['true','false'].includes(value)
});
const itemFields = ['name', 'part_number', 'category', 'quantity', 'min_stock', 'price', 'description'];
router.get('/', getAllInventory);
router.get('/:id', getInventoryItemById);

// Create, update, delete - only admin
router.post('/', authorize('admin'), fields(...itemFields), createInventoryItem);
router.put('/:id', authorize('admin'), fields(...itemFields, 'quantity_delta', 'revision'), updateInventoryItem);
router.delete('/:id', authorize('admin'), deleteInventoryItem);

export default router;

