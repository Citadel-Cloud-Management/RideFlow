import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import pino from 'pino';
import { config } from '../config';

// --- Types ---

interface JwtPayload {
  readonly sub: string;
  readonly role: string;
  readonly email?: string;
  readonly iat: number;
  readonly exp: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: {
        readonly id: string;
        readonly role: string;
        readonly email?: string;
      };
    }
  }
}

const SUPER_ADMIN_ROLE = 'SUPER_ADMIN' as const;

// --- Middleware factory ---

export function createSuperAdminGuard(logger: pino.Logger) {
  const guardLogger = logger.child({ middleware: 'superAdminGuard' });

  return (req: Request, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      guardLogger.debug({ path: req.path }, 'Missing or malformed Authorization header');
      res.status(401).json({
        success: false,
        data: null,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
      });
      return;
    }

    const token = authHeader.slice(7);

    try {
      const decoded = jwt.verify(token, config.jwt.secret) as JwtPayload;

      if (decoded.role !== SUPER_ADMIN_ROLE) {
        guardLogger.warn(
          { userId: decoded.sub, role: decoded.role, path: req.path },
          'Non-SUPER_ADMIN access attempt'
        );
        res.status(403).json({
          success: false,
          data: null,
          error: { code: 'FORBIDDEN', message: 'Super admin access required' },
        });
        return;
      }

      req.user = {
        id: decoded.sub,
        role: decoded.role,
        email: decoded.email,
      };

      next();
    } catch (error) {
      const isExpired = error instanceof jwt.TokenExpiredError;
      const code = isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN';
      const message = isExpired ? 'Token has expired' : 'Invalid authentication token';

      guardLogger.debug({ error: String(error), path: req.path }, 'JWT verification failed');
      res.status(401).json({
        success: false,
        data: null,
        error: { code, message },
      });
    }
  };
}
