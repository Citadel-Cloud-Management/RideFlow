import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';

export interface AuthUser {
  id: string;
  email: string;
  role: 'rider' | 'driver' | 'admin';
  iat?: number;
  exp?: number;
}

// Extend Express Request type
declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      riderId?: string;
      driverId?: string;
    }
  }
}

/**
 * JWT verification middleware
 * Verifies the JWT token in the Authorization header and attaches user to request
 */
export const authenticateToken = (req: Request, res: Response, next: NextFunction): void => {
  try {
    // Get token from Authorization header (Bearer <token>)
    const authHeader = req.headers['authorization'];
    const headerValue = Array.isArray(authHeader) ? authHeader[0] : authHeader;
    const token = headerValue && headerValue.split(' ')[1];

    if (!token) {
      res.status(401).json({
        success: false,
        error: 'Authentication required',
        message: 'No token provided',
      });
      return;
    }

    // Verify token
    jwt.verify(token, config.jwt.secret, (err: Error | null, decoded: unknown) => {
      if (err) {
        res.status(403).json({
          success: false,
          error: 'Invalid or expired token',
          message: err.message,
        });
        return;
      }

      // Attach user to request
      req.user = decoded as AuthUser;

      // Also attach specific IDs for convenience
      if (req.user.role === 'rider') {
        req.riderId = req.user.id;
      } else if (req.user.role === 'driver') {
        req.driverId = req.user.id;
      }

      next();
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: 'Authentication error',
      message: error.message,
    });
  }
};

/**
 * Optional authentication middleware
 * Attaches user if token is present, but doesn't require it
 */
export const optionalAuth = (req: Request, res: Response, next: NextFunction): void => {
  try {
    const authHeader = req.headers['authorization'];
    const headerValue = Array.isArray(authHeader) ? authHeader[0] : authHeader;
    const token = headerValue && headerValue.split(' ')[1];

    if (!token) {
      next();
      return;
    }

    jwt.verify(token, config.jwt.secret, (err: Error | null, decoded: unknown) => {
      if (!err) {
        req.user = decoded as AuthUser;
        if (req.user.role === 'rider') {
          req.riderId = req.user.id;
        } else if (req.user.role === 'driver') {
          req.driverId = req.user.id;
        }
      }
      next();
    });
  } catch (error) {
    next();
  }
};

/**
 * Role-based access control middleware
 * Ensures user has one of the required roles
 */
export const requireRole = (...allowedRoles: Array<'rider' | 'driver' | 'admin'>) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: 'Authentication required',
        message: 'User not authenticated',
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        error: 'Forbidden',
        message: `Access denied. Required role: ${allowedRoles.join(' or ')}`,
      });
      return;
    }

    next();
  };
};

/**
 * Require rider role
 */
export const requireRider = requireRole('rider');

/**
 * Require driver role
 */
export const requireDriver = requireRole('driver');

/**
 * Require admin role
 */
export const requireAdmin = requireRole('admin');

/**
 * Require rider or driver
 */
export const requireRiderOrDriver = requireRole('rider', 'driver');

/**
 * Verify resource ownership
 * Ensures the user can only access their own resources
 */
export const requireOwnership = (resourceIdParam: string = 'riderId') => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
      return;
    }

    // Admins can access all resources
    if (req.user.role === 'admin') {
      next();
      return;
    }

    // Get resource ID from params or body
    const resourceId = req.params[resourceIdParam] || req.body[resourceIdParam];

    if (!resourceId) {
      res.status(400).json({
        success: false,
        error: 'Bad request',
        message: `Missing ${resourceIdParam}`,
      });
      return;
    }

    // Check if user owns the resource
    if (req.user.id !== resourceId) {
      res.status(403).json({
        success: false,
        error: 'Forbidden',
        message: 'You can only access your own resources',
      });
      return;
    }

    next();
  };
};

/**
 * Extract rider ID from token or header
 * For backward compatibility with existing code
 */
export const extractRiderId = (req: Request, res: Response, next: NextFunction): void => {
  // First try to get from authenticated user
  if (req.user?.role === 'rider') {
    req.riderId = req.user.id;
    next();
    return;
  }

  // Fallback to header (for development/testing)
  const riderIdHeader = req.headers['x-rider-id'] as string;
  if (riderIdHeader) {
    req.riderId = riderIdHeader;
    next();
    return;
  }

  res.status(401).json({
    success: false,
    error: 'Unauthorized',
    message: 'Rider authentication required',
  });
};

/**
 * Extract driver ID from token or header
 */
export const extractDriverId = (req: Request, res: Response, next: NextFunction): void => {
  // First try to get from authenticated user
  if (req.user?.role === 'driver') {
    req.driverId = req.user.id;
    next();
    return;
  }

  // Fallback to header (for development/testing)
  const driverIdHeader = req.headers['x-driver-id'] as string;
  if (driverIdHeader) {
    req.driverId = driverIdHeader;
    next();
    return;
  }

  res.status(401).json({
    success: false,
    error: 'Unauthorized',
    message: 'Driver authentication required',
  });
};
