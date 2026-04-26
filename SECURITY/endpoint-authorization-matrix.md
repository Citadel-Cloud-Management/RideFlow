# RideFlow Endpoint Authorization Matrix

## Security Audit Report - Backend Authorization Verification
**Agent**: AGENT 03 - Backend Authorization Engineer
**Date**: 2026-01-05
**Version**: 1.0.0

---

## Executive Summary

This document provides a comprehensive audit of all backend API endpoints in the RideFlow platform, documenting the authorization controls, middleware implementations, and access patterns for each service.

---

## 1. API Gateway (Central Authorization Point)

### Gateway-Level Middleware
| Middleware | Purpose | Status |
|------------|---------|--------|
| `authMiddleware` | JWT token validation | IMPLEMENTED |
| `optionalAuthMiddleware` | Non-mandatory auth for public routes | IMPLEMENTED |
| `rateLimiter` | Rate limiting protection | IMPLEMENTED |
| `helmet` | Security headers | IMPLEMENTED |
| `cors` | Cross-origin control | IMPLEMENTED |

### Route Authorization Matrix

| Route Pattern | Auth Required | Role Enforcement | Status |
|--------------|---------------|------------------|--------|
| `/api/v1/auth/*` | NO | N/A | PUBLIC |
| `/api/v1/pricing/*` | NO | N/A | PUBLIC |
| `/api/v1/promos/active` | NO | N/A | PUBLIC |
| `/api/v1/geocode/*` | NO | N/A | PUBLIC |
| `/api/v1/users/*` | YES | Token-based | PROTECTED |
| `/api/v1/rides/*` | YES | Token-based | PROTECTED |
| `/api/v1/drivers/*` | YES | Token-based | PROTECTED |
| `/api/v1/payments/*` | YES | Token-based | PROTECTED |
| `/api/v1/notifications/*` | YES | Token-based | PROTECTED |
| `/api/v1/matching/*` | YES | Token-based | PROTECTED |
| `/api/v1/loyalty/*` | YES | Token-based | PROTECTED |
| `/api/v1/safety/*` | YES | Token-based | PROTECTED |
| `/api/v1/subscriptions/*` | YES | Token-based | PROTECTED |
| `/api/v1/negotiations/*` | YES | Token-based | PROTECTED |
| `/api/v1/admin/*` | YES | Admin token | PROTECTED |

---

## 2. Auth Service

### Endpoints

| Method | Endpoint | Auth Required | Middleware | IDOR Check |
|--------|----------|---------------|------------|------------|
| POST | `/auth/register` | NO | `authRateLimiter`, `validateRequest` | N/A |
| POST | `/auth/login` | NO | `authRateLimiter`, `validateRequest` | N/A |
| POST | `/auth/login/phone` | NO | `authRateLimiter`, `validateRequest` | N/A |
| POST | `/auth/login/phone/verify` | NO | `authRateLimiter`, `validateRequest` | N/A |
| POST | `/auth/oauth/:provider` | NO | `authRateLimiter` | N/A |
| POST | `/auth/refresh` | NO | `validateRequest` | Token-bound |
| POST | `/auth/logout` | YES | `authenticate` | Session-bound |
| POST | `/auth/logout/all` | YES | `authenticate` | User-bound |
| GET | `/auth/me` | YES | `authenticate` | User-bound |
| POST | `/auth/password/change` | YES | `authenticate`, `validateRequest` | User-bound |
| POST | `/auth/password/reset` | NO | `authRateLimiter` | N/A |
| POST | `/auth/verify-token` | NO | N/A | Token validation only |

---

## 3. Ride Service

### Middleware Implementation
- `authenticate`: JWT verification with fallback to auth service
- `authorize('role')`: Role-based access control
- `validateRequest`: Request body/params validation

### Endpoints

| Method | Endpoint | Auth | Role | IDOR Protection |
|--------|----------|------|------|-----------------|
| POST | `/rides/estimate` | YES | Any | N/A |
| POST | `/rides` | YES | `rider` | Rider context from token |
| GET | `/rides/:rideId` | YES | Any | **Owner/Driver/Admin check** |
| GET | `/rides/:rideId/status` | YES | Any | MISSING - Needs ownership check |
| GET | `/rides/:rideId/tracking` | YES | Any | MISSING - Needs ownership check |
| POST | `/rides/:rideId/cancel` | YES | Any | **Owner/Driver/Admin check** |
| POST | `/rides/:rideId/rating` | YES | Any | **Participant check** |
| GET | `/rides/rider/active` | YES | `rider` | User-bound |
| GET | `/rides/rider/history` | YES | `rider` | User-bound |
| POST | `/rides/:rideId/accept` | YES | `driver` | Driver context validation |
| POST | `/rides/:rideId/decline` | YES | `driver` | Driver context validation |
| POST | `/rides/:rideId/arrived` | YES | `driver` | Driver assignment check |
| POST | `/rides/:rideId/start` | YES | `driver` | Driver assignment check |
| POST | `/rides/:rideId/complete` | YES | `driver` | Driver assignment check |
| GET | `/rides/driver/active` | YES | `driver` | User-bound |
| GET | `/rides/driver/history` | YES | `driver` | User-bound |
| POST | `/rides/:rideId/location` | YES | `driver` | **Driver assignment check** |
| GET | `/rides/admin/list` | YES | `admin` | Admin only |
| GET | `/rides/admin/stats` | YES | `admin` | Admin only |
| POST | `/rides/admin/:rideId/refund` | YES | `admin` | Admin only |

### Controller-Level Authorization
The `ride.controller.ts` implements ownership verification:
```typescript
// Authorization check at line 77
if (ride.riderId !== userId && ride.driverId !== userId && req.user!.role !== 'admin') {
  throw new AppError('Not authorized to view this ride', 403);
}
```

---

## 4. User Service

### Endpoints

| Method | Endpoint | Auth | IDOR Protection |
|--------|----------|------|-----------------|
| GET | `/users/me` | YES | Self-only (token-bound) |
| GET | `/users/:id` | YES | MISSING - Needs ownership |
| PUT | `/users/:id` | YES | **Self/Admin check** |
| DELETE | `/users/:id` | YES | **Self/Admin check** |
| GET | `/users/` | YES | Admin-intended |
| GET | `/users/search` | YES | Admin-intended |
| GET | `/users/:id/profile` | YES | MISSING - Needs ownership |
| PUT | `/users/:id/profile` | YES | **Self/Admin check** |
| POST | `/users/:id/avatar` | YES | **Self/Admin check** |
| GET | `/users/:id/favorites` | YES | MISSING - Needs ownership |
| POST | `/users/:id/favorites` | YES | **Self/Admin check** |
| PUT | `/users/:id/favorites/:favoriteId` | YES | **Self/Admin check** |
| DELETE | `/users/:id/favorites/:favoriteId` | YES | **Self/Admin check** |
| GET | `/users/:id/addresses` | YES | MISSING - Needs ownership |
| POST | `/users/:id/addresses` | YES | **Self/Admin check** |
| PUT | `/users/:id/addresses/:addressId` | YES | **Self/Admin check** |
| DELETE | `/users/:id/addresses/:addressId` | YES | **Self/Admin check** |
| GET | `/users/:id/preferences` | YES | MISSING - Needs ownership |
| PUT | `/users/:id/preferences` | YES | **Self/Admin check** |
| DELETE | `/users/:id/preferences/:key` | YES | **Self/Admin check** |
| GET | `/users/:id/notifications` | YES | MISSING - Needs ownership |
| PUT | `/users/:id/notifications` | YES | **Self/Admin check** |
| GET | `/users/:id/emergency-contacts` | YES | MISSING - Needs ownership |
| POST | `/users/:id/emergency-contacts` | YES | **Self/Admin check** |
| PUT | `/users/:id/emergency-contacts/:contactId` | YES | **Self/Admin check** |
| DELETE | `/users/:id/emergency-contacts/:contactId` | YES | **Self/Admin check** |

---

## 5. Driver Service

### CRITICAL FINDING - Missing Authorization
The driver service lacks authentication middleware at the route level. Routes are designed for **internal service-to-service** communication but could be exposed if routing is misconfigured.

| Method | Endpoint | Auth | Issue |
|--------|----------|------|-------|
| POST | `/drivers` | **NO** | Internal only |
| GET | `/drivers/:driverId` | **NO** | Internal only |
| GET | `/drivers/user/:userId` | **NO** | Internal only |
| PATCH | `/drivers/:driverId` | **NO** | Internal only |
| PUT | `/drivers/:driverId/vehicle` | **NO** | Internal only |
| PATCH | `/drivers/:driverId/status` | **NO** | Internal only |
| POST | `/drivers/:driverId/location` | **NO** | Internal only |
| GET | `/drivers/:driverId/location` | **NO** | Internal only |
| PATCH | `/drivers/:driverId/current-ride` | **NO** | Internal only |
| GET | `/drivers/:driverId/stats` | **NO** | Internal only |
| POST | `/drivers/:driverId/ratings` | **NO** | Internal only |
| GET | `/drivers/:driverId/earnings` | **NO** | Internal only |
| POST | `/drivers/bulk` | **NO** | Internal only |

**Risk Level**: MEDIUM - Protected by API Gateway, but lacks defense-in-depth

---

## 6. Admin Service

### Admin Authentication
- Uses separate admin JWT tokens with `adminAuthMiddleware`
- Tokens contain: `adminId`, `role`, `permissions`
- Permission-based authorization via `requirePermission()`
- Role-based authorization via `requireRole()`

### Endpoints

| Method | Endpoint | Auth | Permission Required |
|--------|----------|------|---------------------|
| POST | `/admin/auth/login` | NO | N/A |
| GET | `/admin/auth/me` | YES (admin) | N/A |
| GET | `/admin/dashboard/stats` | YES | `VIEW_ANALYTICS` |
| GET | `/admin/dashboard/period-stats` | YES | `VIEW_ANALYTICS` |
| GET | `/admin/users` | YES | `VIEW_USERS` |
| GET | `/admin/users/:userId` | YES | `VIEW_USERS` |
| PATCH | `/admin/users/:userId/status` | YES | `BAN_USERS` |
| GET | `/admin/drivers` | YES | `VIEW_DRIVERS` |
| GET | `/admin/drivers/:driverId` | YES | `VIEW_DRIVERS` |
| POST | `/admin/drivers/:driverId/approve` | YES | `APPROVE_DRIVERS` |
| POST | `/admin/drivers/:driverId/suspend` | YES | `SUSPEND_DRIVERS` |
| GET | `/admin/rides` | YES | `VIEW_RIDES` |
| GET | `/admin/rides/:rideId` | YES | `VIEW_RIDES` |
| POST | `/admin/rides/:rideId/cancel` | YES | `CANCEL_RIDES` |
| GET | `/admin/promotions` | YES | `MANAGE_PROMOTIONS` |
| POST | `/admin/promotions` | YES | `MANAGE_PROMOTIONS` |
| PATCH | `/admin/promotions/:promotionId` | YES | `MANAGE_PROMOTIONS` |
| DELETE | `/admin/promotions/:promotionId` | YES | `MANAGE_PROMOTIONS` |
| GET | `/admin/tickets` | YES | MISSING - Needs permission |
| GET | `/admin/tickets/:ticketId` | YES | MISSING - Needs permission |
| POST | `/admin/tickets/:ticketId/reply` | YES | MISSING - Needs permission |
| PATCH | `/admin/tickets/:ticketId/status` | YES | MISSING - Needs permission |
| GET | `/admin/audit-logs` | YES | `VIEW_LOGS` |
| GET | `/admin/admins` | YES | `MANAGE_ADMINS` |
| POST | `/admin/admins` | YES | `SUPER_ADMIN` role |
| PATCH | `/admin/admins/:adminId` | YES | `SUPER_ADMIN` role |
| DELETE | `/admin/admins/:adminId` | YES | `SUPER_ADMIN` role |

---

## 7. Payment Service

### CRITICAL FINDING - Missing Ownership Verification
Payment endpoints accept `userId` as a path parameter without verifying the requesting user owns the resource.

| Method | Endpoint | Auth | IDOR Issue |
|--------|----------|------|------------|
| GET | `/payments/users/:userId/payment-methods` | Delegated | **MISSING ownership check** |
| POST | `/payments/users/:userId/payment-methods` | Delegated | **MISSING ownership check** |
| DELETE | `/payments/users/:userId/methods/:methodId` | Delegated | **MISSING ownership check** |
| GET | `/payments/wallets/:userId/balance` | Delegated | **MISSING ownership check** |
| GET | `/payments/users/:userId/history` | Delegated | **MISSING ownership check** |
| GET | `/wallet/:userId` | Delegated | **MISSING ownership check** |
| GET | `/subscriptions/:userId` | Delegated | **MISSING ownership check** |
| POST | `/subscriptions/:userId/cancel` | Delegated | **MISSING ownership check** |
| GET | `/users/:userId/transactions` | Delegated | **MISSING ownership check** |

**Risk Level**: HIGH - Potential cross-user data access

---

## 8. Subscription Service

### Authorization Pattern
Uses `req.user?.id` from token for user-bound operations.

| Method | Endpoint | Auth | Ownership |
|--------|----------|------|-----------|
| GET | `/subscriptions/plans` | NO | N/A |
| GET | `/subscriptions/plans/:planId` | NO | N/A |
| GET | `/subscriptions/me` | YES | **User-bound (token)** |
| POST | `/subscriptions` | YES | **User-bound (token)** |
| POST | `/subscriptions/checkout` | YES | **User-bound (token)** |
| PATCH | `/subscriptions/me/plan` | YES | **User-bound (token)** |
| GET | `/subscriptions/me/plan-change/preview` | YES | **User-bound (token)** |
| POST | `/subscriptions/me/plan-change` | YES | **User-bound (token)** |
| POST | `/subscriptions/me/cancel` | YES | **User-bound (token)** |
| POST | `/subscriptions/me/resume` | YES | **User-bound (token)** |
| GET | `/subscriptions/me/usage` | YES | **User-bound (token)** |
| POST | `/subscriptions/benefits/apply` | YES | Accepts userId in body |
| GET | `/subscriptions/benefits/priority-matching/:userId` | YES | **MISSING ownership** |
| GET | `/subscriptions/benefits/free-cancellation/:userId` | YES | **MISSING ownership** |
| GET | `/subscriptions/benefits/priority-visibility/:driverId` | YES | **MISSING ownership** |
| POST | `/subscriptions/payment-methods/setup` | YES | **User-bound (token)** |
| GET | `/subscriptions/payment-methods` | YES | **User-bound (token)** |
| GET | `/subscriptions/invoices` | YES | **User-bound (token)** |

---

## 9. Notification Service

### CRITICAL FINDING - No Authentication
Internal service with no authentication middleware.

| Method | Endpoint | Auth | Issue |
|--------|----------|------|-------|
| POST | `/notifications/push` | **NO** | Internal only |
| POST | `/notifications/sms` | **NO** | Internal only |
| POST | `/notifications/email` | **NO** | Internal only |
| POST | `/notifications/devices` | **NO** | Internal only |
| DELETE | `/notifications/devices` | **NO** | Internal only |
| GET | `/notifications/users/:userId/preferences` | **NO** | **User data exposed** |
| PUT | `/notifications/users/:userId/preferences` | **NO** | **User data modifiable** |
| POST | `/notifications/bulk` | **NO** | Internal only |

**Risk Level**: HIGH if exposed externally

---

## 10. Matching Service

Internal service with no authentication middleware.

| Method | Endpoint | Auth | Purpose |
|--------|----------|------|---------|
| POST | `/matching/find` | NO | Internal |
| POST | `/matching/best` | NO | Internal |
| POST | `/matching/assigned` | NO | Internal |
| POST | `/matching/cancelled` | NO | Internal |
| GET | `/matching/stats` | NO | Internal |
| GET | `/matching/driver/:driverId/available` | NO | Internal |
| POST | `/drivers/:driverId/location` | NO | Internal |
| DELETE | `/drivers/:driverId` | NO | Internal |

---

## 11. Safety Service

### Partial Authorization
Uses `extractUser` middleware that reads from token or headers.

| Method | Endpoint | Auth | Ownership |
|--------|----------|------|-----------|
| POST | `/safety/sos` | YES | User-bound |
| POST | `/safety/sos/:id/acknowledge` | **NO** | Admin-intended |
| POST | `/safety/sos/:id/resolve` | **NO** | Admin-intended |
| GET | `/safety/sos/active` | **NO** | Admin-intended |
| POST | `/safety/trip-share` | YES | User-bound |
| GET | `/safety/trip-share/:code` | **NO** | Public by design |
| DELETE | `/safety/trip-share/:id` | YES | **MISSING ownership** |
| POST | `/safety/emergency-contacts` | YES | User-bound |
| GET | `/safety/emergency-contacts` | YES | User-bound |
| DELETE | `/safety/emergency-contacts/:id` | YES | **MISSING ownership** |
| POST | `/safety/verification/initiate` | YES | User-bound |
| GET | `/safety/verification/status` | YES | User-bound |
| PUT | `/safety/verification/update` | **NO** | Admin-intended |
| POST | `/safety/incidents` | YES | User-bound |
| GET | `/safety/incidents` | YES | User-bound |
| PUT | `/safety/incidents/:id/status` | **NO** | Admin-intended |
| GET | `/safety/score` | YES | User-bound |
| POST | `/safety/score/recalculate` | YES | User-bound |
| GET | `/safety/zones/check` | **NO** | Public |
| GET | `/safety/zones/nearby` | **NO** | Public |

---

## 12. Negotiation Service

| Method | Endpoint | Auth | Ownership |
|--------|----------|------|-----------|
| POST | `/negotiations/fare-suggestion` | NO | N/A |
| POST | `/negotiations` | YES | **User-bound (token)** |
| GET | `/negotiations/active` | YES | **User-bound (token)** |
| GET | `/negotiations/:negotiationId` | YES | MISSING ownership |
| POST | `/negotiations/:negotiationId/offers/:offerId/accept` | YES | **Rider ownership check** |
| POST | `/negotiations/:negotiationId/offers/:offerId/counter` | YES | User-bound |
| POST | `/negotiations/:negotiationId/cancel` | YES | **Rider ownership check** |
| POST | `/negotiations/:negotiationId/offers` | YES | Driver-bound |
| POST | `/negotiations/offers/:offerId/withdraw` | YES | **Driver ownership check** |

---

## 13. Loyalty Service

| Method | Endpoint | Auth | Ownership |
|--------|----------|------|-----------|
| GET | `/loyalty/status` | YES | **User-bound (token)** |
| GET | `/loyalty/tiers` | NO | N/A |
| GET | `/loyalty/benefits` | YES | **User-bound (token)** |
| GET | `/loyalty/points/history` | YES | **User-bound (token)** |
| POST | `/loyalty/points/ride` | YES | Accepts userId in body |
| GET | `/loyalty/rewards` | YES | **User-bound (token)** |
| POST | `/loyalty/rewards/:rewardId/redeem` | YES | **User-bound (token)** |
| GET | `/loyalty/challenges` | YES | **User-bound (token)** |
| POST | `/loyalty/challenges/:challengeId/join` | YES | **User-bound (token)** |
| POST | `/loyalty/challenges/:userChallengeId/claim` | YES | **User-bound (token)** |
| GET | `/loyalty/referral` | YES | **User-bound (token)** |
| POST | `/loyalty/referral/apply` | YES | **User-bound (token)** |
| GET | `/loyalty/leaderboard` | NO | N/A |
| GET | `/loyalty/leaderboard/me` | YES | **User-bound (token)** |
| GET | `/loyalty/benefits/:userId` | YES | **MISSING ownership** |

---

## 14. Pricing Service

Internal service with no authentication.

| Method | Endpoint | Auth | Purpose |
|--------|----------|------|---------|
| POST | `/pricing/estimate` | NO | Public fare estimates |
| POST | `/pricing/calculate` | NO | Internal |
| GET | `/pricing/eta` | NO | Public |
| GET | `/pricing/surge` | NO | Public |
| POST | `/pricing/surge` | NO | Admin/Internal |
| POST | `/pricing/promo/apply` | NO | Internal |
| POST | `/pricing/promo` | NO | Admin/Internal |

---

## Summary of Findings

### Authorization Coverage

| Service | Endpoints | Auth Protected | % Coverage |
|---------|-----------|----------------|------------|
| API Gateway | N/A | N/A | 100% (central auth) |
| Auth Service | 12 | 6 | 50% (intentional) |
| Ride Service | 17 | 17 | 100% |
| User Service | 24 | 24 | 100% |
| Driver Service | 13 | 0 | 0% (internal) |
| Admin Service | 23 | 22 | 96% |
| Payment Service | 15+ | 15+ | 100% (gateway) |
| Subscription Service | 20+ | 17 | 85% |
| Notification Service | 8 | 0 | 0% (internal) |
| Matching Service | 8 | 0 | 0% (internal) |
| Safety Service | 18 | 11 | 61% |
| Negotiation Service | 9 | 8 | 89% |
| Loyalty Service | 15 | 12 | 80% |
| Pricing Service | 7 | 0 | 0% (public/internal) |

### IDOR Vulnerability Assessment

| Risk Level | Count | Services |
|------------|-------|----------|
| HIGH | 9 | Payment, User (GET endpoints) |
| MEDIUM | 6 | Subscription benefits, Loyalty, Safety |
| LOW | 3 | Ride status/tracking |
| NONE | 45+ | Properly protected endpoints |

---

## Recommendations

1. **Payment Service**: Add user ownership verification for all `/users/:userId/*` endpoints
2. **User Service**: Add ownership checks to GET endpoints for profiles, favorites, addresses, preferences
3. **Admin Service**: Add permission requirements to ticket management endpoints
4. **Safety Service**: Add ownership verification for trip share and emergency contact deletion
5. **Internal Services**: Implement service-to-service authentication (API keys or mTLS)
6. **Subscription Service**: Add ownership checks to benefit lookup endpoints
7. **Ride Service**: Add ownership checks to status and tracking endpoints
