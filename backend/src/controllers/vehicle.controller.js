import pool from '../config/database.js';
import { endpoint, optionalText, requireThat, text, transaction } from '../utils/http.js';
import { validId } from '../../../shared/workshop.js';

const ownerScope = user => user.role === 'admin' ? null : user.id;

async function findVehicle(db, req, lock = false) {
  const { rows } = await db.query(`SELECT * FROM vehicles WHERE id=$1 AND ($2::int IS NULL OR owner_id=$2)
    ${lock ? 'FOR UPDATE' : ''}`, [req.params.id, ownerScope(req.user)]);
  requireThat(rows.length, 404, 'Vehicle not found.');
  return rows[0];
}

function vehicleValues({ make, model, year, license_plate, vin, color }) {
  requireThat(text(make, 100) && text(model, 100) && validId(year) && Number(year) >= 1886 &&
    Number(year) <= new Date().getFullYear() + 1 && text(license_plate, 50) &&
    optionalText(vin, 50) && optionalText(color, 50), 400, 'Check the make, model, year, plate, VIN and color.');
  const plate = license_plate.trim().toUpperCase();
  const number = vin?.trim().toUpperCase() || null;
  requireThat(plate.length <= 50 && optionalText(number, 50), 400, 'Check the plate and VIN length.');
  return [make.trim(), model.trim(), year, plate, number, color?.trim() || null];
}

export const getAllVehicles = endpoint(async (req, res) => {
  const { rows } = await pool.query(`SELECT * FROM vehicles WHERE ($1::int IS NULL OR owner_id=$1)
    ORDER BY created_at DESC, id DESC`, [ownerScope(req.user)]);
  res.json({ vehicles: rows });
});

export const getVehicleById = endpoint(async (req, res) => {
  res.json({ vehicle: await findVehicle(pool, req) });
});

export const createVehicle = endpoint(async (req, res) => {
  requireThat(req.user.role === 'admin' || req.body.owner_id === undefined, 403, 'You can add only your own vehicles.');
  const owner = ownerScope(req.user) ?? req.body.owner_id;
  requireThat(validId(owner), 400, 'Choose the customer who owns this vehicle.');
  const values = vehicleValues(req.body);
  const vehicle = await transaction(async client => {
    const customer = await client.query("SELECT id FROM users WHERE id=$1 AND role='customer' FOR UPDATE", [owner]);
    requireThat(customer.rowCount, 400, 'Select a customer account.');
    const { rows } = await client.query(`INSERT INTO vehicles (owner_id, make, model, year, license_plate, vin, color)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [owner, ...values]);
    return rows[0];
  });
  res.status(201).json({ vehicle });
});

export const updateVehicle = endpoint(async (req, res) => {
  requireThat(Object.keys(req.body).length, 400, 'Enter vehicle details.');
  const vehicle = await transaction(async client => {
    const previous = await findVehicle(client, req, true);
    const values = vehicleValues({ ...previous, ...req.body });
    const { rows } = await client.query(`UPDATE vehicles SET make=$2, model=$3, year=$4, license_plate=$5,
      vin=$6, color=$7 WHERE id=$1 RETURNING *`, [previous.id, ...values]);
    return rows[0];
  });
  res.json({ vehicle });
});

export const deleteVehicle = endpoint(async (req, res) => {
  await transaction(async client => {
    const vehicle = await findVehicle(client, req, true);
    const jobs = await client.query('SELECT 1 FROM appointments WHERE vehicle_id=$1 LIMIT 1', [vehicle.id]);
    requireThat(!jobs.rowCount, 409, 'Vehicles with a service history cannot be deleted.');
    await client.query('DELETE FROM vehicles WHERE id=$1', [vehicle.id]);
  });
  res.json({ message: 'Vehicle removed.' });
});
