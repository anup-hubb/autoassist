import { only, requireThat, text } from './http.js';

export const validName = value => text(value, 100) && value.trim().length >= 2;
export const validEmail = value => text(value, 255) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
export const validPhone = value => value == null ||
  (typeof value === 'string' && /^[\d\-+()\s]{0,20}$/.test(value));
export const validPassword = value => typeof value === 'string' && value.length >= 8 && Buffer.byteLength(value) <= 72;

const rules = {
  register: ['email', 'password', 'name', 'phone', 'role'],
  login: ['email', 'password'],
  changePassword: ['currentPassword', 'newPassword'],
};

export const validateRequest = action => (req, res, next) => {
  const body = req.body;
  only(body, rules[action]);
  if (action === 'changePassword') {
    requireThat(text(body.currentPassword) && Buffer.byteLength(body.currentPassword) <= 72 &&
      validPassword(body.newPassword), 400, 'Enter the current password and a new password of 8 characters to 72 bytes.');
    requireThat(body.currentPassword !== body.newPassword, 400, 'Choose a different new password.');
  } else {
    requireThat(validEmail(body.email), 400, 'Enter a valid email address.');
    body.email = body.email.trim();
    if (action === 'register') {
      requireThat(validName(body.name) && validPhone(body.phone), 400, 'Enter a name and a valid optional phone number.');
      requireThat(validPassword(body.password), 400, 'Passwords need at least 8 characters and at most 72 bytes.');
      body.name = body.name.trim();
      requireThat(body.role === undefined || ['customer', 'mechanic'].includes(body.role), 400, 'Invalid role.');
    } else {
      requireThat(typeof body.password === 'string' && body.password.length && Buffer.byteLength(body.password) <= 72,
        400, 'Enter a valid password.');
    }
  }
  next();
};
