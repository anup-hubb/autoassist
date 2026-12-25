import pool from '../config/database.js';
import { endpoint, only, requireThat, transaction, addEvent, text, optionalText } from '../utils/http.js';
import { specialties, services, servicePlan, states, isOpen, authorized, hasCancellation,
  validId, validAmount, validDuration, overlaps } from '../../../shared/workshop.js';

const OPEN_STATUSES = ['pending', 'in_progress'];
const MECHANIC_FIELDS = ['status', 'revision', 'notes', 'labor_hours', 'customer_coming', 'notify_customer',
  'inspection', 'odometer_km', 'hold_reason', 'quality_checked', 'actual_cost', 'actual_parts'];
const ADMIN_FIELDS = [...MECHANIC_FIELDS, 'service_type', 'description', 'appointment_date',
  'duration_minutes', 'required_skill', 'mechanic_id', 'mechanic_change_reason',
  'estimated_cost', 'estimate_status', 'estimate_notes', 'customer_coming'];
const CUSTOMER_FIELDS = ['appointment_date', 'request_cancel', 'cancel_reason', 'revision'];

function fieldWhitelist(role) {
  if (role === 'admin') return ADMIN_FIELDS;
  if (role === 'mechanic') return MECHANIC_FIELDS;
  return CUSTOMER_FIELDS;
}

function statusTransitions(current) {
  return {
    pending: ['in_progress', 'cancelled'],
    in_progress: ['completed', 'cancelled'],
    completed: [],
    cancelled: [],
  }[current] ?? [];
}

function openJob(job) {
  return OPEN_STATUSES.includes(job.status);
}

async function loadAppointment(db, id) {
  const { rows } = await db.query(`
    SELECT a.*,
      u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
      m.name AS mechanic_name, m.specialties AS mechanic_specialties,
      v.make, v.model, v.year, v.license_plate, v.color, v.owner_id
    FROM appointments a
    LEFT JOIN users u ON a.customer_id = u.id
    LEFT JOIN users m ON a.mechanic_id = m.id
    LEFT JOIN vehicles v ON a.vehicle_id = v.id
    WHERE a.id = $1`, [id]);
  if (!rows.length) throw Object.assign(new Error('Appointment not found.'), { status: 404 });
  return rows[0];
}

async function checkSkillAndAvailability(db, mechanicId, requiredSkill, appointmentDate, durationMinutes, excludeId) {
  requireThat(validId(mechanicId), 400, 'Choose a valid mechanic.');
  const mechanic = await db.query('SELECT id, specialties, accepting_jobs, disabled_at FROM users WHERE id = $1 AND role = $2', [mechanicId, 'mechanic']);
  if (!mechanic.rowCount) throw Object.assign(new Error('Mechanic not found.'), { status: 400 });
  const mech = mechanic.rows[0];
  requireThat(mech.accepting_jobs && !mech.disabled_at, 409, 'This mechanic is not accepting new work.');
  requireThat((mech.specialties ?? ['general']).includes(requiredSkill), 409,
    `This mechanic is not certified for ${specialties[requiredSkill] ?? requiredSkill}.`);

  const start = new Date(appointmentDate).getTime();
  const end = start + durationMinutes * 60000;
  const { rows } = await db.query(`SELECT id, service_type, appointment_date, duration_minutes FROM appointments
    WHERE mechanic_id = $1 AND status IN ('pending','in_progress') ORDER BY appointment_date`, [mechanicId]);
  const clash = rows.find(job => {
    if (excludeId && job.id === excludeId) return false;
    const jStart = new Date(job.appointment_date).getTime();
    const jEnd = jStart + Number(job.duration_minutes || 60) * 60000;
    return start < jEnd && jStart < end;
  });
  requireThat(!clash, 409,
    `The mechanic already has a scheduled job at that time (job #${clash?.id}).`);
}

async function checkVehicleAvailability(db, vehicleId, appointmentDate, durationMinutes, excludeId) {
  const start = new Date(appointmentDate).getTime();
  const end = start + durationMinutes * 60000;
  const { rows } = await db.query(`SELECT id, mechanic_id, appointment_date, duration_minutes FROM appointments
    WHERE vehicle_id = $1 AND status IN ('pending','in_progress') ORDER BY appointment_date`, [vehicleId]);
  const clash = rows.find(job => {
    if (excludeId && job.id === excludeId) return false;
    const jStart = new Date(job.appointment_date).getTime();
    const jEnd = jStart + Number(job.duration_minutes || 60) * 60000;
    return start < jEnd && jStart < end;
  });
  requireThat(!clash, 409,
    'This vehicle already has an appointment at that time.');
}

export const getAllAppointments = endpoint(async (req, res) => {
  const { status } = req.query;
  requireThat(status === undefined || Object.hasOwn(states, status), 400, 'Invalid status filter.');
  const { role: userRole, id: userId } = req.user;
  const params = [];
  let paramCount = 1;
  let query = `
    SELECT a.*,
      u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
      m.name AS mechanic_name,
      v.make, v.model, v.year, v.license_plate
    FROM appointments a
    LEFT JOIN users u ON a.customer_id = u.id
    LEFT JOIN users m ON a.mechanic_id = m.id
    LEFT JOIN vehicles v ON a.vehicle_id = v.id
    WHERE 1=1`;
  if (userRole === 'customer') {
    query += ` AND a.customer_id = $${paramCount++}`;
    params.push(userId);
  } else if (userRole === 'mechanic') {
    query += ` AND a.mechanic_id = $${paramCount++}`;
    params.push(userId);
  }
  if (status) {
    query += ` AND a.status = $${paramCount++}`;
    params.push(status);
  }
  query += ' ORDER BY a.appointment_date DESC, a.id DESC';
  const { rows } = await pool.query(query, params);
  res.json({ appointments: rows });
});

export const getAppointmentById = endpoint(async (req, res) => {
  const appointment = await loadAppointment(pool, req.params.id);
  if (req.user.role === 'customer' && appointment.customer_id !== req.user.id) {
    throw Object.assign(new Error('Not authorized to view this appointment.'), { status: 403 });
  }
  if (req.user.role === 'mechanic' && appointment.mechanic_id !== req.user.id) {
    throw Object.assign(new Error('Not authorized to view this appointment.'), { status: 403 });
  }
  res.json({ appointment });
});

export const createAppointment = endpoint(async (req, res) => {
  only(req.body, ['vehicle_id', 'service_type', 'description', 'appointment_date',
    'estimated_cost', 'mechanic_id', 'customer_id', 'odometer_km', 'inspection', 'duration_minutes']);
  const admin = req.user.role === 'admin';
  if (!['admin', 'customer'].includes(req.user.role)) {
    throw Object.assign(new Error('Only customers or administrators can book a service.'), { status: 403 });
  }
  const creatorCustomerId = admin ? req.body.customer_id : req.user.id;
  const {
    vehicle_id, service_type, description, appointment_date, estimated_cost,
    mechanic_id, odometer_km, inspection, duration_minutes,
  } = req.body ?? {};

  requireThat(validId(vehicle_id), 400, 'Choose a vehicle.');
  requireThat(validId(creatorCustomerId), 400, 'Choose the customer who owns this vehicle.');
  requireThat(typeof service_type === 'string' && service_type.trim() && service_type.length <= 255,
    400, 'Enter a valid service name.');
  const plan = servicePlan(service_type.trim());
  const minutes = validDuration(duration_minutes) ? Number(duration_minutes) : plan.minutes;
  requireThat(typeof appointment_date === 'string' && Date.parse(appointment_date) > Date.now(),
    400, 'Choose a future date and time.');
  requireThat(optionalNumber(estimated_cost) ? validAmount(estimated_cost) : estimated_cost === undefined,
    400, 'Enter a valid non-negative estimate.');
  requireThat(admin || mechanic_id === undefined, 403, 'Only a dispatcher can assign a mechanic when booking.');
  requireThat(odometer_km === undefined || validId(odometer_km), 400, 'Enter a valid odometer reading.');
  requireThat(inspection === undefined || text(inspection, 2000), 400, 'Inspection notes are too long.');

  const vehicle = await transaction(async (client) => {
    const { rows } = await client.query(`
      SELECT v.*, u.role AS owner_role
      FROM vehicles v JOIN users u ON u.id = v.owner_id
      WHERE v.id = $1 AND v.owner_id = $2 FOR UPDATE`, [vehicle_id, creatorCustomerId]);
    requireThat(rows.length, 400, 'Vehicle does not belong to this customer.');
    return rows[0];
  });

  const estimateStatus = estimated_cost === undefined || estimated_cost === null || estimated_cost === ''
    ? 'none' : Number(estimated_cost) === 0 ? 'no_charge' : 'requested';
  const finalMechanicId = admin ? mechanic_id || null : null;
  let requiredSkill = plan.skill;
  if (finalMechanicId) {
    // Pre-check skill so we can report a clear error inside the transaction.
  }

  const appointment = await transaction(async (client) => {
    if (finalMechanicId) {
      await checkSkillAndAvailability(client, finalMechanicId, requiredSkill, appointment_date, minutes);
    }
    await checkVehicleAvailability(client, vehicle.id, appointment_date, minutes);
    const { rows } = await client.query(`
      INSERT INTO appointments
        (customer_id, vehicle_id, service_type, description, appointment_date, duration_minutes,
         required_skill, estimated_cost, mechanic_id, status, estimate_status, odometer_km, inspection,
         created_at, revision)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending',$10,$11,$12,NOW(),1)
      RETURNING *`,
      [creatorCustomerId, vehicle.id, service_type.trim(), description || null, appointment_date,
        minutes, requiredSkill, admin ? (estimated_cost ?? null) : null,
        finalMechanicId, estimateStatus, odometer_km || null, inspection || null]);
    await addEvent(client, rows[0].id, req.user, `Booked ${service_type.trim()} for ${vehicle.make} ${vehicle.model} (${vehicle.license_plate}).`);
    return rows[0];
  });
  res.status(201).json({ appointment });
});

export const updateAppointment = endpoint(async (req, res) => {
  only(req.body, fieldWhitelist(req.user.role));
  const role = req.user.role;
  const appointment = await transaction(async (client) => {
    const current = await loadAppointment(client, req.params.id);
    requireThat(role === 'admin' ||
      (role === 'customer' && current.customer_id === req.user.id) ||
      (role === 'mechanic' && current.mechanic_id === req.user.id), 403, 'Not authorized.');
    requireThat(current.revision !== undefined && validId(req.body.revision ?? current.revision),
      400, 'Include the current job revision.');
    requireThat(current.revision === Number(req.body.revision ?? current.revision),
      409, 'The job changed. Refresh and try again.');

    const updates = [];
    const values = [];
    const set = (column, value) => { values.push(value); updates.push(`${column} = $${values.length}`); };

    const active = openJob(current);
    const canSchedule = active && (role !== 'customer' || current.status === 'pending');

    if (role === 'customer') {
      requireThat(Object.keys(req.body).every(key => CUSTOMER_FIELDS.includes(key)), 403,
        'Customers can reschedule or request cancellation only.');
      if (req.body.appointment_date !== undefined) {
        requireThat(canSchedule && typeof req.body.appointment_date === 'string' &&
          Date.parse(req.body.appointment_date) > Date.now(), 400, 'Choose a future date.');
        await checkVehicleAvailability(client, current.vehicle_id, req.body.appointment_date, current.duration_minutes, Number(req.params.id));
        set('appointment_date', req.body.appointment_date);
      }
      if (req.body.request_cancel === true) {
        requireThat(active && !hasCancellation(current), 409, 'Cancellation cannot be requested for this job.');
        set('cancel_requested', true);
        set('cancel_request_reason', optionalText(req.body.cancel_reason));
        set('cancel_requested_by', req.user.id);
        set('cancel_request_status', 'requested');
      }
      if (req.body.cancel_reason !== undefined && req.body.request_cancel !== true) {
        requireThat(text(req.body.cancel_reason, 2000), 400, 'Cancellation reason is too long.');
        set('cancel_request_reason', req.body.cancel_reason.trim() || null);
      }
    } else {
      if (req.body.service_type !== undefined && role === 'admin') {
        requireThat(text(req.body.service_type, 255), 400, 'Enter a valid service name.');
        const plan = servicePlan(req.body.service_type.trim());
        set('service_type', req.body.service_type.trim());
        set('required_skill', plan.skill);
        set('duration_minutes', plan.minutes);
      }
      if (req.body.description !== undefined && role === 'admin') set('description', optionalText(req.body.description));
      if (req.body.appointment_date !== undefined) {
        requireThat(canSchedule && typeof req.body.appointment_date === 'string' &&
          Date.parse(req.body.appointment_date) > Date.now(), 400, 'Choose a future date.');
        const minutes = validDuration(req.body.duration_minutes) ? Number(req.body.duration_minutes) : current.duration_minutes;
        if (req.body.mechanic_id !== undefined && Number(req.body.mechanic_id) !== Number(current.mechanic_id)) {
          await checkSkillAndAvailability(client, req.body.mechanic_id,
            req.body.required_skill ?? current.required_skill, req.body.appointment_date, minutes, Number(req.params.id));
        } else {
          await checkSkillAndAvailability(client, current.mechanic_id || req.user.id,
            req.body.required_skill ?? current.required_skill, req.body.appointment_date, minutes, Number(req.params.id));
        }
        await checkVehicleAvailability(client, current.vehicle_id, req.body.appointment_date, minutes, Number(req.params.id));
        set('appointment_date', req.body.appointment_date);
        set('duration_minutes', minutes);
      }
      if (role === 'admin' && req.body.required_skill !== undefined) {
        requireThat(Object.hasOwn(specialties, req.body.required_skill), 400, 'Choose a valid skill category.');
        set('required_skill', req.body.required_skill);
      }
      if (req.body.mechanic_id !== undefined && role === 'admin' &&
          Number(req.body.mechanic_id) !== Number(current.mechanic_id)) {
        requireThat(active, 409, 'This job cannot be reassigned.');
        await checkSkillAndAvailability(client, req.body.mechanic_id,
          req.body.required_skill ?? current.required_skill, current.appointment_date, current.duration_minutes, Number(req.params.id));
        set('mechanic_id', req.body.mechanic_id);
        set('mechanic_change_reason', optionalText(req.body.mechanic_change_reason));
        set('mechanic_changed_by', role);
        set('mechanic_changed_date', 'NOW()');
      }
      if (req.body.estimated_cost !== undefined && role === 'admin') {
        requireThat(validAmount(req.body.estimated_cost), 400, 'Enter a valid estimate.');
        set('estimated_cost', req.body.estimated_cost === null || req.body.estimated_cost === '' ? null : Number(req.body.estimated_cost));
        set('estimate_revision', (current.estimate_revision ?? 0) + 1);
        if (req.body.estimate_status === undefined) {
          set('estimate_status', Number(req.body.estimated_cost) === 0 ? 'no_charge' : 'requested');
        }
      }
      if (req.body.estimate_status !== undefined && role === 'admin') {
        requireThat(['none','requested','approved','declined','no_charge'].includes(req.body.estimate_status), 400, 'Invalid estimate status.');
        set('estimate_status', req.body.estimate_status);
      }
      if (req.body.estimate_notes !== undefined && role === 'admin') set('estimate_notes', optionalText(req.body.estimate_notes));
      if (req.body.status !== undefined) {
        const next = String(req.body.status).toLowerCase().replace(/[ -]/g, '_');
        requireThat(Object.hasOwn(states, next), 400, 'Invalid status.');
        requireThat(statusTransitions(current.status).includes(next), 409,
          `This job cannot move from ${states[current.status]} to ${states[next]}.`);
        if (next === 'in_progress') {
          requireThat(authorized(current) || current.estimate_status === 'no_charge',
            409, 'Customer approval is required before starting paid work.');
          requireThat(current.mechanic_id === req.user.id || role === 'admin', 403, 'Only the assigned mechanic or dispatcher can start a job.');
          set('started_at', 'NOW()');
        }
        if (next === 'completed') {
          requireThat(current.status === 'in_progress', 409, 'Only in-progress jobs can be completed.');
          requireThat(current.mechanic_id === req.user.id || role === 'admin', 403, 'Only the assigned mechanic or dispatcher can complete a job.');
          set('completed_at', 'NOW()');
        }
        if (next === 'cancelled') {
          requireThat(role === 'admin' || role === 'mechanic' || current.status === 'pending', 403, 'Not authorized to cancel.');
          set('cancel_reason', optionalText(req.body.cancel_reason) || current.cancel_request_reason || null);
          set('canceled_by', role);
          set('canceled_date', 'NOW()');
          set('cancel_requested', false);
          set('cancel_request_status', 'approved');
        }
        set('status', next);
      }
      if (role === 'mechanic') {
        for (const field of ['notes', 'labor_hours', 'inspection', 'odometer_km', 'customer_coming',
          'notify_customer', 'hold_reason', 'quality_checked', 'actual_cost', 'actual_parts']) {
          if (req.body[field] !== undefined) {
            if (field === 'actual_cost' || field === 'actual_parts') {
              requireThat(validAmount(req.body[field]), 400, `Enter a valid ${field}.`);
            } else if (field === 'labor_hours') {
              requireThat(validAmount(req.body[field]) && Number(req.body[field]) <= 9999.99, 400, 'Enter valid labor hours.');
            } else if (field === 'odometer_km') {
              requireThat(validId(req.body[field]), 400, 'Enter a valid odometer reading.');
            } else if (['customer_coming','notify_customer','hold_reason','quality_checked'].includes(field)) {
              requireThat(typeof req.body[field] === 'boolean', 400, `Invalid ${field}.`);
            } else {
              requireThat(text(req.body[field], 2000), 400, `${field} is too long.`);
            }
            set(field, req.body[field]);
          }
        }
      }
      if (role === 'admin') {
        for (const field of ['customer_coming', 'notify_customer', 'notes', 'labor_hours',
          'inspection', 'odometer_km', 'hold_reason', 'quality_checked', 'actual_cost', 'actual_parts']) {
          if (req.body[field] !== undefined) {
            if (field === 'actual_cost' || field === 'actual_parts') {
              requireThat(validAmount(req.body[field]), 400, `Enter a valid ${field}.`);
            } else if (field === 'labor_hours') {
              requireThat(validAmount(req.body[field]) && Number(req.body[field]) <= 9999.99, 400, 'Enter valid labor hours.');
            } else if (field === 'odometer_km') {
              requireThat(validId(req.body[field]), 400, 'Enter a valid odometer reading.');
            } else if (['customer_coming','notify_customer','hold_reason','quality_checked'].includes(field)) {
              requireThat(typeof req.body[field] === 'boolean', 400, `Invalid ${field}.`);
            } else {
              requireThat(text(req.body[field], 2000), 400, `${field} is too long.`);
            }
            set(field, req.body[field]);
          }
        }
        if (req.body.cancel_request_status !== undefined) {
          requireThat(role === 'admin', 403, 'Only a dispatcher can review cancellation requests.');
          requireThat(active && current.cancel_request_status === 'requested' &&
            ['approved','denied'].includes(req.body.cancel_request_status), 409, 'There is no active cancellation request to review.');
          set('cancel_request_status', req.body.cancel_request_status);
          set('cancel_requested', false);
          if (req.body.cancel_request_status === 'approved') {
            set('status', 'cancelled');
            set('canceled_by', role);
            set('canceled_date', 'NOW()');
          }
        }
      }
    }

    if (updates.length === 0) throw Object.assign(new Error('No fields to update.'), { status: 400 });
    values.push(Number(req.params.id), current.revision);
    const query = `UPDATE appointments SET ${updates.join(', ')}, revision = revision + 1
      WHERE id = $${values.length - 1} AND revision = $${values.length} RETURNING *`;
    const { rows } = await client.query(query, values);
    if (!rows.length) throw Object.assign(new Error('The job changed. Refresh and try again.'), { status: 409 });
    await addEvent(client, rows[0].id, req.user, `Updated job #${req.params.id} (${updates.length} field(s) changed).`);
    return rows[0];
  });
  res.json({ appointment });
});

export const deleteAppointment = endpoint(async (req, res) => {
  await transaction(async (client) => {
    const current = await loadAppointment(client, req.params.id);
    requireThat(req.user.role === 'admin', 403, 'Not authorized.');
    requireThat(current.status === 'cancelled' || !openJob(current), 409,
      'Close or cancel the job before removing it.');
    await client.query('DELETE FROM appointments WHERE id = $1', [req.params.id]);
    await addEvent(client, req.params.id, req.user, `Removed appointment #${req.params.id}.`, true);
  });
  res.json({ message: 'Appointment removed.' });
});

function optionalNumber(value) {
  return value !== undefined && value !== null && value !== '';
}
