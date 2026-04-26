import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { Server as SocketServer } from 'socket.io';
import http from 'http';
import Redis from 'ioredis';
import { config } from './config';
import { authMiddleware, optionalAuthMiddleware } from './middleware/auth';
import { rateLimiter } from './middleware/rateLimit';
import { logger } from './utils/logger';
import {
  createSocketAuthMiddleware,
  SocketRateLimiter,
  SocketEventRateLimiter,
  requireRole,
  requireOwnership
} from './middleware/socketAuth';

const app = express();
const server = http.createServer(app);

// Socket.IO setup
const io = new SocketServer(server, {
  cors: {
    origin: config.corsOrigins,
    credentials: true,
  },
});

// Redis client for WebSocket session validation
const redisClient = new Redis(config.redis.url);
redisClient.on('error', (err) => logger.error('Redis Client Error', err));
redisClient.on('connect', () => logger.info('Redis connected for WebSocket validation'));
redisClient.on('ready', () => logger.info('Redis ready'));

// Initialize rate limiters for WebSocket connections
const connectionRateLimiter = new SocketRateLimiter(10, 60000); // 10 connections per IP per minute
const eventRateLimiter = new SocketEventRateLimiter(100, 60000); // 100 events per socket per minute

// Core Middleware (before proxy routes)
app.use(helmet());
app.use(cors({ origin: config.corsOrigins, credentials: true }));
app.use(compression());
app.use(rateLimiter);

// Health check (no auth required)
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'api-gateway', timestamp: new Date().toISOString() });
});

// API version prefix
const API_PREFIX = '/api/v1';

// Proxy options helper
const createProxy = (target: string, pathPrefix: string) => createProxyMiddleware({
  target,
  changeOrigin: true,
  pathRewrite: { [`^${API_PREFIX}${pathPrefix}`]: `/api/v1${pathPrefix}` },
  timeout: 30000,
  proxyTimeout: 30000,
  onError: (err, req, res) => {
    logger.error(`Proxy error to ${target}:`, err);
    (res as any).status(502).json({ error: 'Service unavailable' });
  },
});

// ===========================================
// PUBLIC ROUTES (No Authentication Required)
// ===========================================

// Auth routes
app.use(`${API_PREFIX}/auth`, createProxy(config.services.auth, '/auth'));

// Pricing (public for fare estimates)
app.use(`${API_PREFIX}/pricing`, createProxy(config.services.pricing, '/pricing'));

// Public promo info
app.use(`${API_PREFIX}/promos/active`, createProxy(config.services.payment, '/promos'));

// Geocoding routes (public but rate limited)
app.use(`${API_PREFIX}/geocode`, createProxy(config.services.ride, '/geocode'));

// ===========================================
// PROTECTED ROUTES (Authentication Required)
// Body parser only for auth middleware routes
// ===========================================

// User routes
app.use(`${API_PREFIX}/users`, express.json(), authMiddleware, createProxy(config.services.user, '/users'));

// Ride routes
app.use(`${API_PREFIX}/rides`, express.json(), authMiddleware, createProxy(config.services.ride, '/rides'));

// Driver routes
app.use(`${API_PREFIX}/drivers`, express.json(), authMiddleware, createProxy(config.services.driver, '/drivers'));

// Payment routes
app.use(`${API_PREFIX}/payments`, express.json(), authMiddleware, createProxy(config.services.payment, '/payments'));

// Notification routes
app.use(`${API_PREFIX}/notifications`, express.json(), authMiddleware, createProxy(config.services.notification, '/notifications'));

// Matching routes
app.use(`${API_PREFIX}/matching`, express.json(), authMiddleware, createProxy(config.services.matching, '/matching'));

// Loyalty routes
app.use(`${API_PREFIX}/loyalty`, express.json(), authMiddleware, createProxy(config.services.loyalty, '/loyalty'));

// Safety routes
app.use(`${API_PREFIX}/safety`, express.json(), authMiddleware, createProxy(config.services.safety, '/safety'));

// Subscription routes
app.use(`${API_PREFIX}/subscriptions`, express.json(), authMiddleware, createProxy(config.services.subscription, '/subscriptions'));

// Negotiation routes
app.use(`${API_PREFIX}/negotiations`, express.json(), authMiddleware, createProxy(config.services.negotiation, '/negotiations'));

// Admin routes
app.use(`${API_PREFIX}/admin`, express.json(), authMiddleware, createProxy(config.services.admin, '/admin'));

// Promo routes (authenticated)
app.use(`${API_PREFIX}/promos`, express.json(), authMiddleware, createProxy(config.services.payment, '/promos'));

// ===========================================
// SOCKET.IO HANDLERS
// ===========================================

// Apply connection rate limiting middleware
io.use((socket, next) => {
  const ip = socket.handshake.address;
  if (connectionRateLimiter.check(ip)) {
    logger.warn(`WebSocket connection rate limit exceeded for IP: ${ip}`);
    return next(new Error('Too many connection attempts. Please try again later.'));
  }
  next();
});

// Apply authentication middleware
io.use(createSocketAuthMiddleware(redisClient, config.jwtSecret));

// Connection handler with authenticated user
io.on('connection', (socket) => {
  const user = socket.data.user;
  logger.info(`Client connected: ${socket.id} (userId: ${user.userId}, role: ${user.role})`);

  // Join ride room for real-time updates
  socket.on('join:ride', (rideId: string) => {
    // Rate limit check
    if (eventRateLimiter.check(socket.id, 'join:ride')) {
      socket.emit('error', { message: 'Too many requests. Please slow down.' });
      return;
    }

    socket.join(`ride:${rideId}`);
    logger.debug(`Socket ${socket.id} (user: ${user.userId}) joined ride:${rideId}`);
    socket.emit('join:ride:success', { rideId });
  });

  // Leave ride room
  socket.on('leave:ride', (rideId: string) => {
    socket.leave(`ride:${rideId}`);
    logger.debug(`Socket ${socket.id} (user: ${user.userId}) left ride:${rideId}`);
    socket.emit('leave:ride:success', { rideId });
  });

  // Driver location updates (drivers only)
  socket.on('driver:location', (data: { driverId: string; latitude: number; longitude: number }) => {
    // Rate limit check
    if (eventRateLimiter.check(socket.id, 'driver:location')) {
      socket.emit('error', { message: 'Too many location updates. Please slow down.' });
      return;
    }

    // Authorization check - only drivers can send location updates
    if (!requireRole(socket, ['driver'])) {
      socket.emit('error', { message: 'Unauthorized: Driver role required' });
      return;
    }

    // Ownership check - driver can only update their own location
    if (!requireOwnership(socket, data.driverId)) {
      socket.emit('error', { message: 'Unauthorized: Can only update own location' });
      return;
    }

    // Broadcast location update
    io.emit(`driver:${data.driverId}:location`, {
      driverId: data.driverId,
      latitude: data.latitude,
      longitude: data.longitude,
      timestamp: new Date().toISOString(),
    });

    logger.debug(`Driver location updated: driverId=${data.driverId}`);
  });

  // Driver online/offline status (drivers only)
  socket.on('driver:status', (data: { driverId: string; status: 'online' | 'offline' }) => {
    // Rate limit check
    if (eventRateLimiter.check(socket.id, 'driver:status')) {
      socket.emit('error', { message: 'Too many status updates. Please slow down.' });
      return;
    }

    // Authorization check - only drivers can update status
    if (!requireRole(socket, ['driver'])) {
      socket.emit('error', { message: 'Unauthorized: Driver role required' });
      return;
    }

    // Ownership check - driver can only update their own status
    if (!requireOwnership(socket, data.driverId)) {
      socket.emit('error', { message: 'Unauthorized: Can only update own status' });
      return;
    }

    // Broadcast status update
    io.emit(`driver:${data.driverId}:status`, {
      driverId: data.driverId,
      status: data.status,
      timestamp: new Date().toISOString(),
    });

    logger.info(`Driver status updated: driverId=${data.driverId}, status=${data.status}`);
  });

  // Ride status updates (authenticated users only)
  socket.on('ride:status', (data: { rideId: string; status: string }) => {
    // Rate limit check
    if (eventRateLimiter.check(socket.id, 'ride:status')) {
      socket.emit('error', { message: 'Too many ride status updates. Please slow down.' });
      return;
    }

    // Broadcast to ride room
    io.to(`ride:${data.rideId}`).emit('ride:status:update', {
      rideId: data.rideId,
      status: data.status,
      timestamp: new Date().toISOString(),
      updatedBy: user.userId,
    });

    logger.debug(`Ride status updated: rideId=${data.rideId}, status=${data.status}, userId=${user.userId}`);
  });

  // Admin broadcast (admin only)
  socket.on('admin:broadcast', (data: { message: string; targetRole?: 'rider' | 'driver' }) => {
    // Authorization check - only admins can broadcast
    if (!requireRole(socket, ['admin'])) {
      socket.emit('error', { message: 'Unauthorized: Admin role required' });
      return;
    }

    if (data.targetRole) {
      // Broadcast to specific role
      io.to(`role:${data.targetRole}`).emit('admin:message', {
        message: data.message,
        timestamp: new Date().toISOString(),
      });
      logger.info(`Admin broadcast to ${data.targetRole}s: ${data.message}`);
    } else {
      // Broadcast to all connected users
      io.emit('admin:message', {
        message: data.message,
        timestamp: new Date().toISOString(),
      });
      logger.info(`Admin broadcast to all: ${data.message}`);
    }
  });

  // Handle disconnection
  socket.on('disconnect', (reason) => {
    logger.info(`Client disconnected: ${socket.id} (userId: ${user.userId}, reason: ${reason})`);
  });

  // Handle errors
  socket.on('error', (error) => {
    logger.error(`Socket error: ${socket.id} (userId: ${user.userId})`, error);
  });
});

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Start server
const PORT = config.port;
server.listen(PORT, () => {
  logger.info(`API Gateway running on port ${PORT}`);
  logger.info(`Environment: ${config.nodeEnv}`);
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, closing connections...');
  try {
    await redisClient.quit();
    logger.info('Redis connection closed');
  } catch (error) {
    logger.error('Error closing Redis connection:', error);
  }

  io.close(() => {
    logger.info('Socket.IO server closed');
  });

  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
});

process.on('SIGINT', async () => {
  logger.info('SIGINT received, closing connections...');
  try {
    await redisClient.quit();
    logger.info('Redis connection closed');
  } catch (error) {
    logger.error('Error closing Redis connection:', error);
  }

  io.close(() => {
    logger.info('Socket.IO server closed');
  });

  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
});

export { app, io };
