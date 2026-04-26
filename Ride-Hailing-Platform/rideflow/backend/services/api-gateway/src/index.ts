// IMPORTANT: Tracing must be imported FIRST, before any other imports
import './tracing';

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { createProxyMiddleware, Options } from 'http-proxy-middleware';
import { Server as SocketServer } from 'socket.io';
import http from 'http';
import { config } from './config';
import { authMiddleware, optionalAuthMiddleware } from './middleware/auth';
import { csrfProtection, csrfTokenEndpoint } from './middleware/csrf';
import {
  requestValidation,
  payloadSecurity,
  validateRequest,
  validateBody,
} from './middleware/validation';
import {
  rateLimiter,
  authEndpointRateLimiter,
  paymentsRateLimiter,
  rideEndpointRateLimiter,
  driversRateLimiter,
  usersRateLimiter,
  matchingRateLimiter,
  pricingRateLimiter,
  notificationsRateLimiter,
  adminRateLimiter,
  safetyRateLimiter,
  subscriptionsRateLimiter,
  negotiationsRateLimiter,
  loyaltyRateLimiter,
  geocodeRateLimiter,
  promosRateLimiter,
  closeRateLimitStore,
} from './middleware/rateLimit';
import { logger } from './utils/logger';
import {
  traceContextMiddleware,
  userContextMiddleware,
  traceErrorMiddleware,
  getTraceHeaders,
  getCurrentTraceId,
} from './middleware/tracing';
import { apiKeyAuthMiddleware, closeApiKeyAuthCache } from './middleware/apiKeyAuth';
import { tenantContextMiddleware, closeTenantCache } from './middleware/tenantContext';
import { tenantRateLimitMiddleware, closeTenantRateLimitStore } from './middleware/tenantRateLimit';

const app = express();
const server = http.createServer(app);

// Socket.IO setup
const io = new SocketServer(server, {
  cors: {
    origin: config.corsOrigins,
    credentials: true,
  },
});

// ===========================================
// SECURITY HEADERS CONFIGURATION
// ===========================================

// Content Security Policy directives
const cspDirectives = {
  defaultSrc: ["'self'"],
  scriptSrc: config.isProduction
    ? ["'self'"]
    : ["'self'", "'unsafe-inline'", "'unsafe-eval'"], // Allow inline scripts in development
  styleSrc: config.isProduction
    ? ["'self'", "'unsafe-inline'"] // Some CSS frameworks require inline styles
    : ["'self'", "'unsafe-inline'"],
  imgSrc: ["'self'", 'data:', 'https:'],
  fontSrc: ["'self'", 'https:', 'data:'],
  connectSrc: config.isProduction
    ? ["'self'", ...config.corsOrigins, 'wss:', 'https:']
    : ["'self'", 'ws:', 'wss:', 'http:', 'https:'], // Allow all WebSocket/HTTP in development
  frameSrc: ["'none'"],
  objectSrc: ["'none'"],
  mediaSrc: ["'self'"],
  workerSrc: ["'self'", 'blob:'],
  childSrc: ["'self'", 'blob:'],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
  baseUri: ["'self'"],
  manifestSrc: ["'self'"],
  upgradeInsecureRequests: config.isProduction ? [] : null, // Only in production
};

// Remove null values (for conditional directives)
const filteredCspDirectives = Object.fromEntries(
  Object.entries(cspDirectives).filter(([_, value]) => value !== null)
);

// Production-hardened Helmet configuration
const helmetConfig = helmet({
  // Content Security Policy - prevents XSS and data injection attacks
  contentSecurityPolicy: {
    directives: filteredCspDirectives,
    reportOnly: false,
  },

  // HTTP Strict Transport Security - forces HTTPS connections
  hsts: {
    maxAge: 31536000, // 1 year in seconds
    includeSubDomains: true,
    preload: true, // Allow inclusion in browser HSTS preload lists
  },

  // X-Frame-Options - prevents clickjacking attacks
  frameguard: {
    action: 'deny',
  },

  // X-Content-Type-Options - prevents MIME type sniffing
  noSniff: true,

  // Referrer-Policy - controls referrer information leakage
  referrerPolicy: {
    policy: 'strict-origin-when-cross-origin',
  },

  // X-DNS-Prefetch-Control - controls DNS prefetching
  dnsPrefetchControl: {
    allow: false,
  },

  // X-Download-Options - prevents IE from executing downloads in site context
  ieNoOpen: true,

  // X-Permitted-Cross-Domain-Policies - controls Adobe Flash/PDF cross-domain policies
  permittedCrossDomainPolicies: {
    permittedPolicies: 'none',
  },

  // Hide X-Powered-By header
  hidePoweredBy: true,

  // Origin-Agent-Cluster header for process isolation
  originAgentCluster: true,

  // Cross-Origin-Embedder-Policy
  crossOriginEmbedderPolicy: config.isProduction ? { policy: 'require-corp' } : false,

  // Cross-Origin-Opener-Policy
  crossOriginOpenerPolicy: { policy: 'same-origin' },

  // Cross-Origin-Resource-Policy
  crossOriginResourcePolicy: { policy: 'same-origin' },
});

// Additional security headers middleware
const additionalSecurityHeaders = (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) => {
  // Permissions-Policy (formerly Feature-Policy) - restricts browser features
  const permissionsPolicy = [
    'accelerometer=()',
    'autoplay=()',
    'camera=()',
    'cross-origin-isolated=()',
    'display-capture=()',
    'encrypted-media=()',
    'fullscreen=(self)',
    'geolocation=(self)', // Allow geolocation for ride-hailing functionality
    'gyroscope=()',
    'keyboard-map=()',
    'magnetometer=()',
    'microphone=()',
    'midi=()',
    'payment=(self)', // Allow payment API for payments
    'picture-in-picture=()',
    'publickey-credentials-get=()',
    'screen-wake-lock=()',
    'sync-xhr=()',
    'usb=()',
    'web-share=(self)',
    'xr-spatial-tracking=()',
  ].join(', ');

  res.setHeader('Permissions-Policy', permissionsPolicy);

  // Cache-Control for API responses - prevent caching of sensitive data
  if (!res.getHeader('Cache-Control')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
  }

  // Additional security headers
  res.setHeader('X-Request-Id', req.headers['x-request-id'] || generateRequestId());

  // Prevent caching of authenticated responses
  if (req.headers.authorization) {
    res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
  }

  next();
};

// Generate unique request ID for tracing
const generateRequestId = (): string => {
  return `${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 15)}`;
};

// Core Middleware (before proxy routes)
app.use(helmetConfig);
app.use(additionalSecurityHeaders);
app.use(cors({ origin: config.corsOrigins, credentials: true }));
app.use(compression());
app.use(cookieParser());
app.use(rateLimiter);

// OpenTelemetry trace context propagation middleware
// This ensures trace context is extracted from incoming requests
// and propagated to downstream services
app.use(traceContextMiddleware);

// Health check (no auth required) - includes trace ID for debugging
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'api-gateway',
    timestamp: new Date().toISOString(),
    traceId: getCurrentTraceId(),
  });
});

// API version prefix
const API_PREFIX = '/api/v1';

// ===========================================
// SYSTEM ENDPOINTS (Public, no auth required)
// ===========================================

/**
 * GET /version
 * Returns API version and build information
 */
app.get('/version', (req, res) => {
  const requestId = req.headers['x-request-id'] || generateRequestId();
  res.json({
    success: true,
    data: {
      version: config.version.api,
      build: config.version.build,
      commit: config.version.commit,
      buildDate: config.version.buildDate,
      environment: config.nodeEnv,
    },
    meta: {
      requestId,
      timestamp: new Date().toISOString(),
    },
  });
});

/**
 * GET /config/public
 * Returns public configuration for clients
 * This includes feature flags, supported payment methods, etc.
 */
app.get('/config/public', (req, res) => {
  const requestId = req.headers['x-request-id'] || generateRequestId();
  res.json({
    success: true,
    data: config.publicConfig,
    meta: {
      requestId,
      timestamp: new Date().toISOString(),
    },
  });
});

// ===========================================
// CSRF PROTECTION
// ===========================================

// CSRF token endpoint - web clients call this to get a CSRF token
app.get(`${API_PREFIX}/csrf-token`, csrfTokenEndpoint);

// CSRF protection middleware for state-changing routes
// - Excludes GET, HEAD, OPTIONS methods (safe methods)
// - Excludes auth routes (login/register need to work without CSRF token)
// - Excludes webhook routes (server-to-server communication)
// - Excludes requests with Bearer token (mobile apps use token auth)
const csrfMiddleware = csrfProtection({
  excludePaths: [
    `${API_PREFIX}/auth/login`,
    `${API_PREFIX}/auth/register`,
    `${API_PREFIX}/auth/refresh`,
    `${API_PREFIX}/auth/password-reset`,
    '/api/webhooks',
  ],
  excludeMethods: ['GET', 'HEAD', 'OPTIONS'],
});

// Proxy options helper with trace context propagation
const createProxy = (target: string, pathPrefix: string) => createProxyMiddleware({
  target,
  changeOrigin: true,
  pathRewrite: { [`^${API_PREFIX}${pathPrefix}`]: `/api/v1${pathPrefix}` },
  timeout: 30000,
  proxyTimeout: 30000,
  // Propagate trace context headers to downstream services
  onProxyReq: (proxyReq, req, res) => {
    // Get trace headers for propagation
    const traceHeaders = getTraceHeaders(req as express.Request);
    for (const [key, value] of Object.entries(traceHeaders)) {
      if (value) proxyReq.setHeader(key, value);
    }
    // Add trace ID as custom header for debugging
    const traceId = getCurrentTraceId(req as express.Request);
    if (traceId) {
      proxyReq.setHeader('X-Trace-Id', traceId);
    }
    // Add request ID for correlation
    const requestId = req.headers['x-request-id'] as string || '';
    if (requestId) {
      proxyReq.setHeader('X-Request-Id', requestId);
    }
  },
  onError: (err, req, res) => {
    logger.error(`Proxy error to ${target}:`, { error: err, traceId: getCurrentTraceId() });
    (res as any).status(502).json({ error: 'Service unavailable' });
  },
});

// ===========================================
// PUBLIC ROUTES (No Authentication Required)
// ===========================================

// Auth routes - with endpoint-specific rate limiting
// - /login: 5 requests/minute
// - /register: 3 requests/minute
// - /password-reset: 3 requests/minute
// - /verify: 10 requests/minute
app.use(`${API_PREFIX}/auth`, authEndpointRateLimiter, createProxy(config.services.auth, '/auth'));

// Pricing (public for fare estimates) - 30 requests/minute
app.use(`${API_PREFIX}/pricing`, pricingRateLimiter, createProxy(config.services.pricing, '/pricing'));

// Public promo info - 20 requests/minute
app.use(`${API_PREFIX}/promos/active`, promosRateLimiter, createProxy(config.services.payment, '/promos'));

// Geocoding routes (public but rate limited) - 30 requests/minute
app.use(`${API_PREFIX}/geocode`, geocodeRateLimiter, createProxy(config.services.ride, '/geocode'));

// ===========================================
// PROTECTED ROUTES (Authentication Required)
// Body parser only for auth middleware routes
// Each route has endpoint-specific rate limiting per user
// CSRF protection applied after auth, before route handlers
// (CSRF middleware auto-excludes mobile app requests with Bearer tokens)
// ===========================================

// Multi-tenant middleware chain: apiKeyAuth → auth → tenantContext → tenantRateLimit
app.use(apiKeyAuthMiddleware);
app.use(tenantContextMiddleware);
app.use(tenantRateLimitMiddleware);

// User routes - 20 requests/minute per user
app.use(`${API_PREFIX}/users`, express.json(), authMiddleware, csrfMiddleware, usersRateLimiter, createProxy(config.services.user, '/users'));

// Ride routes - 20 requests/minute per user, 5 for ride creation
app.use(`${API_PREFIX}/rides`, express.json(), authMiddleware, csrfMiddleware, rideEndpointRateLimiter, createProxy(config.services.ride, '/rides'));

// Driver routes - 30 requests/minute per user (higher for location updates)
app.use(`${API_PREFIX}/drivers`, express.json(), authMiddleware, csrfMiddleware, driversRateLimiter, createProxy(config.services.driver, '/drivers'));

// Payment routes - 10 requests/minute per user (strict for financial operations)
app.use(`${API_PREFIX}/payments`, express.json(), authMiddleware, csrfMiddleware, paymentsRateLimiter, createProxy(config.services.payment, '/payments'));

// Notification routes - 20 requests/minute per user
app.use(`${API_PREFIX}/notifications`, express.json(), authMiddleware, csrfMiddleware, notificationsRateLimiter, createProxy(config.services.notification, '/notifications'));

// Matching routes - 15 requests/minute per user
app.use(`${API_PREFIX}/matching`, express.json(), authMiddleware, csrfMiddleware, matchingRateLimiter, createProxy(config.services.matching, '/matching'));

// Loyalty routes - 20 requests/minute per user
app.use(`${API_PREFIX}/loyalty`, express.json(), authMiddleware, csrfMiddleware, loyaltyRateLimiter, createProxy(config.services.loyalty, '/loyalty'));

// Safety routes - 20 requests/minute per user
app.use(`${API_PREFIX}/safety`, express.json(), authMiddleware, csrfMiddleware, safetyRateLimiter, createProxy(config.services.safety, '/safety'));

// Subscription routes - 15 requests/minute per user
app.use(`${API_PREFIX}/subscriptions`, express.json(), authMiddleware, csrfMiddleware, subscriptionsRateLimiter, createProxy(config.services.subscription, '/subscriptions'));

// Negotiation routes - 20 requests/minute per user
app.use(`${API_PREFIX}/negotiations`, express.json(), authMiddleware, csrfMiddleware, negotiationsRateLimiter, createProxy(config.services.negotiation, '/negotiations'));

// Admin routes - 50 requests/minute per user (higher for admin operations)
app.use(`${API_PREFIX}/admin`, express.json(), authMiddleware, csrfMiddleware, adminRateLimiter, createProxy(config.services.admin, '/admin'));

// Promo routes (authenticated) - 20 requests/minute per user
app.use(`${API_PREFIX}/promos`, express.json(), authMiddleware, csrfMiddleware, promosRateLimiter, createProxy(config.services.payment, '/promos'));

// ===========================================
// SOCKET.IO HANDLERS
// ===========================================

io.use(async (socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) {
    return next(new Error('Authentication required'));
  }

  try {
    // Verify JWT token
    const jwt = await import('jsonwebtoken');
    const decoded = jwt.verify(token, config.jwtSecret) as {
      userId: string;
      sessionId: string;
      role: string;
      type?: string;
    };

    // Reject refresh tokens - only access tokens allowed for socket connections
    if (decoded.type === 'refresh') {
      return next(new Error('Invalid token type'));
    }

    // Attach user info to socket for later use
    (socket as any).user = {
      userId: decoded.userId,
      sessionId: decoded.sessionId,
      role: decoded.role,
    };

    logger.debug(`Socket authenticated for user ${decoded.userId}`);
    next();
  } catch (error: any) {
    logger.warn(`Socket authentication failed: ${error.message}`);
    if (error.name === 'TokenExpiredError') {
      return next(new Error('Token expired'));
    }
    return next(new Error('Invalid token'));
  }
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

// OpenTelemetry error tracing middleware - records errors on spans
app.use(traceErrorMiddleware);

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  const traceId = getCurrentTraceId();
  logger.error('Unhandled error:', { error: err, traceId });
  res.status(500).json({
    error: 'Internal server error',
    traceId, // Include trace ID for debugging
  });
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

// ===========================================
// GRACEFUL SHUTDOWN
// ===========================================

const gracefulShutdown = async (signal: string) => {
  logger.info(`Received ${signal}, starting graceful shutdown...`);

  // Close HTTP server
  server.close(() => {
    logger.info('HTTP server closed');
  });

  // Close Socket.IO connections
  io.close(() => {
    logger.info('Socket.IO connections closed');
  });

  // Close Redis rate limit store
  try {
    await closeRateLimitStore();
    logger.info('Rate limit store closed');
  } catch (error) {
    logger.error('Error closing rate limit store:', error);
  }

  // Close tenant middleware caches and stores
  try {
    await closeApiKeyAuthCache();
    logger.info('API key auth cache closed');
  } catch (error) {
    logger.error('Error closing API key auth cache:', error);
  }

  try {
    await closeTenantCache();
    logger.info('Tenant cache closed');
  } catch (error) {
    logger.error('Error closing tenant cache:', error);
  }

  try {
    await closeTenantRateLimitStore();
    logger.info('Tenant rate limit store closed');
  } catch (error) {
    logger.error('Error closing tenant rate limit store:', error);
  }

  // Exit process
  process.exit(0);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

export { app, io };
