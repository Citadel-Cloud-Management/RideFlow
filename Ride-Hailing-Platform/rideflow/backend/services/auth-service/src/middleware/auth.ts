/**
 * Authentication Middleware
 */

import { Request, Response, NextFunction } from 'express';
import { tokenService } from '../services/tokenService';
import { authService } from '../services/authService';
import { JWTPayload, UserRole } from '../types';
import { AuthenticationError, AuthorizationError } from './errorHandler';
import { logger } from '../config/logger';

// Cookie name for httpOnly access token
const ACCESS_TOKEN_COOKIE_NAME = 'rf_access_token';

// Extend Express Request type
declare global {
  namespace Express {
    interface Request {
      user?: JWTPayload;
    }
  }
}

/**
 * Extract token from request (checks Authorization header first, then cookies)
 */
function extractToken(req: Request): string | null {
  // First, check Authorization header
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    if (token) {
      return token;
    }
  }

  // Fall back to httpOnly cookie
  const cookieToken = req.cookies?.[ACCESS_TOKEN_COOKIE_NAME];
  if (cookieToken) {
    return cookieToken;
  }

  return null;
}

/**
 * Authenticate user from Bearer token or httpOnly cookie
 */
export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractToken(req);

    if (!token) {
      throw new AuthenticationError('No authentication token provided');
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
    const token = extractToken(req);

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
