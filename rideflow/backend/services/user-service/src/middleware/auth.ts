/**
 * Authentication & Authorization Middleware for User Service
 * Handles JWT verification and role-based access control
 */

import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import axios from 'axios';
import { config } from '../config';
import { logger } from '../utils/logger';

// ===========================================
// TYPE DEFINITIONS
// ===========================================

interface JWTPayload {
  sub: string;
  userId: string;
  email: string;
  role: 'rider' | 'driver' | 'admin';
  sessionId?: string;
  iat: number;
  exp: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        role: 'rider' | 'driver' | 'admin';
        sessionId?: string;
      };
    }
  }
}

// ===========================================
// HELPER FUNCTIONS
// ===========================================

/**
 * Extract token from Authorization header or cookies
 */
function extractToken(req: Request): string | null {
  // Check Authorization header first
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    if (token) {
      return token;
    }
  }

  // Fall back to httpOnly cookie
  const cookieToken = req.cookies?.rf_access_token;
  if (cookieToken) {
    return cookieToken;
  }

  return null;
}

// ===========================================
// AUTH MIDDLEWARE
// ===========================================

/**
 * Require authentication - verifies JWT token
 * Use this for protected routes that require a valid user session
 */
export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractToken(req);

    if (!token) {
      res.status(401).json({
        success: false,
        error: 'Authentication required',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    try {
      // Verify JWT locally first using shared secret
      const jwtSecret = config.jwtSecret || process.env.JWT_SECRET;

      if (!jwtSecret) {
        throw new Error('JWT secret not configured');
      }

      const decoded = jwt.verify(token, jwtSecret) as JWTPayload;

      req.user = {
        id: decoded.sub || decoded.userId,
        email: decoded.email,
        role: decoded.role,
        sessionId: decoded.sessionId,
      };

      next();
    } catch (jwtError) {
      // If local verification fails, try auth service for distributed validation
      try {
        const authServiceUrl = config.authServiceUrl || process.env.AUTH_SERVICE_URL || 'http://auth-service:3001';

        const response = await axios.post(
          `${authServiceUrl}/api/v1/auth/verify-token`,
          { token },
          {
            headers: {
              'Content-Type': 'application/json',
              'x-internal-api-key': process.env.INTERNAL_API_KEY || '',
            },
            timeout: 5000,
          }
        );

        const data = response.data as { valid?: boolean; payload?: JWTPayload };

        if (!data.valid || !data.payload) {
          throw new Error('Token verification failed');
        }

        req.user = {
          id: data.payload.sub || data.payload.userId,
          email: data.payload.email,
          role: data.payload.role,
          sessionId: data.payload.sessionId,
        };

        next();
      } catch (authError) {
        logger.warn('Token verification failed', {
          ip: req.ip,
          path: req.path,
          error: authError instanceof Error ? authError.message : 'Unknown error',
        });

        res.status(401).json({
          success: false,
          error: 'Invalid or expired token',
          code: 'INVALID_TOKEN',
        });
      }
    }
  } catch (error) {
    logger.error('Authentication error', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });

    res.status(500).json({
      success: false,
      error: 'Authentication service error',
      code: 'AUTH_ERROR',
    });
  }
}

/**
 * Optional authentication - attaches user if token is valid but doesn't fail
 * Use this for routes that can work with or without authentication
 */
export async function optionalAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractToken(req);

    if (!token) {
      next();
      return;
    }

    try {
      const jwtSecret = config.jwtSecret || process.env.JWT_SECRET;

      if (jwtSecret) {
        const decoded = jwt.verify(token, jwtSecret) as JWTPayload;

        req.user = {
          id: decoded.sub || decoded.userId,
          email: decoded.email,
          role: decoded.role,
          sessionId: decoded.sessionId,
        };
      }
    } catch (error) {
      // Token invalid but that's okay for optional auth
      logger.debug('Optional auth token invalid');
    }

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Role-based authorization middleware
 * Use after requireAuth to restrict access to specific roles
 */
export function requireRole(...allowedRoles: Array<'rider' | 'driver' | 'admin'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: 'Authentication required',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      logger.warn('Authorization denied', {
        userId: req.user.id,
        userRole: req.user.role,
        requiredRoles: allowedRoles,
        path: req.path,
      });

      res.status(403).json({
        success: false,
        error: 'Insufficient permissions',
        code: 'FORBIDDEN',
      });
      return;
    }

    next();
  };
}

/**
 * Admin-only middleware
 */
export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  return requireRole('admin')(req, res, next);
}

/**
 * Verify user owns the resource or is admin
 * Prevents IDOR (Insecure Direct Object Reference) vulnerabilities
 */
export function requireOwnerOrAdmin(userIdParam: string = 'id') {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: 'Authentication required',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    const resourceUserId = req.params[userIdParam];

    // Admins can access any resource
    if (req.user.role === 'admin') {
      next();
      return;
    }

    // Regular users can only access their own resources
    if (resourceUserId && resourceUserId !== req.user.id) {
      logger.warn('IDOR attempt blocked', {
        authenticatedUserId: req.user.id,
        requestedUserId: resourceUserId,
        path: req.path,
        ip: req.ip,
      });

      res.status(403).json({
        success: false,
        error: 'Access denied: You can only access your own data',
        code: 'ACCESS_DENIED',
      });
      return;
    }

    next();
  };
}

/**
 * Internal service-to-service authentication
 * For calls from other services (ride-service, payment-service, etc.)
 */
export function requireInternalApiKey(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const internalApiKey = req.headers['x-internal-api-key'] as string;
  const expectedKey = process.env.INTERNAL_API_KEY;

  if (!expectedKey || !internalApiKey || internalApiKey !== expectedKey) {
    logger.warn('Unauthorized internal API access', {
      path: req.path,
      ip: req.ip,
    });

    res.status(403).json({
      success: false,
      error: 'Forbidden: Internal API key required',
      code: 'INTERNAL_KEY_REQUIRED',
    });
    return;
  }

  next();
}

export default {
  requireAuth,
  optionalAuth,
  requireRole,
  requireAdmin,
  requireOwnerOrAdmin,
  requireInternalApiKey,
};
