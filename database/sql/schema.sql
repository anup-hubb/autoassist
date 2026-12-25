-- AutoAssist Database Schema
-- PostgreSQL Database

BEGIN;
-- Users table
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL DEFAULT 'customer' CHECK (role IN ('admin', 'customer', 'mechanic')),
    phone VARCHAR(20),
    email_verified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Vehicles table
CREATE TABLE IF NOT EXISTS vehicles (
    id SERIAL PRIMARY KEY,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    make VARCHAR(100) NOT NULL,
    model VARCHAR(100) NOT NULL,
    year INTEGER NOT NULL,
    license_plate VARCHAR(50) UNIQUE NOT NULL,
    vin VARCHAR(50),
    color VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Inventory table
CREATE TABLE IF NOT EXISTS inventory (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    part_number VARCHAR(100),
    category VARCHAR(100) NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 0,
    min_stock INTEGER NOT NULL DEFAULT 5,
    price DECIMAL(10, 2) NOT NULL,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Appointments table
CREATE TABLE IF NOT EXISTS appointments (
    id SERIAL PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    mechanic_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    service_type VARCHAR(255) NOT NULL,
    description TEXT,
    appointment_date TIMESTAMPTZ NOT NULL,
    estimated_cost DECIMAL(10, 2),
    actual_cost DECIMAL(10, 2),
    status VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes for better performance
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS specialties TEXT[] NOT NULL DEFAULT ARRAY['general']::text[],
    ADD COLUMN IF NOT EXISTS accepting_jobs BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS disabled_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS registration_status VARCHAR(20) NOT NULL DEFAULT 'approved'
      CHECK (registration_status IN ('approved', 'pending', 'rejected'));

CREATE TABLE IF NOT EXISTS activity_logs (
    id SERIAL PRIMARY KEY,
    log_type VARCHAR(50) NOT NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    details JSONB,
    ip_address VARCHAR(45),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS revoked_sessions (
    fingerprint CHAR(64) PRIMARY KEY,
    expires_at TIMESTAMPTZ NOT NULL
);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'appointments'
          AND column_name = 'appointment_date' AND data_type = 'timestamp without time zone'
    ) THEN
        ALTER TABLE appointments ALTER COLUMN appointment_date TYPE TIMESTAMPTZ;
    END IF;
END
$$;

ALTER TABLE appointments
    ADD COLUMN IF NOT EXISTS cancel_requested BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS cancel_request_reason TEXT,
    ADD COLUMN IF NOT EXISTS cancel_requested_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS cancel_request_status VARCHAR(50) DEFAULT 'none',
    ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
    ADD COLUMN IF NOT EXISTS canceled_by VARCHAR(50),
    ADD COLUMN IF NOT EXISTS canceled_date TIMESTAMP,
    ADD COLUMN IF NOT EXISTS mechanic_change_reason TEXT,
    ADD COLUMN IF NOT EXISTS mechanic_changed_date TIMESTAMP,
    ADD COLUMN IF NOT EXISTS mechanic_changed_by VARCHAR(50),
    ADD COLUMN IF NOT EXISTS notify_customer BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS customer_coming BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS labor_hours DECIMAL(6, 2);

-- Backfill legacy bookings once. Subsequent migrations preserve dispatch and quote decisions.
ALTER TABLE appointments
    ADD COLUMN IF NOT EXISTS required_skill TEXT,
    ADD COLUMN IF NOT EXISTS duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 15 AND 480),
    ADD COLUMN IF NOT EXISTS estimate_status TEXT CHECK (estimate_status IN ('none','requested','approved','declined','no_charge')),
    ADD COLUMN IF NOT EXISTS estimate_revision INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS estimate_parts NUMERIC(10,2) CHECK (estimate_parts >= 0 AND estimate_parts <= estimated_cost),
    ADD COLUMN IF NOT EXISTS estimate_notes TEXT,
    ADD COLUMN IF NOT EXISTS estimate_decided_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS actual_parts NUMERIC(10,2) CHECK (actual_parts >= 0 AND actual_parts <= actual_cost),
    ADD COLUMN IF NOT EXISTS inspection TEXT,
    ADD COLUMN IF NOT EXISTS odometer_km INTEGER CHECK (odometer_km BETWEEN 0 AND 9999999),
    ADD COLUMN IF NOT EXISTS quality_checked BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS handoff_reason TEXT,
    ADD COLUMN IF NOT EXISTS hold_reason TEXT,
    ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS picked_up_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;

UPDATE appointments SET required_skill = CASE
    WHEN lower(service_type) LIKE '%brake%' THEN 'brakes'
    WHEN lower(service_type) LIKE '%transmission%' THEN 'transmission'
    WHEN lower(service_type) LIKE '%engine%' THEN 'engine'
    WHEN lower(service_type) LIKE '%tire%' THEN 'chassis'
    ELSE 'general' END
WHERE required_skill IS NULL;
UPDATE appointments SET estimate_status = CASE
    WHEN estimated_cost IS NULL OR status IN ('completed','cancelled') THEN 'none'
    WHEN estimated_cost = 0 THEN 'no_charge'
    ELSE 'requested' END,
    estimate_revision = CASE WHEN estimated_cost IS NULL THEN 0 ELSE 1 END
WHERE estimate_status IS NULL;
ALTER TABLE appointments
    ALTER COLUMN required_skill SET NOT NULL,
    ALTER COLUMN required_skill SET DEFAULT 'general',
    ALTER COLUMN estimate_status SET NOT NULL,
    ALTER COLUMN estimate_status SET DEFAULT 'none';

CREATE TABLE IF NOT EXISTS service_events (
    id SERIAL PRIMARY KEY,
    appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE RESTRICT,
    actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    actor_role VARCHAR(50) NOT NULL,
    summary TEXT NOT NULL,
    staff_only BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_service_events_job ON service_events(appointment_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_appointments_open_mechanic ON appointments(mechanic_id, appointment_date)
    WHERE status IN ('pending','in_progress');
CREATE INDEX IF NOT EXISTS idx_appointments_open_vehicle ON appointments(vehicle_id, appointment_date)
    WHERE status IN ('pending','in_progress');

CREATE TABLE IF NOT EXISTS parts_requests (
    id SERIAL PRIMARY KEY,
    appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
    mechanic_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    items VARCHAR(255) NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    cost DECIMAL(10, 2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
    notes TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ordered', 'received', 'canceled')),
    canceled_reason TEXT,
    canceled_date TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE parts_requests
    ADD COLUMN IF NOT EXISTS inventory_id INTEGER REFERENCES inventory(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS returned_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_parts_requests_job ON parts_requests(appointment_id);
CREATE INDEX IF NOT EXISTS idx_parts_requests_item ON parts_requests(inventory_id);
CREATE INDEX IF NOT EXISTS idx_parts_requests_mechanic ON parts_requests(mechanic_id);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_vehicles_owner ON vehicles(owner_id);
CREATE INDEX IF NOT EXISTS idx_appointments_customer ON appointments(customer_id);
CREATE INDEX IF NOT EXISTS idx_appointments_mechanic ON appointments(mechanic_id);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);
CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(appointment_date);
CREATE INDEX IF NOT EXISTS idx_inventory_category ON inventory(category);

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Triggers to automatically update updated_at
DROP TRIGGER IF EXISTS update_users_updated_at ON users;
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_vehicles_updated_at ON vehicles;
CREATE TRIGGER update_vehicles_updated_at BEFORE UPDATE ON vehicles
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_inventory_updated_at ON inventory;
CREATE TRIGGER update_inventory_updated_at BEFORE UPDATE ON inventory
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_appointments_updated_at ON appointments;
CREATE TRIGGER update_appointments_updated_at BEFORE UPDATE ON appointments
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

COMMIT;

