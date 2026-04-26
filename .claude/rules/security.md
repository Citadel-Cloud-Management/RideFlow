# Express Security Rules

## HTTP Security Headers

Apply Helmet.js on every Express app:

```typescript
import helmet from 'helmet';

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", process.env.API_URL],
    },
  },
  hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
}));
```

- Never disable Helmet in production
- Review CSP directives per service — restrict to minimum needed

## CORS Configuration

```typescript
import cors from 'cors';

app.use(cors({
  origin: config.allowedOrigins, // explicit list, never '*' in production
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
  credentials: true,
  maxAge: 86400,
}));
```

## Rate Limiting

```typescript
import rateLimit from 'express-rate-limit';

// Global rate limit
app.use(rateLimit({ windowMs: 60_000, max: 100, standardHeaders: true }));

// Stricter for auth endpoints
authRouter.use(rateLimit({ windowMs: 60_000, max: 10, message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many attempts' } } }));
```

- Store rate limit state in Redis for multi-instance deployments
- Return 429 with `Retry-After` header

## JWT Validation

- Validate JWT on every authenticated route via middleware
- Verify signature, expiration, issuer, and audience claims
- Access tokens: 15 minute expiry
- Refresh tokens: 7 day expiry, stored in HttpOnly secure cookie
- Rotate refresh tokens on use (one-time use)
- Revoke tokens by maintaining a deny list in Redis

## Input Validation with Zod

Validate ALL external input at the controller/route boundary:

```typescript
import { z } from 'zod';

const createRideSchema = z.object({
  pickupLocation: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  dropoffLocation: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  rideType: z.enum(['standard', 'premium', 'xl']),
});

// Middleware
function validate(schema: z.ZodSchema) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({ success: false, data: null, error: { code: 'VALIDATION_FAILED', message: 'Invalid input', details: result.error.flatten() } });
    }
    req.body = result.data;
    next();
  };
}
```

## Parameterized Queries

- Prisma handles parameterization by default — never use `$queryRawUnsafe` with user input
- If raw SQL is necessary, use `Prisma.sql` tagged template for parameterization
- Never concatenate user input into query strings

## Secret Management

- Production: AWS Secrets Manager — fetched at container startup
- Local: `.env` files — never committed to git
- Rotate secrets on schedule (see `secrets.md`)
- Validate all required secrets at app boot — fail fast if missing

## Prohibited Patterns

- **No dynamic code execution** — never execute strings as code (this includes all runtime code evaluation APIs)
- **No `innerHTML`** from user content — use textContent or sanitize
- **No secrets in URLs** — use headers or request body
- **No sensitive data in logs** — mask PII, tokens, card numbers
- **No wildcard CORS** in production
- **No disabled HTTPS** — enforce TLS everywhere
