/**
 * API Key Authentication Middleware
 *
 * Validates API keys from:
 * 1. Authorization: Bearer rf_xxx header
 * 2. X-API-Key: rf_xxx header
 *
 * Sets req.apiKeyContext for downstream services.
 */

import { Request, Response, NextFunction } from 'express';
import { createHash } from 'crypto';

export interface ApiKeyContext {
  readonly tenantId: string;
  readonly scopes: readonly string[];
  readonly rateLimit: number;
}

declare global {
  namespace Express {
    interface Request {
      apiKeyContext?: ApiKeyContext;
    }
  }
}

type ApiKeyValidator = (keyHash: string) => Promise<ApiKeyContext | null>;

const API_KEY_PREFIX = 'rf_';

/**
 * Middleware factory that validates API keys.
 * Pass a validator function that looks up the key hash in the database.
 */
export function apiKeyAuthMiddleware(validateKey: ApiKeyValidator) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const rawKey = extractApiKey(req);

    if (!rawKey) {
      // No API key provided — let other auth middleware handle it
      next();
      return;
    }

    if (!rawKey.startsWith(API_KEY_PREFIX)) {
      res.status(401).json({
        success: false,
        data: null,
        error: { code: 'INVALID_API_KEY', message: 'API key must start with rf_' },
      });
      return;
    }

    try {
      const keyHash = createHash('sha256').update(rawKey).digest('hex');
      const context = await validateKey(keyHash);

      if (!context) {
        res.status(401).json({
          success: false,
          data: null,
          error: { code: 'INVALID_API_KEY', message: 'Invalid or expired API key' },
        });
        return;
      }

      req.apiKeyContext = context;
      req.tenantContext = {
        tenantId: context.tenantId,
        source: 'api_key',
      };

      next();
    } catch (error) {
      next(error);
    }
  };
}

function extractApiKey(req: Request): string | null {
  // Check X-API-Key header first
  const xApiKey = req.headers['x-api-key'] as string;
  if (xApiKey) return xApiKey;

  // Check Authorization: Bearer header (only if it looks like an API key)
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    if (token.startsWith(API_KEY_PREFIX)) {
      return token;
    }
  }

  // Check query parameter (least preferred, for webhook URLs)
  const queryKey = req.query.api_key as string;
  if (queryKey) return queryKey;

  return null;
}

/**
 * Middleware that checks if the API key has the required scope.
 */
export function requireScope(scope: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.apiKeyContext) {
      next();
      return;
    }

    if (!req.apiKeyContext.scopes.includes(scope) && !req.apiKeyContext.scopes.includes('admin')) {
      res.status(403).json({
        success: false,
        data: null,
        error: {
          code: 'INSUFFICIENT_SCOPE',
          message: `API key requires "${scope}" scope`,
        },
      });
      return;
    }

    next();
  };
}
