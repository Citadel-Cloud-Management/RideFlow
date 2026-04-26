import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { AdminPermission, AdminRole } from '../types/index';

interface AdminJWTPayload {
  adminId: string;
  role: AdminRole;
  permissions: AdminPermission[];
}

declare global {
  namespace Express {
    interface Request {
      admin?: {
        id: string;
        role: AdminRole;
        permissions: AdminPermission[];
      };
    }
  }
}

export const adminAuthMiddleware = async (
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

    try {
      const decoded = jwt.verify(token, config.jwt.adminSecret) as AdminJWTPayload;

      req.admin = {
        id: decoded.adminId,
        role: decoded.role,
        permissions: decoded.permissions,
      };

      next();
    } catch (jwtError) {
      logger.debug({ error: jwtError }, 'Invalid admin JWT token');
      res.status(401).json({
        success: false,
        error: 'Invalid or expired token',
      });
    }
  } catch (error) {
    logger.error({ error }, 'Admin auth middleware error');
    res.status(500).json({
      success: false,
      error: 'Authentication error',
    });
  }
};

export const requirePermission = (...permissions: AdminPermission[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.admin) {
      res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
      return;
    }

    const hasPermission = permissions.some((p) => req.admin!.permissions.includes(p));

    if (!hasPermission) {
      res.status(403).json({
        success: false,
        error: 'Insufficient permissions',
      });
      return;
    }

    next();
  };
};

export const requireRole = (...roles: AdminRole[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.admin) {
      res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
      return;
    }

    if (!roles.includes(req.admin.role)) {
      res.status(403).json({
        success: false,
        error: 'Insufficient permissions',
      });
      return;
    }

    next();
  };
};
