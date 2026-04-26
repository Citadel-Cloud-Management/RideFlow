import { Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { Redis } from 'ioredis';
import { logger } from '../utils/logger';

interface TokenPayload {
  userId: string;
  email: string;
  role: 'rider' | 'driver' | 'admin';
  sessionId?: string;
  iat: number;
  exp: number;
}

declare module 'socket.io' {
  interface SocketData {
    user: {
      userId: string;
      email: string;
      role: 'rider' | 'driver' | 'admin';
      sessionId?: string;
    };
  }
}

/**
 * Creates WebSocket authentication middleware with JWT verification and Redis session validation
 * Enhanced with token blacklist checking and connection logging
 * @param redis - Redis client for session validation
 * @param jwtSecret - Secret key for JWT verification
 * @returns Socket.IO middleware function
 */
export const createSocketAuthMiddleware = (redis: Redis, jwtSecret: string) => {
  return async (socket: Socket, next: (err?: Error) => void) => {
    const clientIP = socket.handshake.address;
    const connectionTime = Date.now();

    try {
      // Extract token from auth or query parameters
      const token = socket.handshake.auth.token ||
                   socket.handshake.query.token ||
                   socket.handshake.headers.authorization?.replace('Bearer ', '');

      if (!token) {
        logger.warn('WebSocket auth event', {
          ip: clientIP,
          event: 'ws_auth_failed',
          reason: 'no_token',
        }, 'WebSocket connection attempt without token');
        return next(new Error('Authentication required'));
      }

      // Verify JWT token
      let decoded: TokenPayload;
      try {
        decoded = jwt.verify(token as string, jwtSecret) as TokenPayload;
      } catch (error) {
        if (error instanceof jwt.TokenExpiredError) {
          logger.warn('WebSocket auth event', {
            ip: clientIP,
            event: 'ws_auth_failed',
            reason: 'token_expired',
          }, 'WebSocket connection with expired token');
          return next(new Error('Token expired'));
        }
        if (error instanceof jwt.JsonWebTokenError) {
          logger.warn('WebSocket auth event', {
            ip: clientIP,
            event: 'ws_auth_failed',
            reason: 'invalid_token',
          }, 'WebSocket connection with invalid token');
          return next(new Error('Invalid token'));
        }
        logger.error('WebSocket token verification error', { ip: clientIP, error });
        return next(new Error('Authentication failed'));
      }

      // Check if token is blacklisted (e.g., user logged out)
      try {
        const tokenHash = Buffer.from(token as string).toString('base64').slice(0, 32);
        const isBlacklisted = await redis.exists(`token:blacklist:${tokenHash}`);
        if (isBlacklisted) {
          logger.warn('WebSocket auth event', {
            ip: clientIP,
            userId: decoded.userId,
            event: 'ws_auth_failed',
            reason: 'token_blacklisted',
          }, 'WebSocket connection with blacklisted token');
          return next(new Error('Token has been revoked'));
        }
      } catch (redisError) {
        // Log but don't block - graceful degradation
        logger.error('Redis error during token blacklist check', { error: redisError });
      }

      // Check if user account is locked
      try {
        const lockKey = `account:locked:${decoded.userId}`;
        const isLocked = await redis.exists(lockKey);
        if (isLocked) {
          logger.warn('WebSocket auth event', {
            ip: clientIP,
            userId: decoded.userId,
            event: 'ws_auth_failed',
            reason: 'account_locked',
          }, 'WebSocket connection attempt from locked account');
          return next(new Error('Account is temporarily locked'));
        }
      } catch (redisError) {
        logger.error('Redis error during account lock check', { error: redisError });
      }

      // Validate session in Redis if sessionId exists
      if (decoded.sessionId) {
        try {
          const sessionKey = `session:${decoded.userId}:${decoded.sessionId}`;
          const sessionExists = await redis.exists(sessionKey);

          if (!sessionExists) {
            logger.warn(`WebSocket connection with expired/invalid session: userId=${decoded.userId}, sessionId=${decoded.sessionId}`);
            return next(new Error('Session expired or invalid'));
          }

          // Optionally validate session data
          const sessionData = await redis.get(sessionKey);
          if (sessionData) {
            try {
              const session = JSON.parse(sessionData);
              if (session.userId && session.userId !== decoded.userId) {
                logger.warn(`Session userId mismatch: expected=${decoded.userId}, found=${session.userId}`);
                return next(new Error('Invalid session'));
              }
            } catch (parseError) {
              logger.error('Error parsing session data from Redis:', parseError);
              // Continue anyway - data corruption shouldn't block valid tokens
            }
          }
        } catch (redisError) {
          logger.error('Redis error during session validation:', redisError);
          // Graceful degradation: allow connection if Redis is temporarily unavailable
          logger.warn('Allowing WebSocket connection without session validation due to Redis error');
        }
      }

      // Attach user data to socket
      socket.data.user = {
        userId: decoded.userId,
        email: decoded.email,
        role: decoded.role,
        sessionId: decoded.sessionId,
      };

      // Join user-specific room for targeted messages
      socket.join(`user:${decoded.userId}`);

      // Join role-specific room for broadcasting to all users with same role
      socket.join(`role:${decoded.role}`);

      logger.info(`WebSocket authenticated: socketId=${socket.id}, userId=${decoded.userId}, role=${decoded.role}`);
      next();
    } catch (error) {
      logger.error('WebSocket authentication error:', error);
      next(new Error('Authentication failed'));
    }
  };
};

/**
 * Rate limiting for socket connections per IP
 * Tracks connection attempts and blocks excessive connections
 */
export class SocketRateLimiter {
  private connections: Map<string, { count: number; firstAttempt: number }> = new Map();
  private readonly maxConnectionsPerIP: number;
  private readonly windowMs: number;

  constructor(maxConnectionsPerIP: number = 10, windowMs: number = 60000) {
    this.maxConnectionsPerIP = maxConnectionsPerIP;
    this.windowMs = windowMs;

    // Clean up old entries every minute
    setInterval(() => this.cleanup(), 60000);
  }

  /**
   * Check if IP should be rate limited
   */
  check(ip: string): boolean {
    const now = Date.now();
    const record = this.connections.get(ip);

    if (!record) {
      this.connections.set(ip, { count: 1, firstAttempt: now });
      return false; // Not rate limited
    }

    // Reset if window has passed
    if (now - record.firstAttempt > this.windowMs) {
      this.connections.set(ip, { count: 1, firstAttempt: now });
      return false;
    }

    // Increment and check limit
    record.count++;
    if (record.count > this.maxConnectionsPerIP) {
      logger.warn(`Rate limit exceeded for IP: ${ip} (${record.count} connections in ${this.windowMs}ms)`);
      return true; // Rate limited
    }

    return false;
  }

  /**
   * Clean up expired entries
   */
  private cleanup(): void {
    const now = Date.now();
    for (const [ip, record] of this.connections.entries()) {
      if (now - record.firstAttempt > this.windowMs) {
        this.connections.delete(ip);
      }
    }
  }

  /**
   * Get current stats
   */
  getStats(): { totalIPs: number; connections: Map<string, number> } {
    const connections = new Map<string, number>();
    for (const [ip, record] of this.connections.entries()) {
      connections.set(ip, record.count);
    }
    return { totalIPs: this.connections.size, connections };
  }
}

/**
 * Rate limiting for socket events per connection
 * Tracks event emissions per socket and throttles excessive activity
 */
export class SocketEventRateLimiter {
  private events: Map<string, { count: number; firstEvent: number }> = new Map();
  private readonly maxEventsPerSocket: number;
  private readonly windowMs: number;

  constructor(maxEventsPerSocket: number = 100, windowMs: number = 60000) {
    this.maxEventsPerSocket = maxEventsPerSocket;
    this.windowMs = windowMs;

    // Clean up old entries every minute
    setInterval(() => this.cleanup(), 60000);
  }

  /**
   * Check if socket should be rate limited for event
   */
  check(socketId: string, eventName: string): boolean {
    const now = Date.now();
    const key = `${socketId}:${eventName}`;
    const record = this.events.get(key);

    if (!record) {
      this.events.set(key, { count: 1, firstEvent: now });
      return false;
    }

    // Reset if window has passed
    if (now - record.firstEvent > this.windowMs) {
      this.events.set(key, { count: 1, firstEvent: now });
      return false;
    }

    // Increment and check limit
    record.count++;
    if (record.count > this.maxEventsPerSocket) {
      logger.warn(`Event rate limit exceeded: socketId=${socketId}, event=${eventName} (${record.count} events in ${this.windowMs}ms)`);
      return true;
    }

    return false;
  }

  /**
   * Clean up expired entries
   */
  private cleanup(): void {
    const now = Date.now();
    for (const [key, record] of this.events.entries()) {
      if (now - record.firstEvent > this.windowMs) {
        this.events.delete(key);
      }
    }
  }

  /**
   * Get current stats
   */
  getStats(): { totalKeys: number } {
    return { totalKeys: this.events.size };
  }
}

/**
 * Authorization helper to check if socket user has required role
 */
export const requireRole = (socket: Socket, allowedRoles: Array<'rider' | 'driver' | 'admin'>): boolean => {
  const userRole = socket.data.user?.role;
  if (!userRole || !allowedRoles.includes(userRole)) {
    logger.warn(`Unauthorized socket event: socketId=${socket.id}, userId=${socket.data.user?.userId}, role=${userRole}, requiredRoles=${allowedRoles.join(',')}`);
    return false;
  }
  return true;
};

/**
 * Authorization helper to check if socket user is the resource owner
 */
export const requireOwnership = (socket: Socket, resourceUserId: string): boolean => {
  const userId = socket.data.user?.userId;
  if (userId !== resourceUserId) {
    logger.warn(`Ownership check failed: socketId=${socket.id}, userId=${userId}, resourceUserId=${resourceUserId}`);
    return false;
  }
  return true;
};
