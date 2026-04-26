import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { logger } from '../config/logger';

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email?: string;
        role: string;
        tenantId?: string;
      };
      requestId?: string;
    }
  }
}

export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  req.requestId = (req.headers['x-request-id'] as string) || undefined;

  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: 'Authorization token required',
      requestId: req.requestId,
    });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, config.jwtSecret) as any;

    req.user = {
      id: decoded.userId || decoded.sub,
      email: decoded.email,
      role: decoded.role,
      tenantId: decoded.tenantId,
    };

    next();
  } catch (error: any) {
    logger.warn({ error: error.message }, 'Invalid token');
    return res.status(401).json({
      success: false,
      error: 'Invalid or expired token',
      requestId: req.requestId,
    });
  }
}

export function verifyOwnership(paramName: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const resourceUserId = req.params[paramName];
    const currentUserId = req.user?.id;
    const isAdmin = ['admin', 'super_admin'].includes(req.user?.role || '');

    if (!isAdmin && resourceUserId !== currentUserId) {
      return res.status(403).json({
        success: false,
        error: 'Access denied',
        requestId: req.requestId,
      });
    }

    next();
  };
}
