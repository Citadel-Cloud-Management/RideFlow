import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import axios from 'axios';
import { logger } from '../config/logger';

// ===========================================
// TYPE DEFINITIONS
// ===========================================

interface JWTPayload {
  sub: string;
  userId: string;
  email: string;
  role: 'rider' | 'driver' | 'admin';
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
      };
    }
  }
}

// ===========================================
// CONFIGURATION
// ===========================================

const JWT_SECRET = process.env.JWT_SECRET || 'rideflow-jwt-secret';
const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || 'http://auth-service:3000';

// ===========================================
// ERROR CLASS
// ===========================================

export class AuthError extends Error {
  constructor(
    message: string,
    public statusCode: number = 401
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

// ===========================================
// AUTH MIDDLEWARE
// ===========================================

/**
 * Authenticate user from JWT token
 * CRITICAL: This middleware MUST be applied to all sensitive routes
 */
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const token = authHeader.replace('Bearer ', '');

    try {
      // Verify JWT locally first
      const decoded = jwt.verify(token, JWT_SECRET) as JWTPayload;

      req.user = {
        id: decoded.sub || decoded.userId,
        email: decoded.email,
        role: decoded.role,
      };

      next();
    } catch (jwtError) {
      // If local verification fails, try auth service
      try {
        const response = await axios.post(
          `${AUTH_SERVICE_URL}/api/v1/auth/verify`,
          {},
          {
            headers: { Authorization: `Bearer ${token}` },
            timeout: 5000,
          }
        );

        req.user = {
          id: response.data.userId,
          email: response.data.email,
          role: response.data.role,
        };

        next();
      } catch (authError) {
        logger.error({ error: authError }, 'Token verification failed');
        res.status(401).json({ error: 'Invalid or expired token' });
      }
    }
  } catch (error) {
    logger.error({ error }, 'Authentication error');
    res.status(500).json({ error: 'Authentication failed' });
  }
}

/**
 * Authorize user based on role
 */
export function authorize(...allowedRoles: Array<'rider' | 'driver' | 'admin'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'Not authorized to access this resource' });
      return;
    }

    next();
  };
}

/**
 * Verify user owns the driver resource or is admin
 * CRITICAL: Prevents IDOR vulnerabilities
 */
export function authorizeDriverOwnership() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    // Admins can access any driver
    if (req.user.role === 'admin') {
      next();
      return;
    }

    // For routes with :driverId, we need to verify ownership
    const driverId = req.params.driverId;

    if (driverId) {
      // Import dynamically to avoid circular dependency
      const { driverService } = await import('../services/driverService');

      try {
        const driver = await driverService.getDriver(driverId);

        if (!driver) {
          res.status(404).json({ error: 'Driver not found' });
          return;
        }

        // Check if the authenticated user owns this driver profile
        if (driver.userId !== req.user.id) {
          logger.warn(
            { userId: req.user.id, driverId, ownerId: driver.userId },
            'Unauthorized driver access attempt'
          );
          res.status(403).json({ error: 'Not authorized to access this driver profile' });
          return;
        }
      } catch (error) {
        logger.error({ error, driverId }, 'Error checking driver ownership');
        res.status(500).json({ error: 'Failed to verify ownership' });
        return;
      }
    }

    next();
  };
}

/**
 * For routes that use userId parameter - verify it matches authenticated user
 */
export function authorizeUserIdParam() {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const userId = req.params.userId;

    // Admins can access any user's data
    if (req.user.role === 'admin') {
      next();
      return;
    }

    // Regular users can only access their own data
    if (userId && userId !== req.user.id) {
      logger.warn(
        { authenticatedUserId: req.user.id, requestedUserId: userId },
        'Unauthorized user data access attempt'
      );
      res.status(403).json({ error: 'Not authorized to access this user\'s data' });
      return;
    }

    next();
  };
}

/**
 * Optional authentication - doesn't fail if no token
 */
export async function optionalAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next();
      return;
    }

    const token = authHeader.replace('Bearer ', '');

    try {
      const decoded = jwt.verify(token, JWT_SECRET) as JWTPayload;

      req.user = {
        id: decoded.sub || decoded.userId,
        email: decoded.email,
        role: decoded.role,
      };
    } catch (error) {
      // Token invalid but that's okay for optional auth
      logger.debug('Optional auth token invalid');
    }

    next();
  } catch (error) {
    next(error);
  }
}
