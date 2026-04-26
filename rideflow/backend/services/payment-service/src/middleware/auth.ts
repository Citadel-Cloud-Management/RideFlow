/**
 * Payment Service Authentication & Authorization Middleware
 */

import { Request, Response, NextFunction } from 'express';
import { logger } from '../config/logger';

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
 * For production, this would call the auth service to verify the token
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
  } catch (error: any) {
    logger.error('Authentication error', { error: error.message });
    res.status(500).json({
      success: false,
      error: 'Authentication service error',
    });
  }
};

/**
 * Ownership verification middleware
 * Ensures the userId in the URL matches the authenticated user
 * Allows admins to bypass this check
 */
export const verifyOwnership = (userIdParam: string = 'userId') => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const requestedUserId = req.params[userIdParam];
    const authenticatedUserId = req.user?.id;
    const userRole = req.user?.role;

    if (!authenticatedUserId) {
      res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
      return;
    }

    // Allow admins to access any user's data
    if (userRole === 'admin') {
      next();
      return;
    }

    // Verify the requested userId matches the authenticated user
    if (requestedUserId && requestedUserId !== authenticatedUserId) {
      logger.warn('IDOR attempt blocked', {
        authenticatedUserId,
        requestedUserId,
        path: req.path,
        ip: req.ip,
      });
      res.status(403).json({
        success: false,
        error: 'Access denied: You can only access your own data',
      });
      return;
    }

    next();
  };
};

/**
 * Internal service-to-service authentication
 * For calls from other services (ride-service, etc.)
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
