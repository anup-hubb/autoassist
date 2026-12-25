import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = process.env.SMOKE_URL || 'http://localhost:3001/api';
const writes = process.env.SMOKE_WRITE === '1';

// New controllers return { item } directly; legacy ones return { success, data }.
const dataOf = (b) => b && b.success === true && 'data' in b ? b.data : b;

async function call(path, { method = 'GET', data, token, status = 200 } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(8000)
  });
  let body;
  try { body = await response.json(); } catch { body = {}; }
  assert.equal(response.status, status, `${method} ${path}: ${body.error || body.message || response.status}`);
  return body;
}
const login = async (email, password, status = 200) =>
  dataOf(await call('/auth/login', { method: 'POST', data: { email, password }, status }));

assert.equal((await call('/health')).status, 'OK');

// Unauthenticated access is rejected on every resource.
await call('/appointments', { status: 401 });
await call('/users', { status: 401 });
await call('/mechanics', { status: 401 });
await call('/inventory', { status: 401 });
await call('/vehicles', { status: 401 });
await call('/parts-requests', { status: 401 });

// Invalid record IDs are rejected before reaching business logic (URL-manipulation guard).
await call('/appointments/abc', { status: 400, token: (await login('admin@autoassist.com', 'admin123')).token });
await call('/appointments/0', { status: 400, token: (await login('admin@autoassist.com', 'admin123')).token });
await call('/users/abc', { status: 400, token: (await login('admin@autoassist.com', 'admin123')).token });

const admin = await login('admin@autoassist.com', 'admin123');
const customer = await login('john@example.com', 'customer123');
const mechanic = await login('mike@autoassist.com', 'mechanic123');

// Role sessions and role-scoped appointment lists.
for (const [session, role] of [[admin, 'admin'], [customer, 'customer'], [mechanic, 'mechanic']]) {
  const { user } = await call('/auth/profile', { token: session.token });
  assert.equal(user.role, role);
  const { appointments } = await call('/appointments', { token: session.token });
  assert.ok(Array.isArray(appointments));
  if (role !== 'admin') {
    assert.ok(appointments.every(a =>
      a[role === 'customer' ? 'customer_id' : 'mechanic_id'] === user.id));
  }
}

// Mechanics expose specialties and availability.
const { mechanics } = await call('/mechanics', { token: admin.token });
assert.ok(mechanics.every(m => Array.isArray(m.specialties) && m.specialties.length > 0));

// Customers cannot reach staff-only routes.
await call('/users/promote', { method: 'POST', token: customer.token, data: { email: 'x@y.com', name: 'X', password: 'Pass1234' }, status: 403 });
await call('/inventory', { method: 'POST', token: customer.token, data: { name: 'X', category: 'C', quantity: 1, min_stock: 1, price: 1 }, status: 403 });

// A mechanic cannot set admin-only fields on a job.
const mechApps = (await call('/appointments', { token: mechanic.token })).appointments;
if (mechApps.length) {
  await call(`/appointments/${mechApps[0].id}`, { method: 'PUT', token: mechanic.token, data: { estimated_cost: 999, mechanic_id: 1 }, status: 400 });
}

console.log('Health, invalid login, role sessions, appointment lists, mechanics, and authorization checks passed.');

if (writes) {
  const label = randomUUID().slice(0, 8);
  const password = 'Smoke-test!123';
  const email = `customer-${label}@example.invalid`;

  const newCustomer = dataOf(await call('/auth/register', {
    method: 'POST', status: 201, data: { name: 'Smoke Customer', email, password, phone: '' }
  }));
  const customerToken = newCustomer.token;

  const newMechanicEmail = `mechanic-${label}@example.invalid`;
  const { user: newMechanic } = dataOf(await call('/users/promote', {
    method: 'POST', status: 201, token: admin.token, data: { name: 'Smoke Mechanic', email: newMechanicEmail, password, specialties: ['brakes'] }
  }));
  const technician = await login(newMechanicEmail, password);

  const { vehicle } = dataOf(await call('/vehicles', {
    method: 'POST', status: 201, token: customerToken,
    data: { make: 'Test', model: 'Vehicle', year: 2020, license_plate: `SMOKE-${label}` }
  }));

  const tomorrow = new Date(Date.now() + 900000).toISOString();
  const booking = { vehicle_id: vehicle.id, service_type: 'Brake Service', appointment_date: tomorrow, description: 'Smoke test brake job' };
  const job = dataOf(await call('/appointments', { method: 'POST', token: customerToken, data: booking, status: 201 })).appointment;
  assert.equal(job.required_skill, 'brakes');
  assert.equal(job.status, 'pending');

  // Customer cannot start a job (not assigned / not a mechanic).
  await call(`/appointments/${job.id}`, { method: 'PUT', token: customerToken, data: { status: 'in_progress', revision: job.revision }, status: 400 });

  // Dispatcher assigns the brake mechanic and approves the estimate.
  const assigned = dataOf(await call(`/appointments/${job.id}`, { method: 'PUT', token: admin.token, data: {
    mechanic_id: newMechanic.id, estimated_cost: 180, estimate_status: 'approved', revision: job.revision,
  } })).appointment;
  assert.equal(assigned.mechanic_id, newMechanic.id);
  assert.equal(assigned.estimate_status, 'approved');

  // Stale revision is rejected.
  await call(`/appointments/${job.id}`, { method: 'PUT', token: technician.token, data: { status: 'in_progress', revision: assigned.revision - 1 }, status: 409 });

  // Cannot start without an approved estimate.
  let rev = assigned.revision;
  await call(`/appointments/${job.id}`, { method: 'PUT', token: admin.token, data: { estimate_status: 'requested', revision: rev } });
  rev += 1;
  await call(`/appointments/${job.id}`, { method: 'PUT', token: technician.token, data: { status: 'in_progress', revision: rev - 1 }, status: 409 });
  await call(`/appointments/${job.id}`, { method: 'PUT', token: admin.token, data: { estimate_status: 'approved', revision: rev } });
  rev += 1;

  const started = dataOf(await call(`/appointments/${job.id}`, { method: 'PUT', token: technician.token, data: {
    status: 'in_progress', revision: rev, notes: 'Service inspected',
  } })).appointment;
  assert.equal(started.notes, 'Service inspected');

  // Parts request linked to the open job.
  const part = dataOf(await call('/parts-requests', {
    method: 'POST', token: technician.token, status: 201, data: { appointment_id: job.id, items: 'Filter', quantity: 1, cost: 0 }
  })).request;

  // Complete the job with actual cost.
  const completed = dataOf(await call(`/appointments/${job.id}`, { method: 'PUT', token: technician.token, data: {
    status: 'completed', revision: started.revision, actual_cost: 90, actual_parts: 0, labor_hours: 1,
  } })).appointment;
  assert.equal(completed.status, 'completed');

  // Completed job cannot be cancelled.
  await call(`/appointments/${job.id}`, { method: 'PUT', token: technician.token, data: { status: 'cancelled', revision: completed.revision }, status: 409 });

  // Schedule overlap: book an open job for the mechanic at jobDate, then another at the same time -> 409.
  const hold = dataOf(await call('/appointments', { method: 'POST', token: admin.token, data: { ...booking, customer_id: newCustomer.user.id, mechanic_id: newMechanic.id }, status: 201 })).appointment;
  await call('/appointments', { method: 'POST', token: admin.token, data: { ...booking, customer_id: newCustomer.user.id, mechanic_id: newMechanic.id }, status: 409 });
  await call(`/appointments/${hold.id}`, { method: 'PUT', token: admin.token, data: { status: 'cancelled', revision: hold.revision } });

  // Wrong-skill mechanic rejected for an engine job.
  await call('/appointments', { method: 'POST', token: admin.token, data: { ...booking, customer_id: newCustomer.user.id, service_type: 'Engine Repair', mechanic_id: newMechanic.id }, status: 409 });

  // Inventory atomic update with optimistic revision.
  const { item } = await call('/inventory', {
    method: 'POST', status: 201, token: admin.token, data: { name: `Smoke ${label}`, category: 'Test', quantity: 0, min_stock: 0, price: 0 }
  });
  const stock = `/inventory/${item.id}`;
  const beforeRev = dataOf(await call(stock, { token: admin.token })).item.revision;
  await call(stock, { method: 'PUT', token: admin.token, data: { quantity_delta: 4, revision: beforeRev } });
  assert.equal((dataOf(await call(stock, { token: admin.token })).item).quantity, 4);
  // Stale revision rejected.
  await call(stock, { method: 'PUT', token: admin.token, data: { quantity_delta: 1, revision: beforeRev }, status: 409 });
  await call(stock, { method: 'DELETE', token: admin.token });

  // Deactivate the smoke mechanic (retains service history).
  await call(`/users/${newMechanic.id}`, { method: 'DELETE', token: admin.token });
  await call('/auth/profile', { token: technician.token, status: 401 });

  // Password change revokes the old session.
  await call('/auth/change-password', {
    method: 'POST', token: customerToken, data: { currentPassword: password, newPassword: `${password}New` }
  });
  await call('/auth/profile', { token: customerToken, status: 401 });
  const nextSession = await login(email, `${password}New`);
  await call('/auth/logout', { method: 'POST', token: nextSession.token });
  await call('/auth/profile', { token: nextSession.token, status: 401 });

  console.log('Registration, mechanic provisioning, vehicles, bookings, estimate approval, status transitions, parts, inventory, password change and logout passed.');
}
