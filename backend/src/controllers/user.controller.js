import bcrypt from 'bcryptjs';
import pool from '../config/database.js';
import { endpoint, only, requireThat, transaction } from '../utils/http.js';
import { validEmail, validName, validPassword, validPhone } from '../utils/validation.js';
import { specialties, validId } from '../../../shared/workshop.js';

const columns = 'id, email, name, role, phone, registration_status, created_at';
const staffColumns = `${columns}, specialties, accepting_jobs, disabled_at`;

function checkSkills(skills) {
  requireThat(Array.isArray(skills) && skills.length > 0 && skills.length <= Object.keys(specialties).length &&
    skills.every(skill => typeof skill === 'string' && Object.hasOwn(specialties, skill)) &&
    new Set(skills).size === skills.length, 400, 'Select at least one valid mechanic specialty.');
}

export const getAllUsers = endpoint(async (req, res) => {
  const { rows } = await pool.query(`SELECT ${columns} FROM users
    WHERE ($1::text IS NULL OR role = $1) AND disabled_at IS NULL ORDER BY name, id`, [req.query.role]);
  res.json({ users: rows });
});

function checkProfile(req) {
  requireThat(req.user.role === 'admin' || req.user.id === Number(req.params.id), 403, 'Access denied.');
}

export const getUserById = endpoint(async (req, res) => {
  checkProfile(req);
  const { rows } = await pool.query(`SELECT ${columns} FROM users WHERE id = $1`, [req.params.id]);
  requireThat(rows.length, 404, 'Account not found.');
  res.json({ user: rows[0] });
});

export const updateUser = endpoint(async (req, res) => {
  checkProfile(req);
  const admin = req.user.role === 'admin';
  const staffFields = ['email', 'specialties', 'accepting_jobs', 'reactivate'];
  only(req.body, ['name', 'phone', ...(admin ? staffFields : [])], 403);
  const { name, email, phone, specialties: skills, accepting_jobs, reactivate } = req.body;
  requireThat(Object.keys(req.body).length && (name === undefined || validName(name)) &&
    (email === undefined || validEmail(email)) && validPhone(phone) &&
    (accepting_jobs === undefined || typeof accepting_jobs === 'boolean') &&
    (reactivate === undefined || reactivate === true), 400, 'Check the account details.');
  if (skills !== undefined) checkSkills(skills);
  const user = await transaction(async client => {
    const { rows: [account] } = await client.query(`SELECT ${staffColumns} FROM users WHERE id = $1 FOR UPDATE`, [req.params.id]);
    requireThat(account, 404, 'Account not found.');
    if (staffFields.some(key => Object.hasOwn(req.body, key))) {
      requireThat(account.role === 'mechanic', 403, 'These settings apply only to mechanic accounts.');
    }
    requireThat(!account.disabled_at || reactivate, 409, 'Restore this mechanic before editing their details.');
    if (skills) {
      const jobs = await client.query(`SELECT id FROM appointments WHERE mechanic_id = $1
        AND status IN ('pending', 'in_progress') AND NOT (required_skill = ANY($2::text[])) LIMIT 1`, [account.id, skills]);
      requireThat(!jobs.rowCount, 409, `Reassign job #${jobs.rows[0]?.id} before removing its required skill.`);
    }
    const address = email?.trim().toLowerCase() ?? account.email;
    const emailChanged = address !== account.email;
    if (emailChanged) {
      const duplicate = await client.query('SELECT 1 FROM users WHERE lower(email) = $1 AND id <> $2', [address, account.id]);
      requireThat(!duplicate.rowCount, 409, 'Email is already in use.');
    }
    const result = await client.query(`UPDATE users SET name=$2, email=$3, phone=$4, specialties=$5, accepting_jobs=$6,
        disabled_at = NULL, password_version = password_version + ${emailChanged ? 1 : 0}
      WHERE id=$1 RETURNING ${staffColumns}`, [
      account.id, name?.trim() ?? account.name, address, phone === undefined ? account.phone : phone?.trim() || null,
      skills ?? account.specialties, accepting_jobs ?? account.accepting_jobs,
    ]);
    return result.rows[0];
  });
  res.json({ user });
});

export const getPendingMechanicRegistrations = endpoint(async (req, res) => {
  const { rows } = await pool.query(`SELECT id, email, name, phone, specialties, created_at
    FROM users WHERE role='mechanic' AND registration_status='pending'
    ORDER BY created_at ASC`);
  res.json({ registrations: rows });
});

export const reviewMechanicRegistration = endpoint(async (req, res) => {
  only(req.body, ['action']);
  const { id } = req.params;
  const { action } = req.body;
  if (!['approve', 'reject'].includes(action)) {
    throw Object.assign(new Error('Action must be approve or reject.'), { status: 400 });
  }

  const status = action === 'approve' ? 'approved' : 'rejected';

  const mechanic = await transaction(async (client) => {
    const { rows } = await client.query(`SELECT id, name, email, registration_status FROM users
      WHERE id=$1 AND role='mechanic' AND registration_status='pending' FOR UPDATE`, [id]);
    if (!rows.length) throw Object.assign(new Error('Pending mechanic registration not found.'), { status: 404 });

    const { rows: updated } = await client.query(`UPDATE users SET registration_status=$2::text,
      accepting_jobs = CASE WHEN $2::text='approved' THEN TRUE ELSE FALSE END,
      password_version = password_version + 1
      WHERE id=$1 RETURNING id, email, name, role, phone, registration_status, accepting_jobs`, [id, status]);
    return updated[0];
  });

  res.json({ message: `Mechanic registration ${action}d.`, mechanic });
});

// Preserve the mechanic's identity on closed work orders and revoke every outstanding session.
export const deleteUser = endpoint(async (req, res) => {
  await transaction(async client => {
    const { id } = req.params;
    const mechanic = await client.query(`SELECT id FROM users WHERE id=$1 AND role='mechanic'
      AND disabled_at IS NULL FOR UPDATE`, [id]);
    requireThat(mechanic.rowCount, 404, 'Active mechanic not found.');
    const open = await client.query(`SELECT 1 FROM appointments WHERE mechanic_id=$1
      AND status IN ('pending','in_progress') LIMIT 1`, [id]);
    requireThat(!open.rowCount, 409, 'Reassign or close this mechanic’s open jobs first.');
    await client.query(`UPDATE users SET disabled_at=NOW(), accepting_jobs=FALSE,
      password_version=password_version+1 WHERE id=$1`, [id]);
  });
  res.json({ message: 'Mechanic deactivated. Service history retained.' });
});

export const promoteToMechanic = endpoint(async (req, res) => {
  only(req.body, ['email', 'name', 'phone', 'password', 'specialties', 'customer_id']);
  const { email, name, phone, password, specialties: skills = ['general'], customer_id } = req.body;
  requireThat(validEmail(email) && validName(name) && validPhone(phone), 400, 'Enter a valid name, email and optional phone.');
  requireThat(validPassword(password), 400, 'Set an initial password of at least 8 characters and at most 72 bytes.');
  if (customer_id !== undefined) requireThat(validId(customer_id), 400, 'Choose a valid customer.');
  checkSkills(skills);
  const address = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await transaction(async client => {
    const existing = await client.query('SELECT id, role FROM users WHERE lower(email) = $1 FOR UPDATE', [address]);
    const values = [address, passwordHash, name.trim(), phone?.trim() || null, skills];
    if (customer_id !== undefined) {
      // An email match alone must never give an existing session staff permissions.
      requireThat(existing.rowCount === 1 && existing.rows[0].role === 'customer' &&
        existing.rows[0].id === Number(customer_id), 409, 'The selected customer account has changed.');
      const linked = await client.query(`SELECT 1 FROM vehicles WHERE owner_id=$1
        UNION ALL SELECT 1 FROM appointments WHERE customer_id=$1 LIMIT 1`, [customer_id]);
      requireThat(!linked.rowCount, 409, 'This customer has vehicle or service history. Use a separate work email.');
      const { rows } = await client.query(`UPDATE users SET role='mechanic', email=$1, password=$2, name=$3, phone=$4,
        specialties=$5, password_version=password_version+1 WHERE id=$6 RETURNING ${staffColumns}`, [...values, customer_id]);
      return rows[0];
    }
    requireThat(!existing.rowCount, 409, 'Email already registered. Choose a separate work email or explicitly select an eligible customer.');
    const { rows } = await client.query(`INSERT INTO users (email,password,name,phone,specialties,role)
      VALUES ($1,$2,$3,$4,$5,'mechanic') RETURNING ${staffColumns}`, values);
    return rows[0];
  });
  res.status(201).json({ user });
});
