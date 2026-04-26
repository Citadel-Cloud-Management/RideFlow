# Express Security Patterns

> Security hardening patterns for RideFlow Express.js services.

## Helmet Configuration

```typescript
// src/middleware/security.ts
import helmet from 'helmet';

export const helmetConfig = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", process.env.API_URL ?? ''],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      objectSrc: ["'none'"],
      frameSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
    },
  },
  crossOriginEmbedderPolicy: true,
  crossOriginOpenerPolicy: { policy: 'same-origin' },
  crossOriginResourcePolicy: { policy: 'same-origin' },
  dnsPrefetchControl: { allow: false },
  frameguard: { action: 'deny' },
  hsts: {
    maxAge: 31536000,  // 1 year
    includeSubDomains: true,
    preload: true,
  },
  noSniff: true,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  xssFilter: true,
});
```

## CORS Configuration

```typescript
// src/middleware/cors.ts
import cors from 'cors';

const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? '').split(',').filter(Boolean);

export const corsConfig = cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, server-to-server)
    if (!origin) return callback(null, true);

    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`Origin ${origin} not allowed by CORS`));
    }
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-ID', 'X-Request-ID'],
  exposedHeaders: ['X-Correlation-ID', 'X-RateLimit-Limit', 'X-RateLimit-Remaining'],
  credentials: true,
  maxAge: 86400, // 24 hours preflight cache
  optionsSuccessStatus: 204,
});
```

## Rate Limiting

### Tiered Rate Limiting

```typescript
// src/middleware/rateLimiter.ts
import { RateLimiterRedis, RateLimiterMemory } from 'rate-limiter-flexible';
import Redis from 'ioredis';

export function createRateLimiters(redis: Redis) {
  // General API rate limit
  const general = new RateLimiterRedis({
    storeClient: redis,
    keyPrefix: 'rl:general',
    points: 100,
    duration: 60,
    blockDuration: 60,
  });

  // Auth endpoints (stricter)
  const auth = new RateLimiterRedis({
    storeClient: redis,
    keyPrefix: 'rl:auth',
    points: 5,
    duration: 60,
    blockDuration: 300, // 5 min block
  });

  // Ride requests (moderate)
  const rideRequest = new RateLimiterRedis({
    storeClient: redis,
    keyPrefix: 'rl:ride',
    points: 10,
    duration: 60,
  });

  // Heavyweight endpoints (strict)
  const heavy = new RateLimiterRedis({
    storeClient: redis,
    keyPrefix: 'rl:heavy',
    points: 5,
    duration: 300,
  });

  return { general, auth, rideRequest, heavy };
}

export function rateLimitMiddleware(limiter: RateLimiterRedis) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const key = req.user?.id ?? req.ip ?? 'anonymous';
      const result = await limiter.consume(key);

      res.setHeader('X-RateLimit-Limit', limiter.points);
      res.setHeader('X-RateLimit-Remaining', result.remainingPoints);
      res.setHeader('X-RateLimit-Reset', new Date(Date.now() + result.msBeforeNext).toISOString());

      next();
    } catch (rateLimitError: any) {
      const retryAfter = Math.ceil(rateLimitError.msBeforeNext / 1000);
      res.setHeader('Retry-After', retryAfter);
      res.status(429).json({
        success: false,
        data: null,
        error: 'Too many requests. Please try again later.',
      });
    }
  };
}
```

## Input Sanitization

```typescript
// src/middleware/sanitize.ts
import xss from 'xss';
import { Request, Response, NextFunction } from 'express';

const xssOptions = {
  whiteList: {},        // No HTML tags allowed
  stripIgnoreTag: true, // Strip unknown tags
  stripIgnoreTagBody: ['script', 'style'],
};

function sanitizeValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return xss(value, xssOptions).trim();
  }
  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }
  if (value && typeof value === 'object') {
    const sanitized: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      sanitized[key] = sanitizeValue(val);
    }
    return sanitized;
  }
  return value;
}

export function sanitizeInput(req: Request, _res: Response, next: NextFunction): void {
  if (req.body) {
    req.body = sanitizeValue(req.body);
  }
  if (req.query) {
    req.query = sanitizeValue(req.query) as any;
  }
  if (req.params) {
    req.params = sanitizeValue(req.params) as any;
  }
  next();
}
```

## JWT Validation

```typescript
// src/middleware/jwtValidation.ts
import jwt from 'jsonwebtoken';

interface JwtValidationOptions {
  algorithms: jwt.Algorithm[];
  issuer: string;
  audience: string;
  clockTolerance: number;
  maxAge: string;
}

const defaultOptions: JwtValidationOptions = {
  algorithms: ['HS256'],
  issuer: 'rideflow',
  audience: 'rideflow-api',
  clockTolerance: 30,  // 30 seconds clock skew tolerance
  maxAge: '24h',       // Reject tokens older than 24h even if not expired
};

export function validateJwt(token: string, options = defaultOptions): jwt.JwtPayload {
  const decoded = jwt.verify(token, process.env.JWT_SECRET!, {
    algorithms: options.algorithms,
    issuer: options.issuer,
    audience: options.audience,
    clockTolerance: options.clockTolerance,
    maxAge: options.maxAge,
    complete: false,
  });

  if (typeof decoded === 'string') {
    throw new Error('Invalid token payload');
  }

  // Validate required claims
  if (!decoded.sub || !decoded.jti) {
    throw new Error('Token missing required claims');
  }

  return decoded;
}
```

## Secret Rotation

### AWS Secrets Manager Integration

```typescript
// src/config/secrets.ts
import {
  SecretsManagerClient,
  GetSecretValueCommand,
} from '@aws-sdk/client-secrets-manager';

const client = new SecretsManagerClient({ region: process.env.AWS_REGION ?? 'us-east-1' });

const secretCache: Map<string, { value: string; expiry: number }> = new Map();
const CACHE_TTL = 300_000; // 5 minutes

export async function getSecret(secretId: string): Promise<string> {
  const cached = secretCache.get(secretId);
  if (cached && cached.expiry > Date.now()) {
    return cached.value;
  }

  const command = new GetSecretValueCommand({ SecretId: secretId });
  const response = await client.send(command);

  const value = response.SecretString ?? '';
  secretCache.set(secretId, { value, expiry: Date.now() + CACHE_TTL });

  return value;
}

export async function loadSecrets(): Promise<void> {
  const secretIds = [
    'rideflow/jwt-secret',
    'rideflow/database-url',
    'rideflow/redis-url',
    'rideflow/stripe-secret-key',
  ];

  for (const secretId of secretIds) {
    const envKey = secretId.split('/').pop()!.replace(/-/g, '_').toUpperCase();
    process.env[envKey] = await getSecret(secretId);
  }
}
```

## SQL Injection Prevention

```typescript
// ALWAYS use parameterized queries with Prisma
// GOOD: Prisma handles parameterization
const user = await prisma.user.findFirst({
  where: { email: userInput },
});

// GOOD: Raw queries with tagged template literals
const results = await prisma.$queryRaw`
  SELECT * FROM users WHERE email = ${userInput}
`;

// BAD: Never use $queryRawUnsafe with user input
// const results = await prisma.$queryRawUnsafe(`SELECT * FROM users WHERE email = '${userInput}'`);
```

## Security Headers Checklist

| Header | Value | Purpose |
|--------|-------|---------|
| Strict-Transport-Security | max-age=31536000; includeSubDomains | Force HTTPS |
| Content-Security-Policy | default-src 'self' | Prevent XSS |
| X-Content-Type-Options | nosniff | Prevent MIME sniffing |
| X-Frame-Options | DENY | Prevent clickjacking |
| X-XSS-Protection | 1; mode=block | Legacy XSS filter |
| Referrer-Policy | strict-origin-when-cross-origin | Control referer header |
| Permissions-Policy | camera=(), microphone=(), geolocation=(self) | Restrict browser APIs |

## Security Audit Logging

```typescript
// src/middleware/auditLog.ts
export function auditLog(action: string) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const auditEntry = {
      action,
      userId: req.user?.id ?? 'anonymous',
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      method: req.method,
      path: req.originalUrl,
      timestamp: new Date().toISOString(),
      correlationId: req.correlationId,
    };

    req.log.info({ audit: auditEntry }, `Audit: ${action}`);
    next();
  };
}

// Usage
router.delete('/:id', authenticate, authorize(['admin']), auditLog('user.delete'), deleteUser);
```

## Dependency Scanning

```bash
# Run in CI pipeline
npm audit --production --audit-level=high
npx better-npm-audit audit --level high
```

## OWASP Top 10 Mapping

1. **Injection**: Prisma parameterized queries + Zod validation
2. **Broken Auth**: JWT with refresh rotation + bcrypt + rate limiting
3. **Sensitive Data**: HTTPS everywhere + Secrets Manager + no PII in logs
4. **XXE**: JSON-only API (no XML parsing)
5. **Broken Access Control**: RBAC middleware + resource-level auth
6. **Security Misconfig**: Helmet + env-based config + no debug in prod
7. **XSS**: CSP headers + input sanitization + React auto-escaping
8. **Insecure Deserialization**: Zod schema validation on all inputs
9. **Known Vulnerabilities**: npm audit + Snyk/Dependabot
10. **Insufficient Logging**: Pino structured logging + audit trail
