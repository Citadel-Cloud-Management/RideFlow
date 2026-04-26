import { Request, Response, NextFunction } from 'express';
import { UserType } from '@prisma/client';
import { logger } from '../config/logger';

/**
 * JWT authentication middleware
 * In production, this would verify actual JWT tokens
 * For now, it extracts user info from headers for inter-service communication
 */

export interface AuthenticatedRequest extends Request {
  userId?: string;
  userType?: UserType;
  user?: {
    id: string;
    type: UserType;
    email?: string;
    name?: string;
  };
}

/**
 * Authentication middleware - validates user authentication
 * Checks for JWT token or service-to-service authentication headers
 */
export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    const userId = req.headers['x-user-id'] as string;
    const userType = (req.headers['x-user-type'] as string) || 'RIDER';

    // Check for Bearer token (JWT)
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);

      // In production, verify JWT token here:
      // const decoded = jwt.verify(token, process.env.JWT_SECRET);
      // (req as AuthenticatedRequest).userId = decoded.userId;
      // (req as AuthenticatedRequest).userType = decoded.userType;

      // For now, mock validation
      if (token && token.length > 10) {
        // Mock: extract user from token (in production, decode JWT)
        (req as AuthenticatedRequest).userId = userId || 'user-from-token';
        (req as AuthenticatedRequest).userType = userType as UserType;
        (req as AuthenticatedRequest).user = {
          id: userId || 'user-from-token',
          type: userType as UserType,
        };
        return next();
      }
    }

    // Check for service-to-service headers (from API Gateway)
    if (userId) {
      (req as AuthenticatedRequest).userId = userId;
      (req as AuthenticatedRequest).userType = userType as UserType;
      (req as AuthenticatedRequest).user = {
        id: userId,
        type: userType as UserType,
      };
      return next();
    }

    // No valid authentication found
    res.status(401).json({
      error: 'Unauthorized',
      message: 'Authentication required. Please provide a valid token.',
    });
  } catch (error) {
    logger.error({ error }, 'Authentication error');
    res.status(401).json({
      error: 'Unauthorized',
      message: 'Invalid or expired token',
    });
  }
};

/**
 * Optional authentication - doesn't fail if no auth provided
 * Useful for endpoints that can work with or without authentication
 */
export const optionalAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    const userId = req.headers['x-user-id'] as string;
    const userType = (req.headers['x-user-type'] as string) || 'RIDER';

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      if (token && token.length > 10) {
        (req as AuthenticatedRequest).userId = userId || 'user-from-token';
        (req as AuthenticatedRequest).userType = userType as UserType;
        (req as AuthenticatedRequest).user = {
          id: userId || 'user-from-token',
          type: userType as UserType,
        };
      }
    } else if (userId) {
      (req as AuthenticatedRequest).userId = userId;
      (req as AuthenticatedRequest).userType = userType as UserType;
      (req as AuthenticatedRequest).user = {
        id: userId,
        type: userType as UserType,
      };
    }

    // Always proceed, even without auth
    next();
  } catch (error) {
    // Log error but don't fail the request
    logger.error({ error }, 'Optional auth error');
    next();
  }
};

/**
 * Role-based authorization middleware
 * Ensures user has required role/type
 */
export const authorize = (...allowedTypes: UserType[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const authReq = req as AuthenticatedRequest;

    if (!authReq.userId || !authReq.userType) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Authentication required',
      });
      return;
    }

    if (!allowedTypes.includes(authReq.userType)) {
      res.status(403).json({
        error: 'Forbidden',
        message: `This endpoint requires ${allowedTypes.join(' or ')} role`,
      });
      return;
    }

    next();
  };
};

/**
 * Service-to-service authentication
 * Validates requests from other microservices
 */
export const serviceAuth = (req: Request, res: Response, next: NextFunction): void => {
  const serviceKey = req.headers['x-service-key'] as string;
  const expectedKey = process.env.SERVICE_API_KEY || 'dev-service-key';

  if (!serviceKey || serviceKey !== expectedKey) {
    res.status(401).json({
      error: 'Unauthorized',
      message: 'Invalid service credentials',
    });
    return;
  }

  next();
};

/**
 * Extract user info helper
 */
export const getUserFromRequest = (req: Request): { userId: string; userType: UserType } | null => {
  const authReq = req as AuthenticatedRequest;
  if (authReq.userId && authReq.userType) {
    return {
      userId: authReq.userId,
      userType: authReq.userType,
    };
  }
  return null;
};
