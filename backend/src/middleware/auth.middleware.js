import jwt from 'jsonwebtoken';
import pool from '../config/database.js';
import { sessionFingerprint } from '../utils/tokenBlacklist.js';
import { readSession } from '../utils/session.js';
import { validId } from '../../../shared/workshop.js';

export const authenticate = async (req, res, next) => {
  try {
    const token = readSession(req);

    if (!token) {
      return res.status(401).json({ 
        status: 'error',
        message: 'No token provided',
        timestamp: new Date().toISOString()
      });
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      console.error('JWT_SECRET is not set. Authentication cannot proceed.');
      return res.status(500).json({ 
        status: 'error',
        message: 'Server configuration error',
        timestamp: new Date().toISOString()
      });
    }

    const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
    if (!validId(decoded.userId) || !Number.isInteger(decoded.exp) || !Number.isInteger(decoded.passwordVersion)) {
      return res.status(401).json({ error: 'Sign in again to continue.' });
    }
    
    // Get user from database
    const result = await pool.query(
      `SELECT id, email, name, role FROM users
       WHERE id = $1 AND password_version = $3 AND disabled_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM revoked_sessions WHERE fingerprint = $2)`,
      [decoded.userId, sessionFingerprint(token), decoded.passwordVersion]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ 
        status: 'error',
        message: 'Your session has ended. Please sign in again.',
        timestamp: new Date().toISOString()
      });
    }

    if (req.get('X-AutoAssist-User') && req.get('X-AutoAssist-User') !== String(result.rows[0].id)) {
      return res.status(401).json({ error: 'The signed-in account has changed.' });
    }
    req.user = result.rows[0];
    req.session = { token, expiry: decoded.exp };
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ 
        status: 'error',
        message: 'Invalid token',
        timestamp: new Date().toISOString()
      });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ 
        status: 'error',
        message: 'Token expired',
        timestamp: new Date().toISOString()
      });
    }
    console.error('Authentication error:', error);
    res.status(500).json({ 
      status: 'error',
      message: 'Authentication error',
      timestamp: new Date().toISOString()
    });
  }
};

export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ 
        status: 'error',
        message: 'Authentication required',
        timestamp: new Date().toISOString()
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ 
        status: 'error',
        message: 'Insufficient permissions',
        timestamp: new Date().toISOString()
      });
    }

    next();
  };
};


