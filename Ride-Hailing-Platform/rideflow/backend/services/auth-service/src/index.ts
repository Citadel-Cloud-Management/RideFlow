/**
 * RideFlow Auth Service
 * Handles authentication, authorization, and session management
 */

import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import crypto from 'crypto';
import { config } from './config';
import { authRoutes } from './api/routes';
import { rbacRoutes } from './api/rbacRoutes';
import { ssoRoutes } from './api/ssoRoutes';
import { errorHandler } from './middleware/errorHandler';
import { requestLogger } from './middleware/requestLogger';
import { rateLimiter } from './middleware/rateLimit';
import { connectPostgres } from './database/postgres';
import { connectRedis } from './database/redis';
import { logger } from './config/logger';

// CSRF Configuration
const CSRF_TOKEN_COOKIE = 'csrf_token';
const CSRF_TOKEN_HEADER = 'x-csrf-token';

const app: Application = express();

// Security middleware
app.use(helmet());
app.use(cors({
  origin: config.corsOrigins,
  credentials: true,
}));
app.use(compression());

// Cookie parsing for httpOnly cookie auth
app.use(cookieParser());

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request logging
app.use(requestLogger);

// Rate limiting
app.use(rateLimiter);

// CSRF protection middleware for state-changing requests
const csrfProtection = (req: Request, res: Response, next: NextFunction): void => {
  // Skip for safe methods
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  // Skip for internal API calls
  if (req.headers['x-internal-api-key']) {
    return next();
  }

  // Skip for OAuth callbacks and token exchange (they have their own validation)
  if (req.path.includes('/oauth/') || req.path === '/api/v1/auth/verify-token') {
    return next();
  }

  const cookieToken = req.cookies?.[CSRF_TOKEN_COOKIE];
  const headerToken = req.headers[CSRF_TOKEN_HEADER] as string;

  // Enforce CSRF protection in production
  if (!cookieToken || !headerToken) {
    logger.warn('CSRF token missing', { path: req.path, method: req.method });
    // Enforce in production, warn in development
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({ error: 'CSRF token required', code: 'CSRF_MISSING' }) as any;
    }
    // In development, allow but continue to warn
    return next();
  }

  try {
    const cookieBuffer = Buffer.from(cookieToken);
    const headerBuffer = Buffer.from(headerToken);

    if (
      cookieBuffer.length !== headerBuffer.length ||
      !crypto.timingSafeEqual(cookieBuffer, headerBuffer)
    ) {
      logger.warn('CSRF token mismatch', { path: req.path });
      return res.status(403).json({ error: 'CSRF token invalid' }) as any;
    }
  } catch {
    logger.warn('CSRF token validation error', { path: req.path });
    return res.status(403).json({ error: 'CSRF token invalid' }) as any;
  }

  next();
};

app.use(csrfProtection);

// Health check endpoint
app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'healthy',
    service: 'auth-service',
    timestamp: new Date().toISOString(),
  });
});

// CSRF token endpoint - frontend calls this to get a token
app.get('/api/v1/csrf-token', (_req: Request, res: Response) => {
  const token = crypto.randomBytes(32).toString('hex');

  res.cookie(CSRF_TOKEN_COOKIE, token, {
    httpOnly: false, // Allow JS to read
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 3600 * 1000, // 1 hour
    path: '/',
  });

  res.json({ csrfToken: token });
});

// API routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/rbac', rbacRoutes);
app.use('/api/v1/sso', ssoRoutes);

// 404 handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    error: 'Not Found',
    message: 'The requested resource was not found',
  });
});

// Error handler
app.use(errorHandler);

// Graceful shutdown
const gracefulShutdown = async (signal: string) => {
  logger.info(`Received ${signal}. Starting graceful shutdown...`);
  // Close server, disconnect databases, etc.
  process.exit(0);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Start server
async function bootstrap() {
  try {
    // Connect to databases
    await connectPostgres();
    logger.info('Connected to PostgreSQL');

    await connectRedis();
    logger.info('Connected to Redis');

    // Start server
    app.listen(config.port, () => {
      logger.info(`Auth service running on port ${config.port}`);
      logger.info(`Environment: ${config.nodeEnv}`);
    });
  } catch (error) {
    logger.error('Failed to start auth service:', error);
    process.exit(1);
  }
}

bootstrap();

export default app;
