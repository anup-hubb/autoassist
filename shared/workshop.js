// Workshop service categories describe dispatch skills. They do not confer certification.
export const specialties = {
  general: 'General maintenance',
  brakes: 'Brake systems',
  engine: 'Engine repair',
  diagnostics: 'Diagnostics & performance',
  electrical: 'Electrical & electronics',
  transmission: 'Transmission & drivetrain',
  chassis: 'Tires, steering & suspension',
  climate: 'Heating & air conditioning',
  diesel: 'Diesel engines',
  hybrid: 'Hybrid & electric vehicles',
  body: 'Body & collision repair',
};

// These are planning defaults; the dispatcher can adjust the reserved time.
export const services = [
  ['General Inspection', 'general', 60],
  ['Oil Change', 'general', 30],
  ['Scheduled Maintenance', 'general', 90],
  ['Brake Inspection', 'brakes', 45],
  ['Brake Service', 'brakes', 90],
  ['Tire Replacement', 'chassis', 60],
  ['Wheel Alignment', 'chassis', 60],
  ['Steering & Suspension', 'chassis', 90],
  ['Engine Repair', 'engine', 180],
  ['Engine Tune-up', 'engine', 90],
  ['Check Engine Diagnostics', 'diagnostics', 60],
  ['Battery & Electrical', 'electrical', 60],
  ['Transmission Service', 'transmission', 120],
  ['Heating & AC Service', 'climate', 90],
  ['Diesel Service', 'diesel', 120],
  ['Hybrid & EV Service', 'hybrid', 120],
  ['Body & Collision Assessment', 'body', 60],
].map(([name, skill, minutes]) => ({ name, skill, minutes }));

export function servicePlan(name) {
  return services.find(item => item.name.toLowerCase() === name.trim().toLowerCase())
    ?? { name: name.trim(), skill: 'general', minutes: 60 };
}

export const states = {
  pending: 'Pending', in_progress: 'In progress', completed: 'Completed', cancelled: 'Canceled',
};
export const isOpen = job => job.status === 'pending' || job.status === 'in_progress';
export const authorized = job => ['approved', 'no_charge'].includes(job.estimate_status);
export const hasCancellation = job => job.cancel_request_status === 'requested';
export const isOpenPart = part => ['pending', 'ordered'].includes(part.status);
export const validId = value => ['string', 'number'].includes(typeof value) &&
  /^[1-9]\d{0,9}$/.test(String(value)) && Number(value) <= 2147483647;
export const validAmount = value => ['string', 'number'].includes(typeof value) &&
  /^\d{1,8}(\.\d{1,2})?$/.test(String(value));
export const cents = value => Math.round(Number(value) * 100);
export const validDuration = value => Number.isInteger(value) && value >= 15 && value <= 480 && value % 15 === 0;

export function overlaps(job, start, minutes) {
  const a = Date.parse(job.appointment_date);
  const b = Date.parse(start);
  return isOpen(job) && b < a + job.duration_minutes * 60000 && a < b + minutes * 60000;
}
