# Authentication & Authorization Patterns

> JWT + Passport.js patterns for RideFlow platform services.

## Passport.js Strategy Setup

### JWT Strategy

```typescript
// src/auth/strategies/jwt.strategy.ts
import { Strategy as JwtStrategy, ExtractJwt, StrategyOptions } from 'passport-jwt';
import { PrismaClient } from '@prisma/client';

interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  iat: number;
  exp: number;
  jti: string;
}

export function createJwtStrategy(prisma: PrismaClient): JwtStrategy {
  const options: StrategyOptions = {
    jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
    secretOrKey: process.env.JWT_SECRET!,
    algorithms: ['HS256'],
    issuer: 'rideflow',
    audience: 'rideflow-api',
  };

  return new JwtStrategy(options, async (payload: JwtPayload, done) => {
    try {
      // Check if token is blacklisted
      const isBlacklisted = await checkTokenBlacklist(payload.jti);
      if (isBlacklisted) {
        return done(null, false, { message: 'Token has been revoked' });
      }

      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, email: true, role: true, status: true },
      });

      if (!user || user.status !== 'ACTIVE') {
        return done(null, false);
      }

      return done(null, { id: user.id, email: user.email, role: user.role });
    } catch (error) {
      return done(error, false);
    }
  });
}
```

### Local Strategy (Email/Password)

```typescript
// src/auth/strategies/local.strategy.ts
import { Strategy as LocalStrategy } from 'passport-local';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

export function createLocalStrategy(prisma: PrismaClient): LocalStrategy {
  return new LocalStrategy(
    { usernameField: 'email', passwordField: 'password' },
    async (email, password, done) => {
      try {
        const user = await prisma.user.findUnique({
          where: { email: email.toLowerCase() },
          select: { id: true, email: true, passwordHash: true, role: true, status: true },
        });

        if (!user || user.status !== 'ACTIVE') {
          return done(null, false, { message: 'Invalid credentials' });
        }

        const isValid = await bcrypt.compare(password, user.passwordHash);
        if (!isValid) {
          return done(null, false, { message: 'Invalid credentials' });
        }

        return done(null, { id: user.id, email: user.email, role: user.role });
      } catch (error) {
        return done(error);
      }
    },
  );
}
```

## Token Management

### Token Generation and Rotation

```typescript
// src/auth/tokenService.ts
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import Redis from 'ioredis';

interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

interface UserPayload {
  id: string;
  email: string;
  role: string;
}

const ACCESS_TOKEN_EXPIRY = '15m';
const REFRESH_TOKEN_EXPIRY = '7d';
const REFRESH_TOKEN_EXPIRY_SECONDS = 7 * 24 * 60 * 60;

export class TokenService {
  constructor(private readonly redis: Redis) {}

  generateTokenPair(user: UserPayload): TokenPair {
    const jti = randomUUID();

    const accessToken = jwt.sign(
      { sub: user.id, email: user.email, role: user.role, jti },
      process.env.JWT_SECRET!,
      {
        expiresIn: ACCESS_TOKEN_EXPIRY,
        issuer: 'rideflow',
        audience: 'rideflow-api',
      },
    );

    const refreshToken = jwt.sign(
      { sub: user.id, jti: randomUUID(), type: 'refresh' },
      process.env.JWT_REFRESH_SECRET!,
      { expiresIn: REFRESH_TOKEN_EXPIRY },
    );

    return { accessToken, refreshToken, expiresIn: 900 };
  }

  async rotateRefreshToken(oldRefreshToken: string): Promise<TokenPair> {
    const payload = jwt.verify(
      oldRefreshToken,
      process.env.JWT_REFRESH_SECRET!,
    ) as jwt.JwtPayload;

    // Invalidate old refresh token (one-time use)
    const wasUsed = await this.redis.set(
      `refresh:used:${payload.jti}`,
      '1',
      'EX',
      REFRESH_TOKEN_EXPIRY_SECONDS,
      'NX',
    );

    if (!wasUsed) {
      // Refresh token reuse detected - potential token theft
      // Revoke all tokens for this user
      await this.revokeAllUserTokens(payload.sub!);
      throw new Error('Refresh token reuse detected');
    }

    // Look up user and generate new pair
    const user = { id: payload.sub!, email: '', role: '' }; // Fetch from DB
    return this.generateTokenPair(user);
  }

  async revokeToken(jti: string, expSeconds: number): Promise<void> {
    await this.redis.set(`token:blacklist:${jti}`, '1', 'EX', expSeconds);
  }

  async revokeAllUserTokens(userId: string): Promise<void> {
    await this.redis.set(`user:token_version:${userId}`, Date.now().toString());
  }
}

async function checkTokenBlacklist(jti: string): Promise<boolean> {
  // Implementation uses Redis
  return false;
}
```

## OAuth2 Flows

### Google OAuth2

```typescript
// src/auth/strategies/google.strategy.ts
import { Strategy as GoogleStrategy, Profile } from 'passport-google-oauth20';
import { PrismaClient } from '@prisma/client';

export function createGoogleStrategy(prisma: PrismaClient): GoogleStrategy {
  return new GoogleStrategy(
    {
      clientID: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      callbackURL: `${process.env.API_URL}/auth/google/callback`,
      scope: ['profile', 'email'],
    },
    async (_accessToken, _refreshToken, profile: Profile, done) => {
      try {
        const email = profile.emails?.[0]?.value;
        if (!email) {
          return done(new Error('No email from Google'), false);
        }

        // Find or create user
        let user = await prisma.user.findUnique({ where: { email } });

        if (!user) {
          user = await prisma.user.create({
            data: {
              email,
              name: profile.displayName,
              avatarUrl: profile.photos?.[0]?.value ?? null,
              provider: 'google',
              providerId: profile.id,
              role: 'RIDER',
              status: 'ACTIVE',
              emailVerified: true,
              passwordHash: '', // No password for OAuth users
            },
          });
        }

        return done(null, { id: user.id, email: user.email, role: user.role });
      } catch (error) {
        return done(error as Error, false);
      }
    },
  );
}
```

### OAuth2 Routes

```typescript
// src/routes/auth.routes.ts
import { Router } from 'express';
import passport from 'passport';

const router = Router();

// Google OAuth
router.get('/google', passport.authenticate('google', { scope: ['profile', 'email'] }));

router.get('/google/callback',
  passport.authenticate('google', { session: false, failureRedirect: '/login' }),
  (req, res) => {
    const tokenPair = tokenService.generateTokenPair(req.user);
    res.redirect(`${process.env.FRONTEND_URL}/auth/callback?token=${tokenPair.accessToken}&refresh=${tokenPair.refreshToken}`);
  },
);

// Apple Sign In
router.get('/apple', passport.authenticate('apple'));
router.post('/apple/callback',
  passport.authenticate('apple', { session: false }),
  (req, res) => {
    const tokenPair = tokenService.generateTokenPair(req.user);
    res.json({ success: true, data: tokenPair, error: null });
  },
);
```

## RBAC Middleware

### Role-Based Authorization

```typescript
// src/middleware/authorize.ts
import { Request, Response, NextFunction } from 'express';
import { ForbiddenError } from '../errors/AppError';

type Role = 'admin' | 'manager' | 'driver' | 'rider' | 'support';

export function authorize(allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new ForbiddenError('Authentication required'));
    }

    if (!allowedRoles.includes(req.user.role as Role)) {
      return next(new ForbiddenError(`Role '${req.user.role}' is not authorized for this action`));
    }

    next();
  };
}

// Permission-based (finer-grained)
type Permission = 'rides:read' | 'rides:write' | 'users:read' | 'users:write' | 'payments:read' | 'payments:write' | 'admin:all';

const rolePermissions: Record<Role, Permission[]> = {
  admin: ['admin:all', 'rides:read', 'rides:write', 'users:read', 'users:write', 'payments:read', 'payments:write'],
  manager: ['rides:read', 'rides:write', 'users:read', 'payments:read'],
  driver: ['rides:read', 'rides:write'],
  rider: ['rides:read', 'rides:write', 'payments:read'],
  support: ['rides:read', 'users:read', 'payments:read'],
};

export function requirePermission(...permissions: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const userRole = req.user?.role as Role;
    const userPermissions = rolePermissions[userRole] ?? [];

    const hasPermission = permissions.every(
      (p) => userPermissions.includes(p) || userPermissions.includes('admin:all'),
    );

    if (!hasPermission) {
      return next(new ForbiddenError('Insufficient permissions'));
    }

    next();
  };
}
```

### Resource-Level Authorization

```typescript
// src/middleware/authorizeResource.ts
export function authorizeOwnerOrAdmin(resourceUserIdField = 'userId') {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const userId = req.user?.id;
    const userRole = req.user?.role;

    if (userRole === 'admin') {
      return next();
    }

    // Check if the authenticated user owns the resource
    const resourceUserId = req.body?.[resourceUserIdField] ?? req.params?.userId;

    if (userId !== resourceUserId) {
      return next(new ForbiddenError('You can only access your own resources'));
    }

    next();
  };
}
```

## Authentication Middleware

```typescript
// src/middleware/authenticate.ts
import { Request, Response, NextFunction } from 'express';
import passport from 'passport';
import { UnauthorizedError } from '../errors/AppError';

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  passport.authenticate('jwt', { session: false }, (err: Error, user: any, info: any) => {
    if (err) {
      return next(err);
    }

    if (!user) {
      return next(new UnauthorizedError(info?.message ?? 'Authentication required'));
    }

    req.user = user;
    next();
  })(req, res, next);
}

// Optional auth - attaches user if token present, continues if not
export function optionalAuth(req: Request, res: Response, next: NextFunction): void {
  passport.authenticate('jwt', { session: false }, (err: Error, user: any) => {
    if (user) {
      req.user = user;
    }
    next();
  })(req, res, next);
}
```

## Security Best Practices

1. Store JWT_SECRET in AWS Secrets Manager, rotate every 90 days
2. Access tokens: 15-minute expiry, refresh tokens: 7-day expiry
3. Refresh token rotation: each refresh token is single-use
4. Rate limit auth endpoints: 5 attempts per minute per IP
5. Bcrypt cost factor: 12 rounds for password hashing
6. Always validate token `iss`, `aud`, and `exp` claims
7. Blacklist tokens on logout using Redis with TTL matching token expiry
8. Use secure, httpOnly cookies for refresh tokens in browser clients
9. Implement PKCE for mobile OAuth flows
10. Log all authentication events for audit trail
