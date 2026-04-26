import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import axios from 'axios';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { AppError } from './errorHandler';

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
// AUTH MIDDLEWARE
// ===========================================

/**
 * Authenticate user from JWT token
 */
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required', 401);
    }

    const token = authHeader.replace('Bearer ', '');

    try {
      // Verify JWT locally first
      const decoded = jwt.verify(token, config.server.jwtSecret) as JWTPayload;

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
          `${config.services.auth}/api/v1/auth/verify`,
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
        throw new AppError('Invalid or expired token', 401);
      }
    }
  } catch (error) {
    next(error);
  }
}

/**
 * Authorize user based on role
 */
export function authorize(...allowedRoles: Array<'rider' | 'driver' | 'admin'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError('Not authorized to access this resource', 403));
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
      const decoded = jwt.verify(token, config.server.jwtSecret) as JWTPayload;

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

/**
 * Verify user owns the resource or is admin
 */
export function authorizeOwnerOrAdmin(userIdField: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401));
      return;
    }

    const resourceUserId = req.params[userIdField] || req.body[userIdField];

    if (req.user.role === 'admin' || req.user.id === resourceUserId) {
      next();
      return;
    }

    next(new AppError('Not authorized to access this resource', 403));
  };
}

/**
 * Rate limiting per user
 */
const userRequestCounts = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const userId = req.user?.id || req.ip || 'anonymous';
    const now = Date.now();

    const userLimit = userRequestCounts.get(userId);

    if (!userLimit || userLimit.resetAt < now) {
      userRequestCounts.set(userId, {
        count: 1,
        resetAt: now + windowMs,
      });
      next();
      return;
    }

    if (userLimit.count >= maxRequests) {
      next(new AppError('Too many requests, please try again later', 429));
      return;
    }

    userLimit.count++;
    next();
  };
}

// Cleanup old rate limit entries periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, value] of userRequestCounts.entries()) {
    if (value.resetAt < now) {
      userRequestCounts.delete(key);
    }
  }
}, 60000);
