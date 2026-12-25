import { createRequire } from 'node:module';
import pool from '../../backend/src/config/database.js';

const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const bcrypt = require('bcryptjs');

if (process.env.NODE_ENV === 'production') {
  throw new Error('Demo seed data is only available in development.');
}

async function runSeeds() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(921031)');
    console.log('🌱 Running database seeds...');

    // Hash passwords
    const adminPassword = await bcrypt.hash('admin123', 10);
    const mechanicPassword = await bcrypt.hash('mechanic123', 10);
    const customerPassword = await bcrypt.hash('customer123', 10);

    // Insert admin user
    await client.query(
      `INSERT INTO users (email, password, name, role, phone) 
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      ['admin@autoassist.com', adminPassword, 'Admin User', 'admin', '555-0001']
    );

    // Insert mechanics
    const mechanics = [
      ['mike@autoassist.com', mechanicPassword, 'Mike Johnson', 'mechanic', '555-1001'],
      ['robert@autoassist.com', mechanicPassword, 'Robert Brown', 'mechanic', '555-1002'],
      ['david@autoassist.com', mechanicPassword, 'David Wilson', 'mechanic', '555-1003']
    ];

    for (const mechanic of mechanics) {
      await client.query(
        `INSERT INTO users (email, password, name, role, phone) 
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (email) DO NOTHING`,
        mechanic
      );
    }

    // Insert customers
    const customers = [
      ['john@example.com', customerPassword, 'John Smith', 'customer', '555-2001'],
      ['sarah@example.com', customerPassword, 'Sarah Johnson', 'customer', '555-2002'],
      ['michael@example.com', customerPassword, 'Michael Chen', 'customer', '555-2003']
    ];

    for (const customer of customers) {
      await client.query(
        `INSERT INTO users (email, password, name, role, phone) 
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (email) DO NOTHING`,
        customer
      );
    }

    // Get user IDs for vehicles and appointments
    const customerResult = await client.query('SELECT id FROM users WHERE email = $1', ['john@example.com']);
    const mechanicResult = await client.query('SELECT id FROM users WHERE email = $1', ['mike@autoassist.com']);

    const customerId = customerResult.rows[0]?.id;
    const mechanicId = mechanicResult.rows[0]?.id;

    // Insert vehicles
    if (customerId) {
      await client.query(
        `INSERT INTO vehicles (owner_id, make, model, year, license_plate, vin, color)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (license_plate) DO NOTHING`,
        [customerId, 'Toyota', 'Camry', 2020, 'ABC-1234', '1HGBH41JXMN109186', 'Silver']
      );

      await client.query(
        `INSERT INTO vehicles (owner_id, make, model, year, license_plate, vin, color)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (license_plate) DO NOTHING`,
        [customerId, 'Honda', 'Civic', 2019, 'XYZ-5678', '2HGBH41JXMN109187', 'Blue']
      );
    }

    // Insert inventory
    const inventoryItems = [
      ['Engine Oil 5W-30', 'EOIL-530', 'Engine', 15, 5, 35.99, 'High-quality synthetic engine oil'],
      ['Brake Pads Set (Front)', 'BP-SET-FR', 'Brakes', 8, 4, 89.99, 'Premium ceramic brake pads'],
      ['Air Filter', 'AF-UNIV', 'Engine', 12, 10, 24.99, 'Universal air filter'],
      ['Spark Plugs Set', 'SP-SET-4', 'Engine', 20, 8, 45.99, 'Iridium spark plugs set of 4'],
      ['Brake Fluid DOT 4', 'BF-DOT4', 'Brakes', 10, 5, 18.99, 'High-performance brake fluid'],
      ['Transmission Fluid', 'TF-ATF', 'Transmission', 6, 3, 42.99, 'Automatic transmission fluid'],
      ['Oil Filter', 'OF-STD', 'Engine', 25, 10, 12.99, 'Standard oil filter'],
      ['Battery 12V', 'BAT-12V', 'Electrical', 5, 2, 129.99, '12V car battery'],
      ['Windshield Wipers', 'WW-24', 'Exterior', 15, 8, 28.99, '24-inch windshield wipers'],
      ['Coolant Antifreeze', 'CA-50/50', 'Cooling', 12, 6, 22.99, '50/50 pre-mixed coolant']
    ];

    for (const item of inventoryItems) {
      await client.query(
        `INSERT INTO inventory (name, part_number, category, quantity, min_stock, price, description)
         SELECT $1, $2::varchar, $3, $4, $5, $6, $7
         WHERE NOT EXISTS (SELECT 1 FROM inventory WHERE part_number = $2::varchar)`,
        item
      );
    }

    // Insert sample appointments
    if (customerId && mechanicId) {
      const vehicleResult = await client.query("SELECT id FROM vehicles WHERE owner_id = $1 AND license_plate = 'ABC-1234'", [customerId]);
      const vehicleId = vehicleResult.rows[0]?.id;

      if (vehicleId) {
        const appointments = [
          [customerId, vehicleId, mechanicId, 'Oil Change', 'Regular oil change service', new Date(Date.now() + 3600000), 120.00, 'pending'],
          [customerId, vehicleId, mechanicId, 'Brake Inspection', 'Complete brake system inspection', new Date(Date.now() + 86400000), 80.00, 'in_progress'],
          [customerId, vehicleId, mechanicId, 'Engine Tune-up', 'Full engine tune-up and diagnostics', new Date(Date.now() - 86400000), 350.00, 'completed']
        ];

        for (const apt of appointments) {
          await client.query(
            `INSERT INTO appointments (customer_id, vehicle_id, mechanic_id, service_type, description, appointment_date, estimated_cost, status)
             SELECT $1::integer, $2::integer, $3::integer, $4::varchar, $5, $6, $7, $8
             WHERE NOT EXISTS (SELECT 1 FROM appointments WHERE customer_id = $1::integer AND vehicle_id = $2::integer AND service_type = $4::varchar)`,
            apt
          );
        }
      }
    }

    await client.query('COMMIT');
    console.log('Local sample data is ready. Existing accounts were preserved.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

runSeeds().catch(error => {
  console.error('Seed failed:', error.message);
  process.exitCode = 1;
});

