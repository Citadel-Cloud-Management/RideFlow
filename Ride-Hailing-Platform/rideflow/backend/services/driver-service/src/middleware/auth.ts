/**
 * Driver Service Authentication & Authorization Middleware
 */

import { Request, Response, NextFunction } from 'express';
import { logger } from '../config/logger';
import { prisma, redis } from '../database';

// Extend Express Request to include user
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        role: string;
        sessionId?: string;
      };
    }
  }
}

/**
 * Authentication middleware - validates JWT token via auth-service
 */
export const authMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
      return;
    }

    const token = authHeader.split(' ')[1];

    // Call auth service to verify token
    const authServiceUrl = process.env.AUTH_SERVICE_URL || 'http://auth-service:3001';
    const internalApiKey = process.env.INTERNAL_API_KEY;

    const response = await fetch(`${authServiceUrl}/api/v1/auth/verify-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-api-key': internalApiKey || '',
      },
      body: JSON.stringify({ token }),
    });

    const data = await response.json() as { valid?: boolean; payload?: { userId: string; role: string; sessionId?: string } };

    if (!data.valid || !data.payload) {
      logger.warn('Token verification failed', { ip: req.ip });
      res.status(401).json({
        success: false,
        error: 'Invalid or expired token',
      });
      return;
    }

    // Attach user to request
    req.user = {
      id: data.payload.userId,
      role: data.payload.role,
      sessionId: data.payload.sessionId,
    };

    next();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Authentication error', { error: message });
    res.status(500).json({
      success: false,
      error: 'Authentication service error',
    });
  }
};

/**
 * Driver ownership verification middleware
 * Ensures the driverId in the URL matches the authenticated user's driver profile
 */
export const verifyDriverOwnership = (driverIdParam: string = 'driverId') => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const requestedDriverId = req.params[driverIdParam];
    const authenticatedUserId = req.user?.id;
    const userRole = req.user?.role;

    if (!authenticatedUserId) {
      res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
      return;
    }

    // Allow admins to access any driver's data
    if (userRole === 'admin') {
      next();
      return;
    }

    // For drivers, verify that the requested driver profile belongs to this user
    if (userRole === 'driver') {
      // Check Redis cache first for driver-to-user mapping
      const cacheKey = `driver:ownership:${requestedDriverId}`;
      let ownerUserId: string | null = null;

      try {
        ownerUserId = await redis.get(cacheKey);

        if (!ownerUserId) {
          // Cache miss - query database
          const driver = await prisma.driver.findUnique({
            where: { id: requestedDriverId },
            select: { user_id: true },
          });

          if (!driver) {
            res.status(404).json({
              success: false,
              error: 'Driver profile not found',
            });
            return;
          }

          ownerUserId = driver.user_id;

          // Cache for 1 hour (only if user_id exists)
          if (ownerUserId) {
            await redis.setex(cacheKey, 3600, ownerUserId);
          }
        }

        // Verify ownership
        if (ownerUserId !== authenticatedUserId) {
          logger.warn('Unauthorized driver access attempt', {
            authenticatedUserId,
            requestedDriverId,
            ownerUserId,
            path: req.path,
            ip: req.ip,
          });
          res.status(403).json({
            success: false,
            error: 'Access denied: You can only access your own driver data',
          });
          return;
        }

        logger.debug('Driver ownership verified', {
          authenticatedUserId,
          requestedDriverId,
        });
        next();
        return;
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        logger.error('Driver ownership verification error', { error: message });
        res.status(500).json({
          success: false,
          error: 'Error verifying driver ownership',
        });
        return;
      }
    }

    logger.warn('Unauthorized driver access attempt', {
      authenticatedUserId,
      requestedDriverId,
      path: req.path,
      ip: req.ip,
    });
    res.status(403).json({
      success: false,
      error: 'Access denied: You can only access your own driver data',
    });
  };
};

/**
 * Internal service-to-service authentication
 */
export const internalApiMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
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
    });
    return;
  }

  next();
};

/**
 * Admin-only middleware
 */
export const requireAdmin = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (req.user?.role !== 'admin') {
    logger.warn('Admin access denied', {
      userId: req.user?.id,
      role: req.user?.role,
      path: req.path,
    });
    res.status(403).json({
      success: false,
      error: 'Admin access required',
    });
    return;
  }

  next();
};

/**
 * Allow driver or admin access
 */
export const requireDriverOrAdmin = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (req.user?.role !== 'admin' && req.user?.role !== 'driver') {
    logger.warn('Driver/Admin access denied', {
      userId: req.user?.id,
      role: req.user?.role,
      path: req.path,
    });
    res.status(403).json({
      success: false,
      error: 'Driver or Admin access required',
    });
    return;
  }

  next();
};
