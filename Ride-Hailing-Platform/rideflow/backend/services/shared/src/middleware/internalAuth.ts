/**
 * Internal Service Authentication Middleware
 * Validates requests between internal microservices using shared secrets
 */

import { Request, Response, NextFunction } from 'express';

interface InternalAuthConfig {
  serviceSecret: string;
  serviceName?: string;
}

declare global {
  namespace Express {
    interface Request {
      internalService?: {
        name: string;
        authenticated: boolean;
      };
    }
  }
}

/**
 * Creates internal service authentication middleware
 * Validates X-Internal-Service-Key header against the service secret
 */
export const createInternalAuthMiddleware = (config: InternalAuthConfig) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const serviceKey = req.headers['x-internal-service-key'] as string;
    const serviceName = req.headers['x-service-name'] as string;

    if (!serviceKey) {
      res.status(401).json({
        success: false,
        error: 'Internal service authentication required',
        code: 'INTERNAL_AUTH_REQUIRED',
      });
      return;
    }

    if (serviceKey !== config.serviceSecret) {
      res.status(403).json({
        success: false,
        error: 'Invalid internal service credentials',
        code: 'INVALID_SERVICE_KEY',
      });
      return;
    }

    req.internalService = {
      name: serviceName || 'unknown',
      authenticated: true,
    };

    next();
  };
};

/**
 * Simple internal auth middleware using environment variable
 * Uses INTERNAL_SERVICE_SECRET from environment
 */
export const internalAuthMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const serviceSecret = process.env.INTERNAL_SERVICE_SECRET;

  if (!serviceSecret) {
    console.error('INTERNAL_SERVICE_SECRET environment variable not configured');
    res.status(500).json({
      success: false,
      error: 'Service authentication not configured',
      code: 'AUTH_NOT_CONFIGURED',
    });
    return;
  }

  const serviceKey = req.headers['x-internal-service-key'] as string;
  const serviceName = req.headers['x-service-name'] as string;

  if (!serviceKey) {
    res.status(401).json({
      success: false,
      error: 'Internal service authentication required',
      code: 'INTERNAL_AUTH_REQUIRED',
    });
    return;
  }

  if (serviceKey !== serviceSecret) {
    res.status(403).json({
      success: false,
      error: 'Invalid internal service credentials',
      code: 'INVALID_SERVICE_KEY',
    });
    return;
  }

  req.internalService = {
    name: serviceName || 'unknown',
    authenticated: true,
  };

  next();
};

/**
 * Optional internal auth - allows request through but marks if authenticated
 * Useful for endpoints that can be accessed internally or via API gateway
 */
export const optionalInternalAuth = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const serviceSecret = process.env.INTERNAL_SERVICE_SECRET;
  const serviceKey = req.headers['x-internal-service-key'] as string;
  const serviceName = req.headers['x-service-name'] as string;

  if (serviceKey && serviceSecret && serviceKey === serviceSecret) {
    req.internalService = {
      name: serviceName || 'unknown',
      authenticated: true,
    };
  }

  next();
};

/**
 * Admin or internal service auth - allows either admin JWT or internal service key
 */
export const adminOrInternalAuth = (adminAuthFn: (req: Request, res: Response, next: NextFunction) => void) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const serviceKey = req.headers['x-internal-service-key'] as string;
    const serviceSecret = process.env.INTERNAL_SERVICE_SECRET;

    // Check for internal service auth first
    if (serviceKey && serviceSecret && serviceKey === serviceSecret) {
      req.internalService = {
        name: (req.headers['x-service-name'] as string) || 'unknown',
        authenticated: true,
      };
      next();
      return;
    }

    // Fall back to admin auth
    adminAuthFn(req, res, next);
  };
};
