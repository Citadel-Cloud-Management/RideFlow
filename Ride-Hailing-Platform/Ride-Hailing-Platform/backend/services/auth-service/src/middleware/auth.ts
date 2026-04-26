/**
 * Authentication Middleware
 */

import { Request, Response, NextFunction } from 'express';
import { tokenService } from '../services/tokenService';
import { authService } from '../services/authService';
import { JWTPayload, UserRole } from '../types';
import { AuthenticationError, AuthorizationError } from './errorHandler';
import { logger } from '../config/logger';

// Extend Express Request type
declare global {
  namespace Express {
    interface Request {
      user?: JWTPayload;
    }
  }
}

/**
 * Authenticate user from Bearer token
 */
export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      throw new AuthenticationError('No authorization header');
    }

    if (!authHeader.startsWith('Bearer ')) {
      throw new AuthenticationError('Invalid authorization header format');
    }

    const token = authHeader.substring(7);

    if (!token) {
      throw new AuthenticationError('No token provided');
    }

    // Verify token
    const payload = await tokenService.verifyAccessToken(token);

    // Verify session is still valid
    const isSessionValid = await authService.verifySession(payload);
    if (!isSessionValid) {
      throw new AuthenticationError('Session expired or revoked');
    }

    // Attach user to request
    req.user = payload;

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Optional authentication - doesn't fail if no token
 */
export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }

    const token = authHeader.substring(7);

    if (!token) {
      return next();
    }

    try {
      const payload = await tokenService.verifyAccessToken(token);
      const isSessionValid = await authService.verifySession(payload);

      if (isSessionValid) {
        req.user = payload;
      }
    } catch {
      // Ignore token errors for optional auth
      logger.debug('Optional auth token invalid');
    }

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Require specific role(s)
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AuthenticationError('Authentication required'));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(new AuthorizationError('Insufficient permissions'));
    }

    next();
  };
}

/**
 * Require admin role
 */
export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  return requireRole(UserRole.ADMIN)(req, res, next);
}

/**
 * Require driver role
 */
export function requireDriver(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  return requireRole(UserRole.DRIVER, UserRole.ADMIN)(req, res, next);
}

/**
 * Require the authenticated user to be accessing their own resource
 */
export function requireSelf(
  paramName: string = 'userId'
) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AuthenticationError('Authentication required'));
    }

    const resourceUserId = req.params[paramName];

    // Admins can access any user's resources
    if (req.user.role === UserRole.ADMIN) {
      return next();
    }

    if (req.user.userId !== resourceUserId) {
      return next(new AuthorizationError('You can only access your own resources'));
    }

    next();
  };
}

export default authenticate;
