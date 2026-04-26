import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { Server as SocketServer } from 'socket.io';
import http from 'http';
import { config } from './config';
import { authMiddleware, optionalAuthMiddleware } from './middleware/auth';
import { rateLimiter } from './middleware/rateLimit';
import { logger } from './utils/logger';

const app = express();
const server = http.createServer(app);

// Socket.IO setup
const io = new SocketServer(server, {
  cors: {
    origin: config.corsOrigins,
    credentials: true,
  },
});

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

io.use((socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) {
    return next(new Error('Authentication required'));
  }
  // Token verification would happen here
  next();
});

io.on('connection', (socket) => {
  logger.info(`Client connected: ${socket.id}`);

  // Join ride room for real-time updates
  socket.on('join:ride', (rideId: string) => {
    socket.join(`ride:${rideId}`);
    logger.debug(`Socket ${socket.id} joined ride:${rideId}`);
  });

  socket.on('leave:ride', (rideId: string) => {
    socket.leave(`ride:${rideId}`);
  });

  // Driver location updates
  socket.on('driver:location', (data: { driverId: string; latitude: number; longitude: number }) => {
    io.emit(`driver:${data.driverId}:location`, data);
  });

  // Driver online/offline status
  socket.on('driver:status', (data: { driverId: string; status: 'online' | 'offline' }) => {
    io.emit(`driver:${data.driverId}:status`, data);
  });

  // Ride status updates
  socket.on('ride:status', (data: { rideId: string; status: string }) => {
    io.to(`ride:${data.rideId}`).emit('ride:status:update', data);
  });

  socket.on('disconnect', () => {
    logger.info(`Client disconnected: ${socket.id}`);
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

export { app, io };
