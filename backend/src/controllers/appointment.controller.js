import pool from '../config/database.js';
import { successResponse, errorResponse } from '../utils/responseFormatter.js';

const transitions = {
  pending: ['in_progress', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed: [],
  cancelled: []
};
const validCost = value => value === null || (['number', 'string'].includes(typeof value) &&
  value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 99999999.99);
const validId = value => /^\d+$/.test(String(value)) && Number(value) > 0 && Number(value) <= 2147483647;
const futureDate = value => typeof value === 'string' && Date.parse(value) > Date.now();

export const getAllAppointments = async (req, res) => {
  try {
    const { status } = req.query;
    const { role: userRole, id: userId } = req.user;
    let query = `
      SELECT 
        a.*,
        u.name as customer_name,
        u.email as customer_email,
        u.phone as customer_phone,
        m.name as mechanic_name,
        v.make, v.model, v.year, v.license_plate
      FROM appointments a
      LEFT JOIN users u ON a.customer_id = u.id
      LEFT JOIN users m ON a.mechanic_id = m.id
      LEFT JOIN vehicles v ON a.vehicle_id = v.id
      WHERE 1=1
    `;
    const params = [];
    let paramCount = 1;

    // Role-based filtering
    if (userRole === 'customer') {
      query += ` AND a.customer_id = $${paramCount}`;
      params.push(userId);
      paramCount++;
    } else if (userRole === 'mechanic') {
      query += ` AND a.mechanic_id = $${paramCount}`;
      params.push(userId);
      paramCount++;
    }

    if (status) {
      query += ` AND a.status = $${paramCount}`;
      params.push(status);
      paramCount++;
    }

    query += ' ORDER BY a.appointment_date DESC';

    const result = await pool.query(query, params);
    successResponse(res, { appointments: result.rows });
  } catch (error) {
    console.error('Get appointments error:', error);
    errorResponse(res, 'Failed to fetch appointments', 500);
  }
};

export const getAppointmentById = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `SELECT 
        a.*,
        u.name as customer_name,
        u.email as customer_email,
        u.phone as customer_phone,
        m.name as mechanic_name,
        v.make, v.model, v.year, v.license_plate
      FROM appointments a
      LEFT JOIN users u ON a.customer_id = u.id
      LEFT JOIN users m ON a.mechanic_id = m.id
      LEFT JOIN vehicles v ON a.vehicle_id = v.id
      WHERE a.id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return errorResponse(res, 'Appointment not found', 404);
    }

    const appointment = result.rows[0];

    // Authorization: customer can only see their own appointments, 
    // mechanic can only see their assigned appointments,
    // admin can see all
    if (req.user.role === 'customer' && appointment.customer_id !== req.user.id) {
      return errorResponse(res, 'Not authorized to view this appointment', 403);
    }
    if (req.user.role === 'mechanic' && appointment.mechanic_id !== req.user.id) {
      return errorResponse(res, 'Not authorized to view this appointment', 403);
    }

    successResponse(res, { appointment });
  } catch (error) {
    console.error('Get appointment error:', error);
    errorResponse(res, 'Failed to fetch appointment', 500);
  }
};

export const createAppointment = async (req, res) => {
  try {
    const {
      vehicle_id,
      service_type,
      description,
      appointment_date,
      estimated_cost,
      mechanic_id,
      customer_id
    } = req.body;

    if (!['admin', 'customer'].includes(req.user.role)) {
      return errorResponse(res, 'Only customers or administrators can book a service', 403);
    }
    const admin = req.user.role === 'admin';
    const creatorCustomerId = admin ? customer_id : req.user.id;
    const estimate = estimated_cost === '' ? null : estimated_cost ?? null;
    if (!validId(vehicle_id) || !validId(creatorCustomerId) || typeof service_type !== 'string' ||
        !service_type.trim() || service_type.length > 255 || !futureDate(appointment_date) ||
        (description != null && (typeof description !== 'string' || description.length > 2000)) ||
        (admin && (!validCost(estimate) ||
          (mechanic_id && !validId(mechanic_id))))) {
      return errorResponse(res, 'Choose a customer vehicle, service and future date, and check the cost.', 400);
    }

    const result = await pool.query(
      `INSERT INTO appointments 
       (customer_id, vehicle_id, service_type, description, appointment_date, estimated_cost, mechanic_id, status, created_at)
       SELECT $1, v.id, $3, $4, $5, $6, $7, 'pending', NOW()
       FROM vehicles v
       WHERE v.id = $2 AND v.owner_id = $1
         AND ($7::integer IS NULL OR EXISTS (SELECT 1 FROM users WHERE id = $7 AND role = 'mechanic'))
       RETURNING *`,
      [
        creatorCustomerId,
        vehicle_id,
        service_type.trim(),
        description || null,
        appointment_date,
        admin ? estimate : null,
        admin ? (mechanic_id || null) : null
      ]
    );

    if (!result.rows.length) return errorResponse(res, 'Vehicle does not belong to this customer or mechanic is unavailable', 400);
    successResponse(res, { appointment: result.rows[0] }, 201);
  } catch (error) {
    console.error('Create appointment error:', error);
    errorResponse(res, 'Failed to create appointment', 500);
  }
};

export const updateAppointment = async (req, res) => {
  try {
    const { id } = req.params;
    if (!validId(id)) return errorResponse(res, 'Invalid appointment ID', 400);
    const {
      service_type,
      description,
      appointment_date,
      estimated_cost,
      actual_cost,
      mechanic_id,
      status: rawStatus,
      request_cancel,
      cancel_reason,
      cancel_request_status,
      mechanic_change_reason,
      notify_customer,
      customer_coming,
      notes,
      labor_hours
    } = req.body ?? {};

    const existing = await pool.query('SELECT *, xmin::text AS version FROM appointments WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return errorResponse(res, 'Appointment not found', 404);
    }

    const appointment = existing.rows[0];
    const role = req.user.role;
    if (role === 'customer' && appointment.customer_id !== req.user.id) {
      return errorResponse(res, 'Not authorized', 403);
    }
    if (role === 'mechanic' && appointment.mechanic_id !== req.user.id) {
      return errorResponse(res, 'Not authorized', 403);
    }

    const updates = [];
    const values = [];
    const set = (column, value) => {
      values.push(value);
      updates.push(`${column} = $${values.length}`);
    };
    const active = transitions[appointment.status]?.length > 0;
    const canSchedule = active && (role !== 'customer' || appointment.status === 'pending');
    let status = typeof rawStatus === 'string' ? rawStatus.toLowerCase().replace(/[ -]/g, '_') : rawStatus;

    if (role === 'customer' && Object.keys(req.body).some(key =>
      !['appointment_date', 'request_cancel', 'cancel_reason'].includes(key))) {
      return errorResponse(res, 'Customers can reschedule or request cancellation only', 403);
    }
    if ([cancel_reason, mechanic_change_reason, description, notes].some(value =>
      value != null && (typeof value !== 'string' || value.length > 2000))) {
      return errorResponse(res, 'Notes or reasons are too long or invalid', 400);
    }
    if (request_cancel === true) {
      if (role !== 'customer' || !active || appointment.cancel_request_status === 'requested') {
        return errorResponse(res, 'Cancellation cannot be requested for this appointment', 409);
      }
      set('cancel_requested', true);
      set('cancel_request_reason', cancel_reason || null);
      set('cancel_requested_by', req.user.id);
      set('cancel_request_status', 'requested');
    }
    if (cancel_request_status !== undefined) {
      if (role !== 'admin') return errorResponse(res, 'Only an administrator can review requests', 403);
      if (!active || appointment.cancel_request_status !== 'requested' ||
          !['approved', 'denied'].includes(cancel_request_status)) {
        return errorResponse(res, 'There is no active cancellation request to review', 409);
      }
      set('cancel_request_status', cancel_request_status);
      set('cancel_requested', false);
      if (cancel_request_status === 'approved') status = 'cancelled';
    }
    if (appointment_date !== undefined) {
      if (!canSchedule || !futureDate(appointment_date)) {
        return errorResponse(res, 'Choose a future date for an appointment that can be rescheduled', 400);
      }
      set('appointment_date', appointment_date);
    }
    if (role === 'admin' && service_type !== undefined) {
      if (typeof service_type !== 'string' || !service_type.trim() || service_type.length > 255) {
        return errorResponse(res, 'Enter a valid service name', 400);
      }
      set('service_type', service_type.trim());
    }
    if (role === 'admin' && description !== undefined) set('description', description);
    for (const [field, amount] of Object.entries({ estimated_cost, actual_cost })) {
      if (amount === undefined || (field === 'estimated_cost' && role !== 'admin')) continue;
      if (!validCost(amount)) return errorResponse(res, 'Enter a valid non-negative cost', 400);
      set(field, amount);
    }
    if (notes !== undefined) set('notes', notes);
    if (labor_hours !== undefined) {
      if (!validCost(labor_hours) || Number(labor_hours) > 9999.99) {
        return errorResponse(res, 'Enter a valid number of labor hours', 400);
      }
      set('labor_hours', labor_hours);
    }
    if (typeof customer_coming === 'boolean') set('customer_coming', customer_coming);
    if (mechanic_id !== undefined && Number(mechanic_id) !== Number(appointment.mechanic_id)) {
      if (!active || (mechanic_id === null && role !== 'admin')) {
        return errorResponse(res, 'This appointment cannot be reassigned', 409);
      }
      if (mechanic_id !== null && (!validId(mechanic_id) ||
          !(await pool.query("SELECT 1 FROM users WHERE id = $1 AND role = 'mechanic'", [mechanic_id])).rowCount)) {
        return errorResponse(res, 'Choose an available mechanic', 400);
      }
      set('mechanic_id', mechanic_id);
      set('mechanic_change_reason', mechanic_change_reason || null);
      set('mechanic_changed_by', role);
      updates.push('mechanic_changed_date = NOW()');
    }
    if (status !== undefined && status !== appointment.status) {
      if (!transitions[appointment.status]?.includes(status)) {
        return errorResponse(res, 'This appointment cannot move to the selected status', 409);
      }
      set('status', status);
      if (status === 'cancelled') {
        set('cancel_reason', cancel_reason || appointment.cancel_request_reason || null);
        set('canceled_by', role);
        updates.push('canceled_date = NOW()');
        if (appointment.cancel_requested && cancel_request_status === undefined) {
          set('cancel_requested', false);
          set('cancel_request_status', 'approved');
        }
      }
    }
    if (typeof notify_customer === 'boolean') set('notify_customer', notify_customer);

    if (updates.length === 0) {
      return errorResponse(res, 'No fields to update', 400);
    }

    values.push(id, appointment.version);
    const query = `UPDATE appointments SET ${updates.join(', ')} WHERE id = $${values.length - 1}
      AND xmin::text = $${values.length} RETURNING *`;
    const result = await pool.query(query, values);
    if (!result.rows.length) return errorResponse(res, 'Appointment changed. Refresh and try again.', 409);

    successResponse(res, { appointment: result.rows[0] });
  } catch (error) {
    console.error('Update appointment error:', error);
    errorResponse(res, 'Failed to update appointment', 500);
  }
};

export const deleteAppointment = async (req, res) => {
  try {
    const { id } = req.params;

    const existing = await pool.query('SELECT * FROM appointments WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return errorResponse(res, 'Appointment not found', 404);
    }

    if (req.user.role !== 'admin') {
      return errorResponse(res, 'Not authorized', 403);
    }

    await pool.query('DELETE FROM appointments WHERE id = $1', [id]);
    successResponse(res, { message: 'Appointment deleted successfully' });
  } catch (error) {
    console.error('Delete appointment error:', error);
    errorResponse(res, 'Failed to delete appointment', 500);
  }
};

