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
// AUTH MIDDLEWARE
// ===========================================

/**
 * Authenticate user from JWT token
 * CRITICAL: This middleware MUST be applied to all payment-related routes
 */
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ success: false, error: 'Authentication required' });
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
        res.status(401).json({ success: false, error: 'Invalid or expired token' });
      }
    }
  } catch (error) {
    logger.error({ error }, 'Authentication error');
    res.status(500).json({ success: false, error: 'Authentication failed' });
  }
}

/**
 * Authorize user based on role
 */
export function authorize(...allowedRoles: Array<'rider' | 'driver' | 'admin'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Authentication required' });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ success: false, error: 'Not authorized to access this resource' });
      return;
    }

    next();
  };
}

/**
 * CRITICAL: Verify user ID in URL matches authenticated user (IDOR prevention)
 * This middleware prevents users from accessing other users' payment data
 */
export function authorizeUserIdParam() {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Authentication required' });
      return;
    }

    const userId = req.params.userId;

    // Admins can access any user's data
    if (req.user.role === 'admin') {
      next();
      return;
    }

    // Regular users can only access their own payment data
    if (userId && userId !== req.user.id) {
      logger.warn(
        { authenticatedUserId: req.user.id, requestedUserId: userId },
        'IDOR attempt detected - user tried to access another user\'s payment data'
      );
      res.status(403).json({
        success: false,
        error: 'Not authorized to access this user\'s payment data'
      });
      return;
    }

    next();
  };
}

/**
 * Inject authenticated user ID into request
 * Use this instead of x-user-id header
 */
export function injectAuthenticatedUserId() {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Authentication required' });
      return;
    }

    // Override any userId in body or headers with authenticated user's ID
    // This prevents users from spoofing their ID
    req.body.userId = req.user.id;
    req.headers['x-user-id'] = req.user.id;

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
      logger.debug('Optional auth token invalid');
    }

    next();
  } catch (error) {
    next(error);
  }
}
