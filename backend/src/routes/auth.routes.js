import express from 'express';
import { register, login, getProfile, logout, changePassword } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { validateRequest } from '../utils/validation.js';

const router = express.Router();

router.post('/register', validateRequest('register'), register);
router.post('/login', validateRequest('login'), login);
router.get('/profile', authenticate, getProfile);
router.post('/logout', authenticate, logout);
router.post('/change-password', authenticate, validateRequest('changePassword'), changePassword);

export default router;
