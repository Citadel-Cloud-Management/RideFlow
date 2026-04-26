# RideFlow API Endpoint Delta Report

**Generated:** January 4, 2026
**Audit Phase:** Phase 1 - API Baseline Enforcement

---

## Executive Summary

This report identifies gaps between the current RideFlow API implementation and the required SaaS production baseline. Analysis reveals **23 missing endpoints** across **7 categories**, with **8 critical (P0)** items that must be resolved before production deployment.

---

## Delta Analysis

### Legend
- **P0 (Critical)**: Blocks production deployment
- **P1 (High)**: Required within 2 weeks post-launch
- **P2 (Medium)**: Required within 1 month
- **P3 (Low)**: Nice to have

---

## 1. SYSTEM ENDPOINTS

| Endpoint | Method | Required | Current | Priority | Fix Plan |
|----------|--------|----------|---------|----------|----------|
| `/health` | GET | Yes | Implemented | - | N/A |
| `/version` | GET | Yes | **MISSING** | P0 | Create endpoint in api-gateway |
| `/config/public` | GET | Yes | **MISSING** | P0 | Create endpoint with feature flags |
| `/ready` | GET | Yes | Partial | P1 | Standardize across services |
| `/live` | GET | Yes | Partial | P1 | Standardize across services |

### Fix Implementation

```typescript
// api-gateway/src/routes/system.ts
router.get('/version', (req, res) => {
  res.json({
    version: process.env.APP_VERSION || '1.0.0',
    commit: process.env.GIT_COMMIT || 'unknown',
    buildTime: process.env.BUILD_TIME || new Date().toISOString(),
    environment: process.env.NODE_ENV
  });
});

router.get('/config/public', (req, res) => {
  res.json({
    features: {
      pooling: true,
      negotiation: true,
      sustainability: true,
      subscriptions: true
    },
    supportedPaymentProviders: ['stripe', 'paystack', 'flutterwave'],
    supportedCountries: ['NG', 'GH', 'KE', 'US'],
    minAppVersion: {
      ios: '2.0.0',
      android: '2.0.0'
    }
  });
});
```

---

## 2. AUTH ENDPOINTS

| Endpoint | Method | Required | Current | Priority | Fix Plan |
|----------|--------|----------|---------|----------|----------|
| `/auth/register` | POST | Yes | Implemented | - | N/A |
| `/auth/login` | POST | Yes | Implemented | - | N/A |
| `/auth/refresh` | POST | Yes | Implemented | - | N/A |
| `/auth/logout` | POST | Yes | Implemented | - | N/A |
| `/auth/password/reset` | POST | Yes | Implemented | - | N/A |
| `/auth/mfa/enable` | POST | Yes | **MISSING** | P1 | Implement TOTP MFA |
| `/auth/mfa/verify` | POST | Yes | **MISSING** | P1 | Implement MFA verification |
| `/auth/mfa/disable` | POST | Yes | **MISSING** | P1 | Implement MFA disable |

### MFA Fix Implementation

```typescript
// auth-service/src/routes/mfa.ts
router.post('/mfa/enable', authenticate, async (req, res) => {
  const secret = speakeasy.generateSecret({ name: `RideFlow:${req.user.email}` });
  await prisma.user.update({
    where: { id: req.user.id },
    data: { mfaSecret: encrypt(secret.base32), mfaPending: true }
  });
  const qrCode = await QRCode.toDataURL(secret.otpauth_url);
  res.json({ qrCode, secret: secret.base32 });
});

router.post('/mfa/verify', authenticate, async (req, res) => {
  const { token } = req.body;
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  const verified = speakeasy.totp.verify({
    secret: decrypt(user.mfaSecret),
    encoding: 'base32',
    token
  });
  if (verified) {
    await prisma.user.update({
      where: { id: req.user.id },
      data: { mfaEnabled: true, mfaPending: false }
    });
    res.json({ success: true });
  } else {
    res.status(400).json({ code: 'INVALID_TOKEN', message: 'Invalid MFA token' });
  }
});
```

---

## 3. TENANT ENDPOINTS (Multi-Tenancy)

| Endpoint | Method | Required | Current | Priority | Fix Plan |
|----------|--------|----------|---------|----------|----------|
| `/tenants` | GET | Yes | **MISSING** | P0 | Create tenant-service |
| `/tenants` | POST | Yes | **MISSING** | P0 | Create tenant-service |
| `/tenants/:id` | GET | Yes | **MISSING** | P0 | Create tenant-service |
| `/tenants/:id` | PUT | Yes | **MISSING** | P1 | Create tenant-service |
| `/tenants/:id` | DELETE | Yes | **MISSING** | P1 | Create tenant-service |
| `/tenants/:id/members` | GET | Yes | **MISSING** | P0 | Create tenant-service |
| `/tenants/:id/members` | POST | Yes | **MISSING** | P0 | Create tenant-service |
| `/tenants/:id/members/:memberId` | DELETE | Yes | **MISSING** | P1 | Create tenant-service |
| `/tenants/:id/settings` | GET | Yes | **MISSING** | P1 | Create tenant-service |
| `/tenants/:id/settings` | PUT | Yes | **MISSING** | P1 | Create tenant-service |

### Tenant Service Implementation Required

**New Service Required:** `tenant-service`

```
rideflow/backend/services/tenant-service/
├── src/
│   ├── index.ts
│   ├── routes/
│   │   ├── tenants.ts
│   │   └── members.ts
│   ├── services/
│   │   ├── tenantService.ts
│   │   └── memberService.ts
│   └── middleware/
│       └── tenantAuth.ts
├── prisma/
│   └── schema.prisma
└── package.json
```

**Database Schema:**
```prisma
model Tenant {
  id        String   @id @default(uuid())
  name      String
  slug      String   @unique
  settings  Json     @default("{}")
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  members   TenantMember[]
  @@index([slug])
}

model TenantMember {
  id        String   @id @default(uuid())
  tenantId  String
  userId    String
  role      TenantRole @default(MEMBER)
  tenant    Tenant   @relation(fields: [tenantId], references: [id])
  createdAt DateTime @default(now())
  @@unique([tenantId, userId])
  @@index([userId])
}

enum TenantRole {
  OWNER
  ADMIN
  MEMBER
}
```

---

## 4. BILLING ENDPOINTS

| Endpoint | Method | Required | Current | Priority | Gap |
|----------|--------|----------|---------|----------|-----|
| `/plans` | GET | Yes | Implemented | - | N/A |
| `/subscriptions` | GET | Yes | Implemented | - | N/A |
| `/subscriptions` | POST | Yes | Implemented | P1 | Add Idempotency-Key |
| `/subscriptions/:id/cancel` | POST | Yes | Implemented | P1 | Add Idempotency-Key |
| `/payments` | POST | Yes | Implemented | P0 | **Add Idempotency-Key** |
| `/payments/:id/refund` | POST | Yes | Implemented | P0 | **Add Idempotency-Key** |

### Idempotency Implementation

```typescript
// payment-service/src/middleware/idempotency.ts
import { Redis } from 'ioredis';

const redis = new Redis(process.env.REDIS_URL);
const IDEMPOTENCY_TTL = 24 * 60 * 60; // 24 hours

export const idempotencyMiddleware = async (req, res, next) => {
  const idempotencyKey = req.headers['idempotency-key'];

  if (!idempotencyKey) {
    return res.status(400).json({
      code: 'IDEMPOTENCY_KEY_REQUIRED',
      message: 'Idempotency-Key header is required for this operation',
      requestId: req.id
    });
  }

  const cacheKey = `idempotency:${req.user.id}:${idempotencyKey}`;
  const cached = await redis.get(cacheKey);

  if (cached) {
    const response = JSON.parse(cached);
    res.set('X-Idempotency-Replay', 'true');
    return res.status(response.status).json(response.body);
  }

  // Store pending
  await redis.set(`${cacheKey}:pending`, 'true', 'EX', 60);

  // Capture response
  const originalJson = res.json.bind(res);
  res.json = async (body) => {
    await redis.set(cacheKey, JSON.stringify({
      status: res.statusCode,
      body
    }), 'EX', IDEMPOTENCY_TTL);
    await redis.del(`${cacheKey}:pending`);
    return originalJson(body);
  };

  next();
};
```

---

## 5. FILE ENDPOINTS

| Endpoint | Method | Required | Current | Priority | Fix Plan |
|----------|--------|----------|---------|----------|----------|
| `/files/presign` | POST | Yes | **MISSING** | P0 | Create file-service |
| `/files/:fileId` | GET | Yes | **MISSING** | P1 | Create file-service |
| `/files/:fileId` | DELETE | Yes | **MISSING** | P1 | Create file-service |

### File Service Implementation

```typescript
// file-service/src/routes/files.ts
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

router.post('/presign', authenticate, async (req, res) => {
  const { filename, contentType, maxSize = 10 * 1024 * 1024 } = req.body;

  // Validate content type
  const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'application/pdf'];
  if (!allowedTypes.includes(contentType)) {
    return res.status(400).json({
      code: 'INVALID_CONTENT_TYPE',
      message: 'Content type not allowed',
      requestId: req.id
    });
  }

  const fileKey = `uploads/${req.user.tenantId}/${req.user.id}/${uuidv4()}-${filename}`;

  const command = new PutObjectCommand({
    Bucket: process.env.S3_BUCKET,
    Key: fileKey,
    ContentType: contentType,
    Metadata: {
      'user-id': req.user.id,
      'tenant-id': req.user.tenantId
    }
  });

  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 3600 });

  // Log for audit
  await auditLog({
    action: 'FILE_PRESIGN',
    resourceType: 'file',
    resourceId: fileKey,
    userId: req.user.id,
    tenantId: req.user.tenantId,
    metadata: { filename, contentType }
  });

  res.json({
    uploadUrl,
    fileKey,
    expiresAt: new Date(Date.now() + 3600 * 1000).toISOString()
  });
});
```

---

## 6. AUDIT ENDPOINTS

| Endpoint | Method | Required | Current | Priority | Fix Plan |
|----------|--------|----------|---------|----------|----------|
| `/audit/logs` | GET | Yes | **MISSING** | P0 | Create audit-service |
| `/audit/logs/:id` | GET | Yes | **MISSING** | P1 | Create audit-service |
| `/audit/export` | POST | Yes | **MISSING** | P2 | Create audit-service |

### Audit Service Implementation

```typescript
// audit-service/src/routes/audit.ts
router.get('/logs', authenticate, requireRole(['admin']), async (req, res) => {
  const { action, resourceType, userId, startDate, endDate, limit = 50, cursor } = req.query;

  const where: any = { tenantId: req.user.tenantId };
  if (action) where.action = action;
  if (resourceType) where.resourceType = resourceType;
  if (userId) where.userId = userId;
  if (startDate || endDate) {
    where.createdAt = {};
    if (startDate) where.createdAt.gte = new Date(startDate);
    if (endDate) where.createdAt.lte = new Date(endDate);
  }
  if (cursor) where.id = { lt: cursor };

  const logs = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: parseInt(limit) + 1
  });

  const hasMore = logs.length > limit;
  if (hasMore) logs.pop();

  res.json({
    data: logs,
    pagination: {
      limit: parseInt(limit),
      cursor: hasMore ? logs[logs.length - 1].id : null,
      hasMore
    }
  });
});
```

---

## 7. REQUEST CORRELATION

| Requirement | Current | Priority | Fix Plan |
|-------------|---------|----------|----------|
| X-Request-Id header | **MISSING** | P0 | Add middleware |
| Request ID in logs | Partial | P0 | Update logger |
| Request ID in errors | **MISSING** | P0 | Update error handler |

### Correlation Middleware

```typescript
// shared-middleware/src/correlation.ts
import { v4 as uuidv4 } from 'uuid';

export const correlationMiddleware = (req, res, next) => {
  const requestId = req.headers['x-request-id'] || uuidv4();
  req.id = requestId;
  res.setHeader('X-Request-Id', requestId);

  // Add to async context for logging
  asyncLocalStorage.run({ requestId }, () => next());
};

// Update logger
export const logger = pino({
  mixin() {
    const store = asyncLocalStorage.getStore();
    return { requestId: store?.requestId };
  }
});

// Update error handler
export const errorHandler = (err, req, res, next) => {
  logger.error({ err, requestId: req.id }, 'Request failed');
  res.status(err.status || 500).json({
    code: err.code || 'INTERNAL_ERROR',
    message: err.message || 'An unexpected error occurred',
    requestId: req.id,
    ...(process.env.NODE_ENV !== 'production' && { stack: err.stack })
  });
};
```

---

## 8. WEBHOOK SECURITY

| Requirement | Stripe | PayPal | Paystack | Flutterwave | Apple | Google |
|-------------|--------|--------|----------|-------------|-------|--------|
| Signature verification | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Replay protection | **MISSING** | **MISSING** | **MISSING** | **MISSING** | **MISSING** | **MISSING** |
| Idempotency handling | **MISSING** | **MISSING** | **MISSING** | **MISSING** | **MISSING** | **MISSING** |

### Webhook Replay Protection

```typescript
// payment-service/src/middleware/webhookProtection.ts
import { Redis } from 'ioredis';

const redis = new Redis(process.env.REDIS_URL);
const WEBHOOK_DEDUPE_TTL = 48 * 60 * 60; // 48 hours

export const webhookDeduplication = (provider: string) => async (req, res, next) => {
  const eventId = extractEventId(provider, req.body);
  const dedupeKey = `webhook:${provider}:${eventId}`;

  // Check if already processed
  const processed = await redis.get(dedupeKey);
  if (processed) {
    logger.info({ eventId, provider }, 'Duplicate webhook, skipping');
    return res.status(200).json({ received: true, duplicate: true });
  }

  // Mark as processing
  await redis.set(`${dedupeKey}:processing`, 'true', 'EX', 300);

  // On successful processing, mark as complete
  res.on('finish', async () => {
    if (res.statusCode === 200) {
      await redis.set(dedupeKey, 'processed', 'EX', WEBHOOK_DEDUPE_TTL);
    }
    await redis.del(`${dedupeKey}:processing`);
  });

  next();
};

function extractEventId(provider: string, body: any): string {
  switch (provider) {
    case 'stripe': return body.id;
    case 'paypal': return body.id;
    case 'paystack': return body.data?.id || body.event;
    case 'flutterwave': return body.data?.id || body.event;
    case 'apple': return body.notificationUUID;
    case 'google': return body.message?.messageId;
    default: return '';
  }
}
```

---

## Summary

### P0 Critical Items (Must Fix Before Production)

| # | Item | Service | Effort |
|---|------|---------|--------|
| 1 | `/version` endpoint | api-gateway | 2 hours |
| 2 | `/config/public` endpoint | api-gateway | 2 hours |
| 3 | Tenant service (basic) | NEW: tenant-service | 2 days |
| 4 | Idempotency middleware | payment-service | 4 hours |
| 5 | `/files/presign` endpoint | NEW: file-service | 1 day |
| 6 | `/audit/logs` endpoint | NEW: audit-service | 1 day |
| 7 | X-Request-Id correlation | shared-middleware | 4 hours |
| 8 | Webhook replay protection | payment-service | 4 hours |

**Total P0 Effort:** ~5 days

### P1 High Priority Items

| # | Item | Service | Effort |
|---|------|---------|--------|
| 1 | MFA endpoints | auth-service | 1 day |
| 2 | Full tenant CRUD | tenant-service | 2 days |
| 3 | File lifecycle endpoints | file-service | 1 day |
| 4 | Audit log detail/export | audit-service | 1 day |

**Total P1 Effort:** ~5 days

---

## Implementation Order

1. **Day 1:** Request correlation (X-Request-Id) + Error standardization
2. **Day 2:** System endpoints (/version, /config/public) + Idempotency middleware
3. **Day 3-4:** Tenant service (basic CRUD + members)
4. **Day 5:** File service + Audit service (basic)
5. **Day 6:** Webhook replay protection + testing
6. **Day 7:** MFA endpoints
7. **Day 8-10:** Full tenant features + file lifecycle + audit export

---

*Report generated as part of RideFlow SaaS Audit - Phase 1*
