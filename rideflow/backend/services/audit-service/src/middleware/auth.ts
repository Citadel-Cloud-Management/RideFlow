import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { logger } from '../config/logger';

// Extend Express Request type
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email?: string;
        role: string;
        tenantId?: string;
      };
      requestId?: string;
    }
  }
}

/**
 * JWT authentication middleware
 */
export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  // Extract request ID for correlation
  req.requestId = (req.headers['x-request-id'] as string) || undefined;

  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: 'Authorization token required',
      requestId: req.requestId,
    });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, config.jwtSecret) as any;

    req.user = {
      id: decoded.userId || decoded.sub,
      email: decoded.email,
      role: decoded.role,
      tenantId: decoded.tenantId,
    };

    next();
  } catch (error: any) {
    logger.warn({ error: error.message }, 'Invalid token');
    return res.status(401).json({
      success: false,
      error: 'Invalid or expired token',
      requestId: req.requestId,
    });
  }
}

/**
 * Internal service-to-service authentication
 */
export function internalAuthMiddleware(req: Request, res: Response, next: NextFunction) {
  req.requestId = (req.headers['x-request-id'] as string) || undefined;

  const apiKey = req.headers['x-internal-api-key'] as string;

  if (!config.internalApiKey) {
    // If no internal API key is configured, allow the request (for development)
    if (!config.isProduction) {
      return next();
    }
    return res.status(503).json({
      success: false,
      error: 'Service not configured',
      requestId: req.requestId,
    });
  }

  if (apiKey !== config.internalApiKey) {
    return res.status(401).json({
      success: false,
      error: 'Invalid API key',
      requestId: req.requestId,
    });
  }

  next();
}

/**
 * Require admin role
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user || !['admin', 'super_admin'].includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      error: 'Admin access required',
      requestId: req.requestId,
    });
  }
  next();
}
