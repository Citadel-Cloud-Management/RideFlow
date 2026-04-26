import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import axios from 'axios';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { AppError, UserRole, AuthUser } from '../types/index';

// ===========================================
// TYPE DEFINITIONS
// ===========================================
interface JWTPayload {
  sub: string;
  userId: string;
  email: string;
  role: UserRole;
  permissions?: string[];
  iat: number;
  exp: number;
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
        permissions: decoded.permissions,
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
          permissions: response.data.permissions,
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
export function authorize(...allowedRoles: UserRole[]) {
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
 * Require specific permission
 */
export function requirePermission(permission: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401));
      return;
    }

    // Admin always has all permissions
    if (req.user.role === 'admin') {
      next();
      return;
    }

    // Check if user has the specific permission
    if (!req.user.permissions?.includes(permission)) {
      next(new AppError(`Permission required: ${permission}`, 403));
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
        permissions: decoded.permissions,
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
 * Require admin role
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    next(new AppError('Authentication required', 401));
    return;
  }

  if (req.user.role !== 'admin') {
    next(new AppError('Admin access required', 403));
    return;
  }

  next();
}

/**
 * Require admin or analyst role
 */
export function requireAnalyticsAccess(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    next(new AppError('Authentication required', 401));
    return;
  }

  const allowedRoles: UserRole[] = ['admin', 'analyst'];
  if (!allowedRoles.includes(req.user.role)) {
    next(new AppError('Analytics access required', 403));
    return;
  }

  next();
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

// ===========================================
// VALIDATION MIDDLEWARE
// ===========================================
import { ZodSchema, ZodError } from 'zod';

/**
 * Validate request against Zod schema
 */
export function validateRequest(schema: ZodSchema) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
      });
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const messages = error.errors.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        }));

        next(new AppError('Validation failed', 400, messages));
      } else {
        next(error);
      }
    }
  };
}

/**
 * Validate request body only
 */
export function validateBody(schema: ZodSchema) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      req.body = await schema.parseAsync(req.body);
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const messages = error.errors.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        }));

        next(new AppError('Validation failed', 400, messages));
      } else {
        next(error);
      }
    }
  };
}

/**
 * Validate query parameters
 */
export function validateQuery(schema: ZodSchema) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      req.query = await schema.parseAsync(req.query);
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const messages = error.errors.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        }));

        next(new AppError('Validation failed', 400, messages));
      } else {
        next(error);
      }
    }
  };
}
