# RideFlow API Inventory Document

**Generated:** January 4, 2026
**Audit Phase:** Phase 0 - Inventory
**Platform:** RideFlow Ride-Hailing SaaS

---

## Executive Summary

This document provides a comprehensive inventory of all API endpoints, services, and integrations in the RideFlow platform. The platform consists of **22 microservices** exposing **150+ API endpoints** across multiple functional domains.

---

## API Inventory by Category

### 1. SYSTEM ENDPOINTS

| Endpoint | Method | Service | Description | Auth |
|----------|--------|---------|-------------|------|
| `/health` | GET | All Services | Health check | None |
| `/api/v1/health` | GET | API Gateway | Gateway health | None |
| `/metrics` | GET | All Services | Prometheus metrics | Internal |
| `/ready` | GET | All Services | Readiness probe | None |
| `/live` | GET | All Services | Liveness probe | None |

**Status:** Partial - `/version` and `/config/public` missing

---

### 2. AUTH ENDPOINTS

**Service:** auth-service
**Base Path:** `/api/v1/auth`

| Endpoint | Method | Description | Auth | Idempotency |
|----------|--------|-------------|------|-------------|
| `/register` | POST | User registration | None | No |
| `/login` | POST | Email/password login | None | No |
| `/login/phone` | POST | Phone OTP login | None | No |
| `/login/phone/verify` | POST | Verify phone OTP | None | No |
| `/oauth/:provider` | POST | OAuth login (Google/Apple/Facebook) | None | No |
| `/oauth/:provider/callback` | GET | OAuth callback | None | No |
| `/refresh` | POST | Refresh access token | Refresh Token | No |
| `/logout` | POST | Single device logout | Bearer | No |
| `/logout/all` | POST | All devices logout | Bearer | No |
| `/me` | GET | Get current user | Bearer | N/A |
| `/password/change` | POST | Change password | Bearer | No |
| `/password/reset` | POST | Request password reset | None | No |
| `/password/reset/confirm` | POST | Confirm password reset | Token | No |
| `/phone/send-otp` | POST | Send phone verification OTP | Bearer | No |
| `/phone/verify` | POST | Verify phone number | Bearer | No |
| `/verify-token` | POST | Internal token verification | Internal | N/A |

**Integrations:** Twilio (SMS), SendGrid (Email), OAuth Providers

---

### 3. USER ENDPOINTS

**Service:** user-service
**Base Path:** `/api/v1/users`

| Endpoint | Method | Description | Auth | RBAC |
|----------|--------|-------------|------|------|
| `/me` | GET | Get current user profile | Bearer | User |
| `/:id` | GET | Get user by ID | Bearer | Admin/Self |
| `/:id` | PUT | Update user | Bearer | Admin/Self |
| `/:id` | DELETE | Delete user | Bearer | Admin/Self |
| `/` | GET | List users | Bearer | Admin |
| `/search` | GET | Search users | Bearer | Admin |
| `/:id/profile` | GET | Get detailed profile | Bearer | Admin/Self |
| `/:id/profile` | PUT | Update profile | Bearer | Self |
| `/profile/complete` | POST | Complete profile setup | Bearer | Self |
| `/:id/avatar` | POST | Upload avatar | Bearer | Self |
| `/:id/favorites` | GET | Get saved locations | Bearer | Self |
| `/:id/favorites` | POST | Add saved location | Bearer | Self |
| `/:id/favorites/:favoriteId` | PUT | Update saved location | Bearer | Self |
| `/:id/favorites/:favoriteId` | DELETE | Delete saved location | Bearer | Self |
| `/:id/addresses` | GET/POST/PUT/DELETE | Address management | Bearer | Self |
| `/:id/preferences` | GET/PUT/DELETE | User preferences | Bearer | Self |
| `/:id/notifications` | GET/PUT | Notification settings | Bearer | Self |
| `/:id/emergency-contacts` | GET/POST/PUT/DELETE | Emergency contacts | Bearer | Self |

**Integrations:** AWS S3 (avatar storage)

---

### 4. TENANT ENDPOINTS

**Status:** NOT IMPLEMENTED - Multi-tenancy not found
**Required for SaaS:**

| Endpoint | Method | Description | Priority |
|----------|--------|-------------|----------|
| `/tenants` | POST | Create tenant | P0 |
| `/tenants` | GET | List tenants (admin) | P0 |
| `/tenants/:id` | GET | Get tenant details | P0 |
| `/tenants/:id` | PUT | Update tenant | P0 |
| `/tenants/:id` | DELETE | Delete tenant | P0 |
| `/tenants/:id/members` | GET | List tenant members | P0 |
| `/tenants/:id/members` | POST | Invite member | P0 |
| `/tenants/:id/members/:memberId` | DELETE | Remove member | P0 |
| `/tenants/:id/settings` | GET/PUT | Tenant settings | P1 |

---

### 5. BILLING & SUBSCRIPTION ENDPOINTS

**Services:** payment-service, subscription-service
**Base Path:** `/api/v1`

#### Plans & Subscriptions

| Endpoint | Method | Description | Auth | Idempotency |
|----------|--------|-------------|------|-------------|
| `/plans` | GET | List subscription plans | None | N/A |
| `/plans/:planId` | GET | Get plan details | None | N/A |
| `/subscriptions/:userId` | GET | Get user subscription | Bearer | N/A |
| `/subscriptions/checkout` | POST | Create subscription | Bearer | Required |
| `/subscriptions/:userId/cancel` | POST | Cancel subscription | Bearer | Required |
| `/subscriptions/:userId/upgrade` | POST | Upgrade plan | Bearer | Required |

#### Payments

| Endpoint | Method | Description | Auth | Idempotency |
|----------|--------|-------------|------|-------------|
| `/api/providers` | GET | List payment providers | Bearer | N/A |
| `/users/:userId/payment-methods` | GET | List payment methods | Bearer | N/A |
| `/users/:userId/payment-methods` | POST | Add payment method | Bearer | Required |
| `/users/:userId/payment-methods/:id` | DELETE | Remove payment method | Bearer | No |
| `/users/:userId/payment-methods/:id/default` | PATCH | Set default method | Bearer | No |
| `/checkout-session` | POST | Create checkout | Bearer | Required |
| `/payment-intents` | POST | Create payment intent | Bearer | Required |
| `/transactions/:id/capture` | POST | Capture payment | Bearer | Required |
| `/transactions/:id/refund` | POST | Refund payment | Bearer | Required |
| `/users/:userId/transactions` | GET | Transaction history | Bearer | N/A |

#### Wallet

| Endpoint | Method | Description | Auth | Idempotency |
|----------|--------|-------------|------|-------------|
| `/wallet/:userId` | GET | Get wallet balance | Bearer | N/A |
| `/wallet/topup` | POST | Top up wallet | Bearer | Required |
| `/coins/packages` | GET | Get coin packages | Bearer | N/A |

#### Provider-Specific

| Provider | Endpoints |
|----------|-----------|
| Stripe | `/stripe/setup-intent`, `/stripe/billing-portal` |
| PayPal | `/paypal/create-order`, `/paypal/capture/:orderId`, `/paypal/client-token` |
| Flutterwave | `/flutterwave/init`, `/flutterwave/verify/:reference`, `/flutterwave/banks/:country` |
| Paystack | `/paystack/init`, `/paystack/verify/:reference`, `/paystack/banks`, `/paystack/resolve-account` |
| Apple IAP | `/iap/validate` (iOS) |
| Google Play | `/iap/validate` (Android) |

---

### 6. WEBHOOK ENDPOINTS

**Service:** payment-service
**Base Path:** `/api/webhooks`

| Endpoint | Method | Provider | Signature Verification |
|----------|--------|----------|------------------------|
| `/stripe` | POST | Stripe | `stripe-signature` header |
| `/paypal` | POST | PayPal | `paypal-transmission-sig` header |
| `/flutterwave` | POST | Flutterwave | `verif-hash` header |
| `/paystack` | POST | Paystack | HMAC SHA512 signature |
| `/apple` | POST | Apple App Store | JWT verification |
| `/google` | POST | Google Play | Pub/Sub message verification |

**Security Requirements:**
- Signature verification: All implemented
- Replay protection: Needs verification
- Idempotency: Needs verification

---

### 7. RIDE ENDPOINTS

**Service:** ride-service
**Base Path:** `/api/v1/rides`

| Endpoint | Method | Description | Auth |
|----------|--------|-------------|------|
| `/` | POST | Create ride request | Bearer (Rider) |
| `/:rideId` | GET | Get ride details | Bearer |
| `/:rideId/status` | GET | Get ride status | Bearer |
| `/:rideId/accept` | POST | Accept ride | Bearer (Driver) |
| `/:rideId/start` | POST | Start ride | Bearer (Driver) |
| `/:rideId/complete` | POST | Complete ride | Bearer (Driver) |
| `/:rideId/cancel` | POST | Cancel ride | Bearer |
| `/:rideId/rate` | POST | Rate ride | Bearer |
| `/:rideId/route` | POST | Update route | Bearer |
| `/:rideId/location` | POST | Update location | Bearer |
| `/user/:userId` | GET | User's ride history | Bearer |
| `/driver/:driverId` | GET | Driver's ride history | Bearer |
| `/active` | GET | Active rides nearby | Bearer |
| `/search` | POST | Search available rides | Bearer |
| `/history` | GET | Ride history | Bearer |
| `/stats` | GET | Ride statistics | Bearer |

**Real-time:** Socket.io for live updates

---

### 8. DRIVER ENDPOINTS

**Service:** driver-service
**Base Path:** `/api/v1/drivers`

| Endpoint | Method | Description | Auth |
|----------|--------|-------------|------|
| `/` | POST | Create driver profile | Bearer |
| `/:driverId` | GET | Get driver details | Bearer |
| `/user/:userId` | GET | Get driver by user ID | Bearer |
| `/:driverId` | PATCH | Update driver info | Bearer (Driver) |
| `/:driverId/vehicle` | PUT | Update vehicle | Bearer (Driver) |
| `/:driverId/status` | PATCH | Update status (online/offline) | Bearer (Driver) |
| `/:driverId/location` | POST | Update location | Bearer (Driver) |
| `/:driverId/location` | GET | Get location | Bearer |
| `/:driverId/current-ride` | PATCH | Update current ride | Bearer |
| `/:driverId/stats` | GET | Get statistics | Bearer |
| `/:driverId/ratings` | POST | Submit rating | Bearer (Rider) |
| `/:driverId/earnings` | GET | Get earnings | Bearer (Driver) |
| `/bulk` | POST | Bulk import | Bearer (Admin) |

---

### 9. FILES ENDPOINTS

**Status:** PARTIAL IMPLEMENTATION

| Endpoint | Method | Service | Description | Status |
|----------|--------|---------|-------------|--------|
| `/users/:id/avatar` | POST | user-service | Avatar upload | Implemented |
| `/files/presign` | POST | N/A | Presigned URL | NOT IMPLEMENTED |
| `/files/:fileId` | GET | N/A | Get file metadata | NOT IMPLEMENTED |
| `/files/:fileId` | DELETE | N/A | Delete file | NOT IMPLEMENTED |

**Required for Production:**
- Dedicated file-service with presigned URL support
- S3 direct upload pattern
- File type validation
- Size limits
- Virus scanning integration

---

### 10. NOTIFICATIONS ENDPOINTS

**Service:** notification-service

| Endpoint | Method | Description | Auth |
|----------|--------|-------------|------|
| `/notifications` | GET | Get user notifications | Bearer |
| `/notifications/:id` | GET | Get notification | Bearer |
| `/notifications/:id/read` | POST | Mark as read | Bearer |
| `/notifications/read-all` | POST | Mark all as read | Bearer |
| `/notifications/settings` | GET/PUT | Notification preferences | Bearer |

**Channels:** Push (FCM), Email (Nodemailer), SMS (Twilio)

---

### 11. ANALYTICS ENDPOINTS

**Service:** analytics-service

| Endpoint | Method | Description | Auth |
|----------|--------|-------------|------|
| `/analytics/dashboard` | GET | Dashboard metrics | Bearer (Admin) |
| `/analytics/rides` | GET | Ride analytics | Bearer (Admin) |
| `/analytics/drivers` | GET | Driver analytics | Bearer (Admin) |
| `/analytics/revenue` | GET | Revenue analytics | Bearer (Admin) |
| `/analytics/export` | POST | Export report | Bearer (Admin) |

---

### 12. ADMIN ENDPOINTS

**Service:** admin-service

| Endpoint | Method | Description | Auth |
|----------|--------|-------------|------|
| `/admin/users` | GET | List all users | Bearer (Admin) |
| `/admin/users/:id/suspend` | POST | Suspend user | Bearer (Admin) |
| `/admin/users/:id/activate` | POST | Activate user | Bearer (Admin) |
| `/admin/drivers/pending` | GET | Pending verifications | Bearer (Admin) |
| `/admin/drivers/:id/verify` | POST | Verify driver | Bearer (Admin) |
| `/admin/drivers/:id/reject` | POST | Reject driver | Bearer (Admin) |
| `/admin/config` | GET/PUT | Platform configuration | Bearer (Admin) |
| `/admin/reports` | GET | System reports | Bearer (Admin) |

---

### 13. AUDIT ENDPOINTS

**Status:** NOT IMPLEMENTED

| Endpoint | Method | Description | Priority |
|----------|--------|-------------|----------|
| `/audit/logs` | GET | Query audit logs | P0 |
| `/audit/logs/:id` | GET | Get log entry | P1 |
| `/audit/export` | POST | Export audit logs | P1 |
| `/audit/retention` | GET/PUT | Retention policy | P2 |

---

## Missing Required Endpoints (SaaS Baseline)

### Critical (P0) - Block Production

| Category | Endpoint | Status |
|----------|----------|--------|
| System | `/version` | Missing |
| System | `/config/public` | Missing |
| Tenant | All `/tenants/*` endpoints | Missing |
| Files | `/files/presign` | Missing |
| Audit | `/audit/logs` | Missing |

### High Priority (P1)

| Category | Endpoint | Status |
|----------|----------|--------|
| Auth | `/auth/mfa/enable` | Missing |
| Auth | `/auth/mfa/verify` | Missing |
| Billing | Idempotency keys | Needs verification |
| Webhooks | Replay protection | Needs verification |

### Medium Priority (P2)

| Category | Endpoint | Status |
|----------|----------|--------|
| Users | `/users/export` | Missing |
| Analytics | Real-time dashboard | Partial |
| Notifications | Template management | Missing |

---

## Service Dependencies Matrix

| Service | PostgreSQL | MongoDB | Redis | Kafka | S3 | External APIs |
|---------|------------|---------|-------|-------|-----|---------------|
| api-gateway | - | - | Yes | - | - | - |
| auth-service | Yes | - | Yes | - | - | Twilio, OAuth |
| user-service | Yes | - | Yes | - | Yes | - |
| driver-service | Yes | - | Yes | Yes | - | - |
| ride-service | Yes | Yes | Yes | Yes | - | - |
| payment-service | Yes | - | Yes | Yes | - | Stripe, PayPal, Flutterwave, Paystack |
| notification-service | - | - | Yes | Yes | - | Firebase, Twilio, SendGrid |
| matching-service | - | - | Yes | Yes | - | - |
| pricing-service | - | - | Yes | Yes | - | - |
| maps-service | - | - | Yes | - | - | Google Maps, Mapbox |
| safety-service | Yes | - | Yes | Yes | - | Twilio |
| loyalty-service | - | - | Yes | Yes | - | - |
| subscription-service | - | - | Yes | Yes | - | Stripe |
| analytics-service | Yes | - | Yes | Yes | - | - |
| admin-service | - | - | Yes | - | - | - |

---

## Non-Functional Requirements Checklist

### Multi-Tenant Isolation
- [ ] TenantId scoping on all data queries
- [ ] Cross-tenant read prevention
- [ ] Tenant-specific rate limiting
- [ ] Tenant data export capability

### Idempotency
- [ ] Payment mutations: Idempotency-Key header
- [ ] Subscription changes: Idempotency-Key header
- [ ] Webhook handlers: Deduplication by event ID

### Correlation & Audit
- [ ] X-Request-Id on all requests
- [ ] Audit logs for sensitive actions
- [ ] Structured logging with correlation

### Security
- [ ] JWT validation on all protected endpoints
- [ ] RBAC enforcement
- [ ] Rate limiting
- [ ] Input validation (Zod/Joi)

---

## Next Steps

1. **Phase 1:** Create OpenAPI 3.1 specification
2. **Phase 1:** Generate delta report for missing endpoints
3. **Phase 2:** Implement missing P0 endpoints
4. **Phase 2:** Add idempotency and audit logging
5. **Phase 3:** Generate automated tests

---

*Document generated as part of RideFlow SaaS Audit - Phase 0*
