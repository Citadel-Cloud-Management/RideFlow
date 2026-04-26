import { Request, Response, NextFunction } from 'express';
import Redis from 'ioredis';
import { logger } from '../config/logger';

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

// Extend Express Request to include user and service info
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        role: string;
      };
      service?: {
        name: string;
        id: string;
      };
    }
  }
}

// JWT verification middleware
export async function verifyJWT(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'No token provided' });
      return;
    }

    const token = authHeader.substring(7);

    // In a real implementation, verify JWT token with proper secret
    // For now, we'll do a simple validation
    const decoded = await verifyToken(token);

    if (!decoded) {
      res.status(401).json({ error: 'Invalid token' });
      return;
    }

    req.user = decoded.user;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Authentication failed' });
  }
}

// API key authentication for service-to-service calls
export async function verifyApiKey(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const apiKey = req.headers['x-api-key'] as string;

    if (!apiKey) {
      res.status(401).json({ error: 'API key required' });
      return;
    }

    // Validate API key against database or environment
    const serviceInfo = await validateApiKey(apiKey);

    if (!serviceInfo) {
      res.status(401).json({ error: 'Invalid API key' });
      return;
    }

    req.service = serviceInfo;
    next();
  } catch (error) {
    res.status(401).json({ error: 'API key authentication failed' });
  }
}

// Flexible authentication - accepts either JWT or API key
export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const hasApiKey = req.headers['x-api-key'];
  const hasBearer = req.headers.authorization?.startsWith('Bearer ');

  if (hasApiKey) {
    return verifyApiKey(req, res, next);
  } else if (hasBearer) {
    return verifyJWT(req, res, next);
  } else {
    res.status(401).json({ error: 'Authentication required. Provide Bearer token or X-API-Key header' });
  }
}

// Rate limiting middleware
interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
}

export function rateLimit(config: RateLimitConfig) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Identify the client
      const identifier = req.user?.id || req.service?.id || req.ip || 'anonymous';
      const key = `ratelimit:maps:${identifier}`;

      // Get current count
      const current = await redis.get(key);
      const count = current ? parseInt(current, 10) : 0;

      if (count >= config.maxRequests) {
        const ttl = await redis.ttl(key);
        res.status(429).json({
          error: 'Rate limit exceeded',
          retryAfter: ttl > 0 ? ttl : config.windowMs / 1000,
        });
        return;
      }

      // Increment counter
      const multi = redis.multi();
      multi.incr(key);
      if (count === 0) {
        multi.expire(key, Math.floor(config.windowMs / 1000));
      }
      await multi.exec();

      // Add rate limit headers
      res.setHeader('X-RateLimit-Limit', config.maxRequests);
      res.setHeader('X-RateLimit-Remaining', config.maxRequests - count - 1);
      res.setHeader('X-RateLimit-Reset', new Date(Date.now() + config.windowMs).toISOString());

      next();
    } catch (error) {
      logger.error({ error }, 'Rate limit error');
      // Don't block request on rate limit errors
      next();
    }
  };
}

// Endpoint-specific rate limiters
export const geocodingRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 100,
});

export const routingRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 60,
});

export const autocompleteRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 200, // Higher limit for autocomplete
});

export const placesRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 80,
});

// Helper functions

async function verifyToken(token: string): Promise<{ user: any } | null> {
  // In a real implementation, use jsonwebtoken library
  // jwt.verify(token, process.env.JWT_SECRET)

  // For now, we'll do a simple check
  try {
    // Check if token is in Redis blacklist
    const isBlacklisted = await redis.get(`blacklist:${token}`);
    if (isBlacklisted) {
      return null;
    }

    // Mock decoded token - replace with actual JWT verification
    if (token.length < 10) {
      return null;
    }

    // In production, decode and verify the actual JWT
    // const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Mock user data
    return {
      user: {
        id: 'user-123',
        email: 'user@example.com',
        role: 'user',
      },
    };
  } catch (error) {
    return null;
  }
}

async function validateApiKey(apiKey: string): Promise<{ name: string; id: string } | null> {
  // In production, check against database
  // For now, validate against environment variables
  const validKeys: Record<string, { name: string; id: string }> = {
    [process.env.RIDE_SERVICE_API_KEY || 'ride-service-key']: {
      name: 'ride-service',
      id: 'service-ride',
    },
    [process.env.USER_SERVICE_API_KEY || 'user-service-key']: {
      name: 'user-service',
      id: 'service-user',
    },
    [process.env.PAYMENT_SERVICE_API_KEY || 'payment-service-key']: {
      name: 'payment-service',
      id: 'service-payment',
    },
    [process.env.ADMIN_API_KEY || 'admin-key']: {
      name: 'admin',
      id: 'service-admin',
    },
  };

  return validKeys[apiKey] || null;
}

// Role-based access control
export function requireRole(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient permissions' });
      return;
    }

    next();
  };
}

// Service-only access
export function requireService(req: Request, res: Response, next: NextFunction): void {
  if (!req.service) {
    res.status(403).json({ error: 'Service authentication required' });
    return;
  }
  next();
}
