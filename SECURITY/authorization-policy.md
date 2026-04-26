# RideFlow Authorization Policy Document

## Security Policy - Backend Access Control
**Agent**: AGENT 03 - Backend Authorization Engineer
**Date**: 2026-01-05
**Status**: NOT_CONVERGED - Action Required

---

## 1. Executive Summary

This document defines the authorization policy for the RideFlow ride-hailing platform based on a comprehensive security audit. The audit identified several authorization gaps requiring remediation before the platform can be considered production-ready from a security standpoint.

### Verdict: NOT_CONVERGED

**Reason**: 18 IDOR vulnerabilities identified across Payment Service and User Service. Internal services lack defense-in-depth authentication.

---

## 2. Authorization Architecture

### 2.1 Layered Security Model

```
[Client] --> [API Gateway] --> [Microservice] --> [Database]
                 |                   |
           [JWT Validation]    [Business Logic]
           [Rate Limiting]     [Ownership Check]
           [Role Forwarding]   [Permission Check]
```

### 2.2 Authentication Flow

1. **Client Authentication**: JWT tokens issued by Auth Service
2. **Gateway Validation**: API Gateway validates JWT and extracts user context
3. **Header Forwarding**: User context forwarded via headers to downstream services
4. **Service Validation**: Each service should re-validate ownership and permissions

### 2.3 Current State vs Required State

| Aspect | Current State | Required State |
|--------|---------------|----------------|
| Gateway Auth | Implemented | Maintained |
| Service-Level Auth | Partial | 100% Coverage |
| IDOR Protection | 71% | 100% |
| S2S Auth | None | API Keys/mTLS |
| Audit Logging | Admin only | All services |

---

## 3. Role-Based Access Control (RBAC)

### 3.1 User Roles

| Role | Description | Access Scope |
|------|-------------|--------------|
| `rider` | Ride customer | Own rides, profile, payments |
| `driver` | Ride provider | Own rides, earnings, vehicle |
| `admin` | Platform administrator | All resources per permission |

### 3.2 Admin Role Hierarchy

```
SUPER_ADMIN
    |
    +-- ADMIN
    |      |
    |      +-- SUPPORT
    |      +-- ANALYST
    |      +-- MARKETING
```

### 3.3 Admin Permissions

| Permission | Description | Roles |
|------------|-------------|-------|
| VIEW_USERS | View user information | ALL |
| EDIT_USERS | Edit user profiles | ADMIN, SUPER_ADMIN |
| BAN_USERS | Ban/suspend users | ADMIN, SUPER_ADMIN |
| DELETE_USERS | Delete user accounts | SUPER_ADMIN |
| VIEW_DRIVERS | View driver information | ALL |
| APPROVE_DRIVERS | Approve new drivers | ADMIN, SUPER_ADMIN |
| SUSPEND_DRIVERS | Suspend drivers | ADMIN, SUPER_ADMIN |
| VIEW_RIDES | View ride details | ALL |
| CANCEL_RIDES | Cancel active rides | ADMIN, SUPPORT, SUPER_ADMIN |
| REFUND_RIDES | Issue ride refunds | ADMIN, SUPPORT, SUPER_ADMIN |
| VIEW_PAYMENTS | View payment data | ALL except MARKETING |
| PROCESS_REFUNDS | Process refunds | ADMIN, SUPPORT, SUPER_ADMIN |
| VIEW_REPORTS | Access reports | ALL except SUPPORT |
| EXPORT_DATA | Export data | ANALYST, MARKETING, SUPER_ADMIN |
| VIEW_ANALYTICS | Access analytics | ALL |
| MANAGE_PROMOTIONS | Create/edit promotions | ADMIN, MARKETING, SUPER_ADMIN |
| MANAGE_SETTINGS | Modify settings | SUPER_ADMIN |
| VIEW_LOGS | Access audit logs | ADMIN, SUPER_ADMIN |
| MANAGE_ADMINS | Manage admin accounts | SUPER_ADMIN |

---

## 4. Service Authorization Policies

### 4.1 Auth Service Policy

**Principle**: Minimal exposure, rate-limited public endpoints

```
PUBLIC ENDPOINTS:
- POST /auth/register      [Rate Limited]
- POST /auth/login         [Rate Limited]
- POST /auth/login/phone/* [Rate Limited]
- POST /auth/oauth/:provider [Rate Limited]
- POST /auth/refresh       [Token Required]
- POST /auth/password/reset [Rate Limited]
- POST /auth/verify-token  [Internal]

PROTECTED ENDPOINTS:
- POST /auth/logout        [User Token]
- POST /auth/logout/all    [User Token]
- GET  /auth/me            [User Token]
- POST /auth/password/change [User Token]
- POST /auth/phone/*       [User Token]
```

### 4.2 Ride Service Policy

**Principle**: Role-based access with ownership verification

```
RIDER ONLY:
- POST /rides              [create_ride]
- GET  /rides/rider/*      [own_rides_only]

DRIVER ONLY:
- POST /rides/:id/accept   [driver_assignment]
- POST /rides/:id/decline  [driver_assignment]
- POST /rides/:id/arrived  [assigned_driver_only]
- POST /rides/:id/start    [assigned_driver_only]
- POST /rides/:id/complete [assigned_driver_only]
- GET  /rides/driver/*     [own_rides_only]
- POST /rides/:id/location [assigned_driver_only]

PARTICIPANT ACCESS:
- GET  /rides/:id          [rider_or_driver_or_admin]
- GET  /rides/:id/status   [rider_or_driver_or_admin] ** NEEDS FIX **
- GET  /rides/:id/tracking [rider_or_driver_or_admin] ** NEEDS FIX **
- POST /rides/:id/cancel   [rider_or_driver_or_admin]
- POST /rides/:id/rating   [rider_or_driver]

ADMIN ONLY:
- GET  /rides/admin/*      [admin_role]
- POST /rides/admin/:id/*  [admin_role]
```

### 4.3 User Service Policy

**Principle**: Self-access with admin override

```
SELF ONLY:
- GET  /users/me           [token_bound]

SELF OR ADMIN:
- GET  /users/:id          ** NEEDS FIX - currently any auth **
- PUT  /users/:id          [self_or_admin]
- DELETE /users/:id        [self_or_admin]
- GET  /users/:id/profile  ** NEEDS FIX - currently any auth **
- PUT  /users/:id/profile  [self_or_admin]
- POST /users/:id/avatar   [self_or_admin]
- GET  /users/:id/favorites ** NEEDS FIX **
- POST /users/:id/favorites [self_or_admin]
- PUT  /users/:id/favorites/* [self_or_admin]
- DELETE /users/:id/favorites/* [self_or_admin]
- GET  /users/:id/addresses ** NEEDS FIX - HIGH RISK **
- POST /users/:id/addresses [self_or_admin]
- PUT  /users/:id/addresses/* [self_or_admin]
- DELETE /users/:id/addresses/* [self_or_admin]
- GET  /users/:id/emergency-contacts ** NEEDS FIX - HIGH RISK **
- POST /users/:id/emergency-contacts [self_or_admin]

ADMIN ONLY:
- GET  /users              [admin_role]
- GET  /users/search       [admin_role]
```

### 4.4 Payment Service Policy

**Principle**: Strict ownership verification required

```
** ALL ENDPOINTS NEED OWNERSHIP VERIFICATION **

REQUIRED POLICY:
- GET  /payments/users/:userId/*     [self_or_admin]
- POST /payments/users/:userId/*     [self_or_admin]
- DELETE /payments/users/:userId/*   [self_or_admin]
- GET  /wallet/:userId               [self_or_admin]
- GET  /subscriptions/:userId        [self_or_admin]
- POST /subscriptions/:userId/cancel [self_or_admin]

INTERNAL ONLY:
- POST /payments/authorize           [service_token]
- POST /payments/capture             [service_token]
- POST /payments/refund              [service_token]
- POST /payments/transfer            [service_token]
```

### 4.5 Admin Service Policy

**Principle**: Permission-based access control

```
PUBLIC:
- POST /admin/auth/login   [rate_limited]

ADMIN AUTHENTICATED:
- GET  /admin/auth/me      [admin_token]

PERMISSION REQUIRED:
- GET  /admin/dashboard/*  [VIEW_ANALYTICS]
- GET  /admin/users        [VIEW_USERS]
- GET  /admin/users/:id    [VIEW_USERS]
- PATCH /admin/users/:id/* [BAN_USERS]
- GET  /admin/drivers      [VIEW_DRIVERS]
- GET  /admin/drivers/:id  [VIEW_DRIVERS]
- POST /admin/drivers/:id/approve [APPROVE_DRIVERS]
- POST /admin/drivers/:id/suspend [SUSPEND_DRIVERS]
- GET  /admin/rides        [VIEW_RIDES]
- GET  /admin/rides/:id    [VIEW_RIDES]
- POST /admin/rides/:id/cancel [CANCEL_RIDES]
- GET  /admin/promotions   [MANAGE_PROMOTIONS]
- POST /admin/promotions   [MANAGE_PROMOTIONS]
- PATCH /admin/promotions/* [MANAGE_PROMOTIONS]
- DELETE /admin/promotions/* [MANAGE_PROMOTIONS]
- GET  /admin/tickets      ** NEEDS PERMISSION ** (SUPPORT?)
- GET  /admin/tickets/:id  ** NEEDS PERMISSION ** (SUPPORT?)
- POST /admin/tickets/:id/reply ** NEEDS PERMISSION ** (SUPPORT?)
- PATCH /admin/tickets/:id/status ** NEEDS PERMISSION ** (SUPPORT?)
- GET  /admin/audit-logs   [VIEW_LOGS]
- GET  /admin/admins       [MANAGE_ADMINS]

SUPER_ADMIN ONLY:
- POST /admin/admins       [SUPER_ADMIN]
- PATCH /admin/admins/:id  [SUPER_ADMIN]
- DELETE /admin/admins/:id [SUPER_ADMIN]
```

### 4.6 Internal Service Policy

**Principle**: Service-to-service authentication required

```
INTERNAL SERVICES (NO USER ACCESS):
- driver-service           [service_auth_required]
- notification-service     [service_auth_required]
- matching-service         [service_auth_required]
- pricing-service          [service_auth_required]

RECOMMENDED IMPLEMENTATION:
1. API Key validation
2. mTLS certificate validation
3. Internal JWT with service identity
4. IP whitelist (container network only)
```

---

## 5. IDOR Prevention Requirements

### 5.1 Ownership Verification Pattern

All endpoints accessing user-specific resources MUST implement:

```typescript
// Pattern 1: Self-or-Admin Check
function verifySelfOrAdmin(req: Request, resourceUserId: string): boolean {
  const requestingUserId = req.user?.userId;
  const requestingRole = req.user?.role;

  if (!requestingUserId) return false;
  if (requestingRole === 'admin') return true;
  return requestingUserId === resourceUserId;
}

// Pattern 2: Resource Ownership Check
async function verifyResourceOwnership(
  req: Request,
  resourceId: string,
  resourceType: string
): Promise<boolean> {
  const resource = await getResource(resourceType, resourceId);
  if (!resource) return false;

  const requestingUserId = req.user?.userId;
  const requestingRole = req.user?.role;

  if (requestingRole === 'admin') return true;
  return resource.userId === requestingUserId ||
         resource.riderId === requestingUserId ||
         resource.driverId === requestingUserId;
}
```

### 5.2 Vulnerable Endpoints Requiring Fix

| Priority | Service | Endpoint | Fix Required |
|----------|---------|----------|--------------|
| CRITICAL | payment-service | ALL /users/:userId/* | Add ownership check |
| CRITICAL | user-service | GET /users/:id | Add self-or-admin |
| CRITICAL | user-service | GET /users/:id/addresses | Add self-or-admin |
| CRITICAL | user-service | GET /users/:id/emergency-contacts | Add self-or-admin |
| HIGH | user-service | GET /users/:id/profile | Add self-or-admin |
| HIGH | user-service | GET /users/:id/favorites | Add self-or-admin |
| HIGH | user-service | GET /users/:id/preferences | Add self-or-admin |
| HIGH | user-service | GET /users/:id/notifications | Add self-or-admin |
| MEDIUM | ride-service | GET /rides/:id/status | Add participant check |
| MEDIUM | ride-service | GET /rides/:id/tracking | Add participant check |
| MEDIUM | safety-service | DELETE /safety/trip-share/:id | Add owner check |
| MEDIUM | safety-service | DELETE /safety/emergency-contacts/:id | Add owner check |
| LOW | subscription-service | GET /benefits/:userId | Restrict to self/internal |
| LOW | loyalty-service | GET /benefits/:userId | Restrict to self/internal |
| LOW | negotiation-service | GET /negotiations/:id | Add participant check |

---

## 6. Subscription and Feature Gate Enforcement

### 6.1 Subscription Status Checks

All subscription-gated features MUST verify:

```typescript
function verifyActiveSubscription(subscription: Subscription): boolean {
  return subscription !== null &&
         subscription.status === SubscriptionStatus.ACTIVE;
}
```

### 6.2 Benefit Application Rules

| Benefit | Check Required | Bypass Risk |
|---------|----------------|-------------|
| Surge Cap | `subscription.status === ACTIVE` | None |
| Discount % | `subscription.status === ACTIVE` | None |
| Priority Matching | `subscription.status === ACTIVE` | None |
| Free Cancellation | `subscription.status === ACTIVE` | None |
| Unlimited Rides | `subscription.status === ACTIVE` | None |

**Current Implementation**: COMPLIANT

---

## 7. Driver Approval State Enforcement

### 7.1 Driver Status Flow

```
[New Driver] --> PENDING --> [Admin Review] --> APPROVED
                                     |
                                     v
                                 SUSPENDED --> [Appeal] --> APPROVED
                                     |
                                     v
                                  BANNED
```

### 7.2 Status-Based Access Rules

| Status | Can Accept Rides | Can Go Online | Requires Action |
|--------|-----------------|---------------|-----------------|
| PENDING | NO | NO | Document verification |
| APPROVED | YES | YES | None |
| SUSPENDED | NO | NO | Admin review |
| BANNED | NO | NO | Account terminated |

**Enforcement Location**: Admin Service (permission-protected)

**Current Implementation**: COMPLIANT

---

## 8. Required Remediations

### 8.1 Critical (Must Fix Before Production)

1. **Payment Service IDOR Fixes**
   - Add ownership verification middleware
   - Verify requesting user matches :userId parameter
   - Allow admin override

2. **User Service IDOR Fixes**
   - Add self-or-admin checks to all GET endpoints
   - Protect address and emergency contact data

### 8.2 High Priority (Fix Within 2 Weeks)

1. **Internal Service Authentication**
   - Implement API key validation for driver-service
   - Implement API key validation for notification-service
   - Implement API key validation for matching-service

2. **Admin Service Permission Gaps**
   - Add permission requirements to ticket endpoints
   - Create MANAGE_TICKETS permission

### 8.3 Medium Priority (Fix Within 30 Days)

1. **Ride Service Ownership Checks**
   - Add participant verification to status endpoint
   - Add participant verification to tracking endpoint

2. **Safety Service Fixes**
   - Add authentication to admin endpoints
   - Add ownership check to delete operations

### 8.4 Low Priority (Recommended)

1. **Service-to-Service Audit Logging**
2. **Rate Limiting at Service Level**
3. **Request Correlation IDs**

---

## 9. Security Testing Requirements

### 9.1 Authorization Test Cases

```
TC-001: Verify user cannot access another user's profile
TC-002: Verify user cannot access another user's payment methods
TC-003: Verify user cannot access another user's ride history
TC-004: Verify rider cannot use driver-only endpoints
TC-005: Verify driver cannot use admin endpoints
TC-006: Verify admin permissions are enforced correctly
TC-007: Verify subscription benefits only apply to active subscriptions
TC-008: Verify suspended drivers cannot go online
TC-009: Verify pending drivers cannot accept rides
TC-010: Verify token revocation prevents access
```

### 9.2 Penetration Testing Scope

- IDOR attacks on all /users/:userId endpoints
- Role escalation attempts
- Token manipulation attacks
- Parameter tampering on ownership IDs
- Session fixation attacks

---

## 10. Compliance Checklist

| Requirement | Status | Evidence |
|-------------|--------|----------|
| JWT Authentication | PASS | API Gateway middleware |
| Role-Based Access | PASS | authorize() middleware |
| Permission-Based Access | PASS | Admin service |
| Session Management | PASS | Auth service |
| Rate Limiting | PASS | API Gateway |
| IDOR Prevention | FAIL | 18 vulnerabilities |
| S2S Authentication | FAIL | Not implemented |
| Audit Logging | PARTIAL | Admin service only |

---

## 11. Appendix: Middleware Implementation Reference

### 11.1 API Gateway Auth Middleware

Location: `backend/services/api-gateway/src/middleware/auth.ts`

```typescript
export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const token = authHeader.split(' ')[1];
  const decoded = jwt.verify(token, config.jwtSecret) as JWTPayload;

  req.user = decoded;
  req.headers['x-user-id'] = decoded.userId;
  req.headers['x-user-email'] = decoded.email;
  req.headers['x-user-role'] = decoded.role;

  next();
}
```

### 11.2 Ride Service Authorization

Location: `backend/services/ride-service/src/middleware/auth.ts`

```typescript
export function authorize(...allowedRoles: Array<'rider' | 'driver' | 'admin'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError('Not authorized to access this resource', 403));
      return;
    }
    next();
  };
}
```

### 11.3 Admin Permission Middleware

Location: `backend/services/admin-service/src/middleware/auth.ts`

```typescript
export const requirePermission = (...permissions: AdminPermission[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.admin) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const hasPermission = permissions.some((p) => req.admin!.permissions.includes(p));
    if (!hasPermission) {
      res.status(403).json({ error: 'Insufficient permissions' });
      return;
    }
    next();
  };
};
```

---

## 12. Document Control

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0.0 | 2026-01-05 | Agent 03 | Initial audit findings |

**Next Review Date**: After remediation completion
**Review Frequency**: Quarterly
