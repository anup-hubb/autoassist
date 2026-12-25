import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = process.env.SMOKE_URL || 'http://localhost:3001/api';
const writes = process.env.SMOKE_WRITE === '1';

async function call(path, { method = 'GET', data, token, status = 200 } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(5000)
  });
  const body = await response.json();
  assert.equal(response.status, status, `${method} ${path}: ${body.error || body.message || response.status}`);
  return body.success === true ? body.data : body;
}

const login = (email, password, status = 200) =>
  call('/auth/login', { method: 'POST', data: { email, password }, status });

assert.equal((await call('/health')).status, 'OK');
await call('/appointments', { status: 401 });
await login('john@example.com', 'incorrect-test-password', 401);
const admin = await login('admin@autoassist.com', 'admin123');
const customer = await login('john@example.com', 'customer123');
const mechanic = await login('mike@autoassist.com', 'mechanic123');

for (const [session, role] of [[admin, 'admin'], [customer, 'customer'], [mechanic, 'mechanic']]) {
  const { user } = await call('/auth/profile', { token: session.token });
  assert.equal(user.role, role);
  const { appointments } = await call('/appointments', { token: session.token });
  assert.ok(Array.isArray(appointments));
  if (role !== 'admin') {
    assert.ok(appointments.every(appointment =>
      appointment[role === 'customer' ? 'customer_id' : 'mechanic_id'] === user.id));
  }
}
await call('/parts-requests', { token: customer.token, status: 403 });
assert.ok(Array.isArray((await call('/inventory?lowStock=true', { token: admin.token })).inventory));
console.log('Health, invalid login, all role sessions, profile, appointment lists, and inventory passed.');

if (writes) {
  const label = randomUUID().slice(0, 8);
  const password = 'Smoke-test!123';
  const email = `customer-${label}@example.invalid`;
  const newCustomer = await call('/auth/register', {
    method: 'POST', status: 201, data: { name: 'Smoke Customer', email, password, phone: '' }
  });
  const customerToken = newCustomer.token;
  const newMechanicEmail = `mechanic-${label}@example.invalid`;
  const workshop = admin.token;
  const { user: newMechanic } = await call('/users/promote', {
    method: 'POST', status: 201, token: workshop, data: { name: 'Smoke Mechanic', email: newMechanicEmail, password }
  });
  const technician = (await login(newMechanicEmail, password)).token;
  const { vehicle } = await call('/vehicles', {
    method: 'POST', status: 201, token: customerToken,
    data: { make: 'Test', model: 'Vehicle', year: 2020, license_plate: `SMOKE-${label}` }
  });
  const booking = { vehicle_id: vehicle.id, service_type: 'Smoke service', appointment_date: new Date(Date.now() + 3600000).toISOString() };
  await call('/appointments', { method: 'POST', token: customer.token, data: booking, status: 400 });
  const { appointment } = await call('/appointments', { method: 'POST', token: customerToken, data: booking, status: 201 });
  const job = `/appointments/${appointment.id}`;
  await call(`/vehicles/${vehicle.id}`, { method: 'DELETE', token: customerToken, status: 409 });
  await call(job, { method: 'PUT', token: customerToken, data: { actual_cost: 25 }, status: 403 });
  await call(job, { method: 'PUT', token: customerToken, data: { request_cancel: true, cancel_reason: 'Smoke request' } });
  await call(job, { method: 'PUT', token: workshop, data: { cancel_request_status: 'denied', mechanic_id: newMechanic.id, estimated_cost: 0 } });
  const { appointment: started } = await call(job, { method: 'PUT', token: technician, data: { status: 'in_progress', notes: 'Service inspected' } });
  assert.equal(started.notes, 'Service inspected');
  assert.equal(Number(started.estimated_cost), 0);
  const { request } = await call('/parts-requests', {
    method: 'POST', token: technician, status: 201, data: { appointment_id: appointment.id, items: 'Filter', quantity: 1, cost: 0 }
  });
  const part = `/parts-requests/${request.id}`;
  await call(part, { method: 'PUT', token: workshop, data: { status: 'ordered' } });
  const { request: received } = await call(part, { method: 'PUT', token: technician, data: { status: 'received' } });
  assert.equal(received.status, 'received');
  await call(job, { method: 'PUT', token: technician, data: { status: 'completed', actual_cost: 0 } });
  await call(job, { method: 'PUT', token: workshop, data: { status: 'cancelled' }, status: 409 });
  const { appointment: toCancel } = await call('/appointments', {
    method: 'POST', token: workshop, status: 201, data: { ...booking, customer_id: newCustomer.user.id }
  });
  await call(`/appointments/${toCancel.id}`, { method: 'PUT', token: customerToken, data: { request_cancel: true } });
  const { appointment: canceled } = await call(`/appointments/${toCancel.id}`, {
    method: 'PUT', token: workshop, data: { cancel_request_status: 'approved' }
  });
  assert.equal(canceled.status, 'cancelled');
  const { item } = await call('/inventory', {
    method: 'POST', status: 201, token: workshop, data: { name: `Smoke ${label}`, category: 'Test', quantity: 0, min_stock: 0, price: 0 }
  });
  const stock = `/inventory/${item.id}`;
  await Promise.all([1, 3].map(quantity_delta => call(stock, { method: 'PUT', token: workshop, data: { quantity_delta } })));
  assert.equal((await call(stock, { token: workshop })).item.quantity, 4);
  await call(stock, { method: 'DELETE', token: workshop });
  await call(`/users/${newMechanic.id}`, { method: 'DELETE', token: workshop });
  await call('/auth/profile', { token: technician, status: 401 });
  await call('/auth/change-password', {
    method: 'POST', token: customerToken, data: { currentPassword: password, newPassword: `${password}New` }
  });
  await call('/auth/profile', { token: customerToken, status: 401 });
  const nextSession = await login(email, `${password}New`);
  await call('/auth/logout', { method: 'POST', token: nextSession.token });
  await call('/auth/profile', { token: nextSession.token, status: 401 });
  console.log('Registration, mechanic provisioning, vehicles, bookings, status transitions, cancellation review, parts, atomic stock updates, password change and logout passed.');
}
