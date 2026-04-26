/**
 * CSRF Protection Middleware
 * Implements double-submit cookie pattern for CSRF protection
 */

import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

const CSRF_TOKEN_COOKIE = 'csrf_token';
const CSRF_TOKEN_HEADER = 'x-csrf-token';
const CSRF_TOKEN_LENGTH = 32;

interface CSRFOptions {
  // Skip CSRF check for these methods (safe methods)
  safeMethods?: string[];
  // Skip CSRF check for these paths (e.g., webhooks)
  excludePaths?: string[];
  // Token expiry in seconds
  tokenExpiry?: number;
}

const defaultOptions: CSRFOptions = {
  safeMethods: ['GET', 'HEAD', 'OPTIONS'],
  excludePaths: [],
  tokenExpiry: 3600, // 1 hour
};

/**
 * Generate a cryptographically secure CSRF token
 */
export function generateCSRFToken(): string {
  return crypto.randomBytes(CSRF_TOKEN_LENGTH).toString('hex');
}

/**
 * CSRF protection middleware factory
 */
export function csrfProtection(options: CSRFOptions = {}) {
  const opts = { ...defaultOptions, ...options };

  return (req: Request, res: Response, next: NextFunction): void => {
    // Skip for safe methods
    if (opts.safeMethods?.includes(req.method)) {
      return next();
    }

    // Skip for excluded paths
    if (opts.excludePaths?.some((path) => req.path.startsWith(path))) {
      return next();
    }

    // Skip for internal API calls (service-to-service)
    if (req.headers['x-internal-api-key']) {
      return next();
    }

    // Get token from cookie
    const cookieToken = req.cookies?.[CSRF_TOKEN_COOKIE];

    // Get token from header
    const headerToken = req.headers[CSRF_TOKEN_HEADER] as string;

    // Validate tokens exist and match
    if (!cookieToken || !headerToken) {
      res.status(403).json({
        success: false,
        error: {
          code: 'CSRF_TOKEN_MISSING',
          message: 'CSRF token missing',
        },
      });
      return;
    }

    // Timing-safe comparison to prevent timing attacks
    try {
      const cookieBuffer = Buffer.from(cookieToken);
      const headerBuffer = Buffer.from(headerToken);

      if (
        cookieBuffer.length !== headerBuffer.length ||
        !crypto.timingSafeEqual(cookieBuffer, headerBuffer)
      ) {
        res.status(403).json({
          success: false,
          error: {
            code: 'CSRF_TOKEN_INVALID',
            message: 'CSRF token invalid',
          },
        });
        return;
      }
    } catch {
      res.status(403).json({
        success: false,
        error: {
          code: 'CSRF_TOKEN_INVALID',
          message: 'CSRF token invalid',
        },
      });
      return;
    }

    next();
  };
}

/**
 * Middleware to generate and set CSRF token cookie
 * Should be used on routes that need to provide a token (e.g., page loads)
 */
export function setCSRFToken(options: CSRFOptions = {}) {
  const opts = { ...defaultOptions, ...options };

  return (_req: Request, res: Response, next: NextFunction): void => {
    const token = generateCSRFToken();

    // Set CSRF token in a non-httpOnly cookie so JavaScript can read it
    res.cookie(CSRF_TOKEN_COOKIE, token, {
      httpOnly: false, // Allow JS to read for header submission
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: (opts.tokenExpiry || 3600) * 1000,
      path: '/',
    });

    next();
  };
}

/**
 * Express route handler to get a new CSRF token
 * Frontend should call this on app init and store the token
 */
export function csrfTokenHandler(_req: Request, res: Response): void {
  const token = generateCSRFToken();

  res.cookie(CSRF_TOKEN_COOKIE, token, {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 3600 * 1000,
    path: '/',
  });

  res.json({
    success: true,
    data: { csrfToken: token },
  });
}

export default csrfProtection;
