import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'node:fs';

// Import routes
import authRoutes from './routes/auth.routes.js';
import appointmentRoutes from './routes/appointment.routes.js';
import inventoryRoutes from './routes/inventory.routes.js';
import userRoutes from './routes/user.routes.js';
import mechanicRoutes from './routes/mechanic.routes.js';
import vehicleRoutes from './routes/vehicle.routes.js';
import partsRoutes from './routes/parts.routes.js';

// Import utilities
import { initializeTokenBlacklistCleanup } from './utils/tokenBlacklist.js';
import pool from './config/database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

const app = express();
app.set('query parser', 'simple');
const PORT = parseInt(process.env.PORT, 10) || 5001;
const env = process.env.NODE_ENV || 'development';
const dist = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
const index = path.join(dist, 'index.html');

if (!process.env.JWT_SECRET || (env === 'production' &&
    (process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.startsWith('dev-secret')))) {
  throw new Error('Configure a strong JWT_SECRET in backend/.env before starting AutoAssist.');
}

// Initialize token blacklist cleanup (every 24 hours)
initializeTokenBlacklistCleanup();
console.log('[Server] Token blacklist cleanup initialized (24-hour interval)');

// Security middleware
app.use(helmet());

// Rate limiting
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 30,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Try again in a few minutes.' }
});
app.use(['/api/auth/login', '/api/auth/register', '/api/auth/change-password'], authLimiter);

// CORS configuration
app.use(cors({
  credentials: true,
  origin: process.env.FRONTEND_URL?.split(',').map(origin => origin.trim()) || false
}));

// Body parsing middleware
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.json({ limit: '32kb' }));
app.use('/api', (req, res, next) => {
  if (req.is('*/*') && !req.is('application/json')) {
    return res.status(415).json({ error: 'Send JSON data.' });
  }
  req.body ??= {};
  if (Array.isArray(req.body) || JSON.stringify(req.body).includes('\\u0000')) {
    return res.status(400).json({ error: 'Send a valid JSON object.' });
  }
  next();
});

// Health check endpoint
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT revision, required_skill, estimate_status FROM appointments LIMIT 0');
    res.json({ status: 'OK', message: 'AutoAssist API and database are ready' });
  } catch {
    res.status(503).json({ error: 'Database is unavailable or has not been migrated' });
  }
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/users', userRoutes);
app.use('/api/mechanics', mechanicRoutes);
app.use('/api/vehicles', vehicleRoutes);
app.use('/api/parts-requests', partsRoutes);

// Debug: Log registered routes
console.log('✅ Routes registered:');
console.log('  - /api/auth (login, register, profile, logout, change-password)');
console.log('  - /api/appointments');
console.log('  - /api/inventory');
console.log('  - /api/users');
console.log('  - /api/mechanics');
console.log('  - /api/vehicles');

// 404 handler
app.use('/api', (req, res) => {
  res.status(404).json({ 
    status: 'error',
    message: 'Route not found',
    path: req.path,
    timestamp: new Date().toISOString()
  });
});

if (existsSync(index)) {
  app.use(express.static(dist));
  app.get('*', (req, res, next) => {
    if (!req.accepts('html') || path.extname(req.path)) return next();
    res.sendFile(index);
  });
}

// Error handling middleware
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.code === '23505') return res.status(409).json({ error: 'That record already exists.' });
  if (['23503', '40001', '40P01'].includes(err.code)) {
    return res.status(409).json({ error: 'The data changed or is still in use. Refresh and try again.' });
  }
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('Request failed:', err.code || err.name, err.message);
  const message = status >= 500 ? (process.env.NODE_ENV !== 'production' ? err.message : 'Internal server error') : err.type === 'entity.parse.failed' ?
    'Invalid JSON.' : err instanceof URIError ? 'Invalid URL.' : err.expose ? err.message : 'Invalid request.';
  res.status(status).json({ error: message });
});

// Start server and capture the returned server instance for graceful shutdown
const server = app.listen(PORT, process.env.HOST || '127.0.0.1', () => {
  console.log(`Server ${env} on port ${PORT}`);
  console.log(`📡 API available at http://localhost:${PORT}/api`);
});
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE'
    ? `AutoAssist API could not start: port ${PORT} is already in use.`
    : error.message);
  process.exit(1);
});

const gracefulShutdown = (signal) => {
  console.log(`[Server] Received ${signal}. Shutting down gracefully...`);
  // Stop accepting new connections
  server.close(async (err) => {
    if (err) {
      console.error('[Server] Error during server close:', err);
      process.exit(1);
    }
    console.log('[Server] HTTP server closed. Closing DB connections...');
    try {
      await pool.end();
      console.log('[Server] Database pool closed. Exiting process.');
      process.exit(0);
    } catch (dbErr) {
      console.error('[Server] Error closing database pool:', dbErr);
      process.exit(1);
    }
  });

  // Force exit if graceful shutdown takes too long
  setTimeout(() => {
    console.error('[Server] Graceful shutdown timed out. Forcing exit.');
    process.exit(1);
  }, 10000).unref();
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

export default app;
