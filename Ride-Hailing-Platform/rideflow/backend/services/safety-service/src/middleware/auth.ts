import { Request, Response, NextFunction } from 'express';
import Redis from 'ioredis';

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

export interface AuthenticatedRequest extends Request {
  userId: string;
  userType: 'RIDER' | 'DRIVER' | 'ADMIN';
  role?: string;
}

/**
 * Authentication middleware
 * Verifies user identity from headers or JWT token
 */
export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // Extract user info from headers (set by API Gateway)
    const userId = req.headers['x-user-id'] as string;
    const userType = req.headers['x-user-type'] as string;
    const role = req.headers['x-user-role'] as string;

    // Alternative: Extract from JWT token
    const authHeader = req.headers['authorization'];
    if (!userId && authHeader) {
      // In production, verify JWT and extract user info
      // const token = authHeader.replace('Bearer ', '');
      // const decoded = jwt.verify(token, process.env.JWT_SECRET);
      // userId = decoded.userId;
      // userType = decoded.userType;
    }

    if (!userId) {
      res.status(401).json({
        success: false,
        error: 'Unauthorized',
        message: 'Authentication required',
      });
      return;
    }

    // Validate user type
    if (!['RIDER', 'DRIVER', 'ADMIN'].includes(userType)) {
      res.status(400).json({
        success: false,
        error: 'Invalid user type',
      });
      return;
    }

    // Check if user is blocked/suspended
    const isBlocked = await redis.get(`user:${userId}:blocked`);
    if (isBlocked) {
      res.status(403).json({
        success: false,
        error: 'Account suspended',
        message: 'Your account has been suspended. Please contact support.',
      });
      return;
    }

    // Attach user info to request
    (req as AuthenticatedRequest).userId = userId;
    (req as AuthenticatedRequest).userType = userType as any;
    (req as AuthenticatedRequest).role = role;

    next();
  } catch (error) {
    console.error('Authentication error:', error);
    res.status(401).json({
      success: false,
      error: 'Authentication failed',
    });
  }
};

/**
 * Admin-only middleware
 * Restricts access to admin users only
 */
export const requireAdmin = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const authReq = req as AuthenticatedRequest;

  if (authReq.userType !== 'ADMIN' && authReq.role !== 'ADMIN') {
    res.status(403).json({
      success: false,
      error: 'Forbidden',
      message: 'Admin access required',
    });
    return;
  }

  next();
};

/**
 * Optional authentication
 * Extracts user info if present but doesn't require it
 */
export const optionalAuth = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const userId = req.headers['x-user-id'] as string;
  const userType = req.headers['x-user-type'] as string;

  if (userId && userType) {
    (req as AuthenticatedRequest).userId = userId;
    (req as AuthenticatedRequest).userType = userType as any;
  }

  next();
};

/**
 * Validate user owns the resource
 */
export const requireOwnership = (resourceUserIdParam: string = 'userId') => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const authReq = req as AuthenticatedRequest;
    const resourceUserId = req.params[resourceUserIdParam] || req.body[resourceUserIdParam];

    // Admins can access any resource
    if (authReq.userType === 'ADMIN' || authReq.role === 'ADMIN') {
      next();
      return;
    }

    // User must own the resource
    if (resourceUserId !== authReq.userId) {
      res.status(403).json({
        success: false,
        error: 'Forbidden',
        message: 'You do not have permission to access this resource',
      });
      return;
    }

    next();
  };
};
