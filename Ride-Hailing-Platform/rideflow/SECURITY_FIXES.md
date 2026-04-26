# RideFlow Security Fixes - Implementation Guide

## Critical Security Issues Identified

This document provides implementation guidance for the 5 critical security issues identified by the Master Orchestrator analysis.

---

## 1. Payment Token Encryption (PCI DSS Compliance)

### Issue
Payment tokens are stored as plaintext in the database, violating PCI DSS requirements.

### Solution
An encryption utility has been created at:
`backend/services/payment-service/src/utils/encryption.ts`

### Implementation Steps

1. **Set Environment Variable** (Production):
   ```bash
   # Generate a 32-byte (64 hex chars) encryption key
   openssl rand -hex 32

   # Add to .env or secrets manager
   PAYMENT_ENCRYPTION_KEY=<generated_key>
   ```

2. **Update Payment Service** to use encryption:
   ```typescript
   // In paymentService.ts, add import:
   import { paymentCrypto } from '../utils/encryption';

   // When storing tokens (addPaymentMethod):
   provider_token: paymentCrypto.encrypt(params.token),

   // When retrieving tokens for use:
   const decryptedToken = paymentCrypto.decrypt(method.provider_token);
   ```

3. **Run Migration** for existing data:
   ```bash
   cd backend/services/payment-service
   npx ts-node src/migrations/encrypt-payment-tokens.ts
   ```

4. **Update unifiedPaymentService.ts** similarly.

---

## 2. Remove Hardcoded Admin Credentials

### Issue
Default admin credentials are hardcoded in `admin-service/src/services/adminService.ts`.

### Solution
Replace the hardcoded credentials with environment-based configuration:

```typescript
// Replace lines 519-536 in adminService.ts with:

// Create default super admin on startup (ONLY when explicitly enabled)
// SECURITY: Disabled by default. Use secure provisioning in production.
(async () => {
  const enableDefaultAdmin = process.env.ENABLE_DEFAULT_ADMIN === 'true';
  const defaultAdminEmail = process.env.DEFAULT_ADMIN_EMAIL || 'admin@rideflow.com';
  const defaultAdminPassword = process.env.DEFAULT_ADMIN_PASSWORD;

  if (!enableDefaultAdmin) {
    logger.info('Default admin creation disabled. Set ENABLE_DEFAULT_ADMIN=true to enable.');
    return;
  }

  if (!defaultAdminPassword || defaultAdminPassword.length < 12) {
    logger.error('DEFAULT_ADMIN_PASSWORD must be set (min 12 chars) when ENABLE_DEFAULT_ADMIN=true');
    return;
  }

  const existingAdmin = await adminStore.getByEmail(defaultAdminEmail);
  if (!existingAdmin) {
    try {
      await adminService.createAdmin({
        email: defaultAdminEmail,
        password: defaultAdminPassword,
        name: 'Super Admin',
        role: AdminRole.SUPER_ADMIN,
        createdBy: 'system',
      });
      logger.info(`Default admin created: ${defaultAdminEmail}`);
      logger.warn('SECURITY: Change default admin password after first login!');
    } catch (error) {
      logger.error({ error }, 'Failed to create default admin');
    }
  }
})();
```

### Environment Variables Required:
```bash
# Only for initial setup (remove after first admin created)
ENABLE_DEFAULT_ADMIN=true
DEFAULT_ADMIN_EMAIL=admin@yourcompany.com
DEFAULT_ADMIN_PASSWORD=<secure-password-min-12-chars>
```

---

## 3. Enable Encryption at Rest

### Issue
Database does not have encryption at rest enabled.

### Solution (Azure PostgreSQL Flexible Server):

1. **Update Terraform** (`infrastructure/terraform/modules/database/main.tf`):
   ```hcl
   resource "azurerm_postgresql_flexible_server" "main" {
     # ... existing config ...

     # Enable encryption at rest (uses Azure-managed keys by default)
     storage_tier = "P30"  # Premium storage includes encryption
   }
   ```

2. **For Customer-Managed Keys** (recommended for production):
   ```hcl
   resource "azurerm_key_vault_key" "postgres" {
     name         = "postgres-encryption-key"
     key_vault_id = azurerm_key_vault.main.id
     key_type     = "RSA"
     key_size     = 2048
     key_opts     = ["decrypt", "encrypt", "wrapKey", "unwrapKey"]
   }

   resource "azurerm_postgresql_flexible_server" "main" {
     # ... existing config ...

     customer_managed_key {
       key_vault_key_id = azurerm_key_vault_key.postgres.id
     }
   }
   ```

---

## 4. JWT Security Improvements

### Issue
JWT tokens use weak defaults (long expiration, no rotation).

### Solution

1. **Update auth-service config** (`backend/services/auth-service/src/config/index.ts`):
   ```typescript
   jwt: {
     secret: env.JWT_SECRET,
     accessTokenExpiry: '15m',      // Reduced from longer duration
     refreshTokenExpiry: '7d',      // Refresh token for longer sessions
     issuer: 'rideflow',
     audience: 'rideflow-app',
   }
   ```

2. **Add Token Rotation**:
   ```typescript
   // Implement refresh token rotation
   async refreshAccessToken(refreshToken: string) {
     // Verify refresh token
     const payload = jwt.verify(refreshToken, config.jwt.secret);

     // Invalidate old refresh token
     await this.invalidateRefreshToken(refreshToken);

     // Generate new tokens
     const newAccessToken = this.generateAccessToken(payload.userId);
     const newRefreshToken = this.generateRefreshToken(payload.userId);

     return { accessToken: newAccessToken, refreshToken: newRefreshToken };
   }
   ```

---

## 5. Rate Limiting on Authentication Endpoints

### Issue
No rate limiting on auth endpoints allows brute force attacks.

### Solution

1. **Add rate limiting middleware** to auth routes:
   ```typescript
   // backend/services/auth-service/src/middleware/rateLimiter.ts
   import rateLimit from 'express-rate-limit';
   import RedisStore from 'rate-limit-redis';
   import { redis } from '../database/redis';

   export const authRateLimiter = rateLimit({
     store: new RedisStore({
       client: redis,
       prefix: 'rl:auth:',
     }),
     windowMs: 15 * 60 * 1000, // 15 minutes
     max: 5, // 5 attempts per window
     message: {
       error: 'Too many login attempts. Please try again later.',
       retryAfter: 15 * 60, // seconds
     },
     keyGenerator: (req) => req.ip + ':' + req.body.email,
     standardHeaders: true,
     legacyHeaders: false,
   });

   export const otpRateLimiter = rateLimit({
     store: new RedisStore({
       client: redis,
       prefix: 'rl:otp:',
     }),
     windowMs: 60 * 60 * 1000, // 1 hour
     max: 3, // 3 OTP requests per hour
     message: {
       error: 'Too many OTP requests. Please try again later.',
     },
     keyGenerator: (req) => req.body.phone || req.body.email,
   });
   ```

2. **Apply to routes**:
   ```typescript
   // In auth routes
   router.post('/login', authRateLimiter, authController.login);
   router.post('/register', authRateLimiter, authController.register);
   router.post('/send-otp', otpRateLimiter, authController.sendOTP);
   router.post('/verify-otp', authRateLimiter, authController.verifyOTP);
   ```

---

## Environment Variables Summary

Add these to your production `.env`:

```bash
# Payment Encryption (REQUIRED)
PAYMENT_ENCRYPTION_KEY=<64-char-hex-key>

# Admin Setup (one-time, then remove)
ENABLE_DEFAULT_ADMIN=false
DEFAULT_ADMIN_EMAIL=admin@company.com
DEFAULT_ADMIN_PASSWORD=<secure-password>

# JWT Security
JWT_SECRET=<strong-secret-min-64-chars>
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=7d

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=5
```

---

## Verification Checklist

- [ ] Payment encryption key set in production
- [ ] Migration script run on existing payment tokens
- [ ] Default admin credentials removed/secured
- [ ] Database encryption at rest enabled
- [ ] JWT expiration reduced to 15 minutes
- [ ] Refresh token rotation implemented
- [ ] Rate limiting applied to auth endpoints
- [ ] Security audit logging enabled
- [ ] All secrets in vault/secrets manager (not env files)

---

## Timeline

| Fix | Priority | Effort | Status |
|-----|----------|--------|--------|
| Payment Token Encryption | P0 | 2-3 hours | Utility created, needs integration |
| Remove Hardcoded Credentials | P0 | 30 min | Ready to implement |
| Encryption at Rest | P0 | 1 hour | Terraform update needed |
| JWT Improvements | P1 | 2 hours | Config changes needed |
| Rate Limiting | P1 | 2 hours | Middleware needed |

**Total Estimated Time:** 8-10 hours for complete implementation
