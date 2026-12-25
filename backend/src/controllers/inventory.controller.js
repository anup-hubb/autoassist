import pool from '../config/database.js';
import { optionalText } from '../utils/http.js';
import { validAmount as validPrice, validId } from '../../../shared/workshop.js';

const validQuantity = value => Number.isInteger(value) && value >= 0 && value <= 2147483647;
const validName = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;

export const getAllInventory = async (req, res) => {
  try {
    const { category, lowStock } = req.query;
    let query = 'SELECT * FROM inventory WHERE 1=1';
    const params = [];
    let paramCount = 1;

    if (category) {
      query += ` AND category = $${paramCount++}`;
      params.push(category);
    }

    if (lowStock === 'true') {
      query += ` AND quantity <= min_stock`;
    }

    query += ' ORDER BY name ASC';

    const result = await pool.query(query, params);
    res.json({ inventory: result.rows });
  } catch (error) {
    console.error('Get inventory error:', error);
    res.status(500).json({ error: 'Failed to fetch inventory' });
  }
};

export const getInventoryItemById = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('SELECT * FROM inventory WHERE id = $1', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Inventory item not found' });
    }

    res.json({ item: result.rows[0] });
  } catch (error) {
    console.error('Get inventory item error:', error);
    res.status(500).json({ error: 'Failed to fetch inventory item' });
  }
};

export const createInventoryItem = async (req, res) => {
  try {
    const { name, part_number, category, quantity, min_stock, price, description } = req.body;

    if (!validName(name, 255) || !validName(category, 100) || !validQuantity(quantity) ||
        !optionalText(part_number, 100) || !optionalText(description) || !validQuantity(min_stock ?? 5) || !validPrice(price)) {
      return res.status(400).json({ error: 'Enter a name, category, non-negative whole quantities and a valid price' });
    }

    const result = await pool.query(
      `INSERT INTO inventory (name, part_number, category, quantity, min_stock, price, description, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       RETURNING *`,
      [name.trim(), part_number || null, category.trim(), quantity, min_stock ?? 5, price, description || null]
    );

    res.status(201).json({
      message: 'Inventory item created successfully',
      item: result.rows[0]
    });
  } catch (error) {
    console.error('Create inventory item error:', error);
    res.status(500).json({ error: 'Failed to create inventory item' });
  }
};

export const updateInventoryItem = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, part_number, category, quantity, quantity_delta, min_stock, price, description, revision } = req.body;
    if ((name !== undefined && !validName(name, 255)) ||
        (category !== undefined && !validName(category, 100)) ||
        (quantity !== undefined && !validQuantity(quantity)) ||
        (min_stock !== undefined && !validQuantity(min_stock)) ||
        !optionalText(part_number, 100) || !optionalText(description) ||
        (revision !== undefined && !validId(revision)) || (price !== undefined && !validPrice(price))) {
      return res.status(400).json({ error: 'Check the name, stock quantities and price' });
    }
    if (quantity_delta !== undefined) {
      if (!Number.isInteger(quantity_delta) || Math.abs(quantity_delta) > 2147483647 ||
          quantity_delta === 0 || !Object.keys(req.body).every(key => ['quantity_delta', 'revision'].includes(key))) {
        return res.status(400).json({ error: 'Enter a valid whole-number stock adjustment' });
      }
      const result = await pool.query(`UPDATE inventory
        SET quantity = quantity::bigint + $2::bigint, revision=revision+1
        WHERE id = $1 AND ($3::int IS NULL OR revision=$3::int) AND quantity::bigint + $2::bigint BETWEEN 0 AND 2147483647 RETURNING *`, [id, quantity_delta, revision || null]);
      if (!result.rowCount) return res.status(409).json({ error: 'Stock changed or exceeds the allowed range. Refresh and retry.' });
      return res.json({ item: result.rows[0] });
    }

    const updates = [];
    const values = [];
    let paramCount = 1;

    if (name !== undefined) {
      updates.push(`name = $${paramCount++}`);
      values.push(name.trim());
    }
    if (part_number !== undefined) {
      updates.push(`part_number = $${paramCount++}`);
      values.push(part_number);
    }
    if (category !== undefined) {
      updates.push(`category = $${paramCount++}`);
      values.push(category.trim());
    }
    if (quantity !== undefined) {
      updates.push(`quantity = $${paramCount++}`);
      values.push(quantity);
    }
    if (min_stock !== undefined) {
      updates.push(`min_stock = $${paramCount++}`);
      values.push(min_stock);
    }
    if (price !== undefined) {
      updates.push(`price = $${paramCount++}`);
      values.push(price);
    }
    if (description !== undefined) {
      updates.push(`description = $${paramCount++}`);
      values.push(description);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    values.push(id, revision);
    const query = `UPDATE inventory SET ${updates.join(', ')}, revision=revision+1
      WHERE id = $${paramCount} AND ($${paramCount + 1}::int IS NULL OR revision=$${paramCount + 1}) RETURNING *`;

    const result = await pool.query(query, values);

    if (result.rows.length === 0) {
      return res.status(409).json({ error: 'Item changed or was removed. Refresh and try again.' });
    }

    res.json({
      message: 'Inventory item updated successfully',
      item: result.rows[0]
    });
  } catch (error) {
    console.error('Update inventory item error:', error);
    res.status(500).json({ error: 'Failed to update inventory item' });
  }
};

export const deleteInventoryItem = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('DELETE FROM inventory WHERE id = $1 RETURNING *', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Inventory item not found' });
    }

    res.json({ message: 'Inventory item deleted successfully' });
  } catch (error) {
    if (error.code === '23503') return res.status(409).json({ error: 'This item is linked to a parts request. Its service history must be retained.' });
    console.error('Delete inventory item error:', error);
    res.status(500).json({ error: 'Failed to delete inventory item' });
  }
};

