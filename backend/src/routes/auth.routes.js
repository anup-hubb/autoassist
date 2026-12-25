import express from 'express';
import { register, login, getProfile, logout, changePassword } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { validateRequest } from '../utils/validation.js';
import { readSession } from '../utils/session.js';

const router = express.Router();
router.use((req, res, next) => {
  if (Object.keys(req.query).length) return res.status(400).json({ error: 'Unexpected query parameters.' });
  next();
});

router.post('/register', validateRequest('register'), register);
router.post('/login', validateRequest('login'), login);
router.get('/profile', authenticate, getProfile);
router.get('/session', (req, res, next) => {
  if (!readSession(req)) return res.json({ user: null });
  next();
}, authenticate, getProfile);
router.post('/logout', authenticate, logout);
router.post('/change-password', authenticate, validateRequest('changePassword'), changePassword);

export default router;
