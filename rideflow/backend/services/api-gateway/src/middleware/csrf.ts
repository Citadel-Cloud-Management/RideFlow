import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

const CSRF_TOKEN_HEADER = 'x-csrf-token';
const CSRF_TOKEN_COOKIE = 'csrf-token';
const TOKEN_LENGTH = 32;

// Generate CSRF token
export function generateCsrfToken(): string {
  return crypto.randomBytes(TOKEN_LENGTH).toString('hex');
}

// CSRF middleware
export function csrfProtection(options: {
  excludePaths?: string[];
  excludeMethods?: string[];
} = {}) {
  const excludePaths = options.excludePaths || ['/api/v1/auth/login', '/api/v1/auth/register', '/api/webhooks'];
  const excludeMethods = options.excludeMethods || ['GET', 'HEAD', 'OPTIONS'];

  return (req: Request, res: Response, next: NextFunction) => {
    // Skip for excluded methods
    if (excludeMethods.includes(req.method)) {
      return next();
    }

    // Skip for excluded paths
    if (excludePaths.some(path => req.path.startsWith(path))) {
      return next();
    }

    // Skip for API requests with Bearer token (mobile apps)
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return next();
    }

    // Validate CSRF token for web requests
    const tokenFromHeader = req.headers[CSRF_TOKEN_HEADER] as string;
    const tokenFromCookie = req.cookies[CSRF_TOKEN_COOKIE];

    if (!tokenFromHeader || !tokenFromCookie) {
      return res.status(403).json({
        error: 'CSRF token missing',
        code: 'CSRF_TOKEN_MISSING'
      });
    }

    if (tokenFromHeader !== tokenFromCookie) {
      return res.status(403).json({
        error: 'CSRF token invalid',
        code: 'CSRF_TOKEN_INVALID'
      });
    }

    next();
  };
}

// Endpoint to get CSRF token
export function csrfTokenEndpoint(req: Request, res: Response) {
  const token = generateCsrfToken();

  res.cookie(CSRF_TOKEN_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 24 * 60 * 60 * 1000 // 24 hours
  });

  res.json({ csrfToken: token });
}
