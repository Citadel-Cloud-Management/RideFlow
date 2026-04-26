# RideFlow Token Claim Inventory

**Report Date:** 2026-01-05
**Auditor:** AGENT 02 - Identity & Access Architect
**Version:** 1.0

---

## 1. Access Token Claims

### 1.1 Standard JWT Claims

| Claim | Type | Required | Description | Source |
|-------|------|----------|-------------|--------|
| `iat` | number | YES | Issued at timestamp (Unix epoch) | jsonwebtoken library |
| `exp` | number | YES | Expiration timestamp (Unix epoch) | jsonwebtoken library |
| `iss` | string | YES | Issuer identifier | Hardcoded: "rideflow" |
| `aud` | string | YES | Audience identifier | Hardcoded: "rideflow-api" |

### 1.2 Custom RideFlow Claims

| Claim | Type | Required | Description | Source |
|-------|------|----------|-------------|--------|
| `userId` | string (UUID) | YES | Unique user identifier | Database: users.id |
| `sessionId` | string (UUID) | YES | Session identifier for revocation | Generated: uuidv4() |
| `role` | string enum | YES | User role for authorization | Database: users.role |
| `deviceId` | string | NO | Device identifier for tracking | Client: X-Device-Id header |

### 1.3 Access Token Example

```json
{
  "userId": "550e8400-e29b-41d4-a716-446655440000",
  "sessionId": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  "role": "rider",
  "deviceId": "device_1704067200_abc123xyz",
  "iat": 1704067200,
  "exp": 1704068100,
  "iss": "rideflow",
  "aud": "rideflow-api"
}
```

### 1.4 Access Token Lifetime

| Environment | Expiration | Configuration |
|-------------|------------|---------------|
| Production | 15 minutes | JWT_EXPIRES_IN env var |
| Development | 15 minutes | Default value |

---

## 2. Refresh Token Claims

### 2.1 Standard JWT Claims

| Claim | Type | Required | Description | Source |
|-------|------|----------|-------------|--------|
| `iat` | number | YES | Issued at timestamp (Unix epoch) | jsonwebtoken library |
| `exp` | number | YES | Expiration timestamp (Unix epoch) | jsonwebtoken library |
| `iss` | string | YES | Issuer identifier | Hardcoded: "rideflow" |
| `aud` | string | YES | Audience identifier | Hardcoded: "rideflow-api" |

### 2.2 Custom RideFlow Claims

| Claim | Type | Required | Description | Source |
|-------|------|----------|-------------|--------|
| `userId` | string (UUID) | YES | Unique user identifier | Database: users.id |
| `sessionId` | string (UUID) | YES | Session identifier | Copied from access token |
| `role` | string enum | YES | User role | Database: users.role |
| `deviceId` | string | NO | Device identifier | Client: X-Device-Id header |
| `type` | string | YES | Token type discriminator | Hardcoded: "refresh" |

### 2.3 Refresh Token Example

```json
{
  "userId": "550e8400-e29b-41d4-a716-446655440000",
  "sessionId": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  "role": "rider",
  "deviceId": "device_1704067200_abc123xyz",
  "type": "refresh",
  "iat": 1704067200,
  "exp": 1704672000,
  "iss": "rideflow",
  "aud": "rideflow-api"
}
```

### 2.4 Refresh Token Lifetime

| Environment | Expiration | Configuration |
|-------------|------------|---------------|
| Production | 7 days | JWT_REFRESH_EXPIRES_IN env var |
| Development | 7 days | Default value |

---

## 3. Role Claim Values

### 3.1 Supported Roles

| Role Value | Description | Permissions Level |
|------------|-------------|-------------------|
| `rider` | Passenger user | Standard user access |
| `driver` | Driver user | Driver features + rider |
| `admin` | Administrator | Full system access |
| `support` | Support staff | Customer support access |

### 3.2 Role Hierarchy

```
admin > support > driver > rider
```

### 3.3 Role-Based Access Matrix

| Resource | rider | driver | admin |
|----------|-------|--------|-------|
| Create ride | YES | NO | YES |
| Accept ride | NO | YES | YES |
| View own profile | YES | YES | YES |
| View any profile | NO | NO | YES |
| Manage payments | OWN | OWN | ALL |
| Admin dashboard | NO | NO | YES |

---

## 4. Session Data (Redis)

### 4.1 Session Key Format
```
session:{userId}:{sessionId}
```

### 4.2 Session Payload

| Field | Type | Description |
|-------|------|-------------|
| `deviceId` | string | Device identifier |
| `createdAt` | number | Session creation timestamp |
| `loginMethod` | string | Authentication method used |

### 4.3 Login Method Values

| Value | Description |
|-------|-------------|
| `password` | Email/password authentication |
| `phone_otp` | Phone OTP authentication |
| `oauth_google` | Google OAuth |
| `oauth_apple` | Apple OAuth |
| `oauth_facebook` | Facebook OAuth |

### 4.4 Session TTL

| Configuration | Value |
|---------------|-------|
| Default | 7 days (604800 seconds) |
| Location | config.session.sessionTtlSeconds |

---

## 5. Refresh Token Storage (Redis)

### 5.1 Key Format
```
refresh_token:{userId}:{refreshToken}
```

### 5.2 Storage Payload

| Field | Type | Description |
|-------|------|-------------|
| `createdAt` | number | Token creation timestamp |

### 5.3 TTL
Matches refresh token expiration (7 days)

---

## 6. AWS Cognito Token Claims

### 6.1 ID Token Claims (Cognito)

| Claim | Type | Description |
|-------|------|-------------|
| `sub` | string | Cognito user sub (UUID) |
| `email` | string | User email address |
| `email_verified` | boolean | Email verification status |
| `phone_number` | string | User phone number |
| `phone_number_verified` | boolean | Phone verification status |
| `name` | string | User full name |
| `cognito:username` | string | Cognito username |
| `cognito:groups` | array | User group memberships |
| `custom:user_type` | string | Custom user type attribute |
| `custom:driver_id` | string | Custom driver ID attribute |

### 6.2 Access Token Claims (Cognito)

| Claim | Type | Description |
|-------|------|-------------|
| `sub` | string | Cognito user sub |
| `scope` | string | OAuth scopes granted |
| `client_id` | string | App client ID |
| `username` | string | Cognito username |
| `token_use` | string | "access" |

### 6.3 Cognito Token Lifetimes

| Token Type | Duration | Configuration |
|------------|----------|---------------|
| Access Token | 1 hour | Cognito app client |
| ID Token | 1 hour | Cognito app client |
| Refresh Token | 30 days | Cognito app client |

---

## 7. OAuth Provider Claims

### 7.1 Google OAuth Claims (from ID Token)

| Claim | Type | Description |
|-------|------|-------------|
| `sub` | string | Google user ID |
| `email` | string | User email |
| `email_verified` | boolean | Email verification status |
| `given_name` | string | First name |
| `family_name` | string | Last name |
| `picture` | string | Profile photo URL |

### 7.2 Apple OAuth Claims (from ID Token)

| Claim | Type | Description |
|-------|------|-------------|
| `sub` | string | Apple user ID |
| `email` | string | User email (may be relay) |
| `email_verified` | boolean/string | Email verification status |
| `is_private_email` | boolean/string | Private relay email flag |
| `real_user_status` | number | 0=unsupported, 1=unknown, 2=real |

### 7.3 Facebook OAuth Claims (from Graph API)

| Claim | Type | Description |
|-------|------|-------------|
| `id` | string | Facebook user ID |
| `email` | string | User email |
| `first_name` | string | First name |
| `last_name` | string | Last name |
| `picture.data.url` | string | Profile photo URL |

---

## 8. Token Validation Rules

### 8.1 Access Token Validation

1. Verify JWT signature using access secret
2. Check `iss` equals "rideflow"
3. Check `aud` equals "rideflow-api"
4. Verify token not expired (`exp` > current time)
5. Lookup session in Redis: `session:{userId}:{sessionId}`
6. Session must exist and not be expired

### 8.2 Refresh Token Validation

1. Verify JWT signature using refresh secret
2. Check `iss` equals "rideflow"
3. Check `aud` equals "rideflow-api"
4. Verify `type` equals "refresh"
5. Verify token not expired (`exp` > current time)
6. Lookup token in Redis: `refresh_token:{userId}:{token}`
7. Token must exist (not revoked or already used)

### 8.3 Token Rejection Scenarios

| Scenario | Error Message |
|----------|---------------|
| Invalid signature | "Invalid token" |
| Expired token | "Token expired" |
| Missing required claim | "Invalid token" |
| Revoked session | "Session expired or revoked" |
| Refresh token reuse | "Token has been revoked" |
| Wrong token type | "Invalid refresh token" |

---

## 9. Security Considerations

### 9.1 Claim Security

| Consideration | Status | Notes |
|---------------|--------|-------|
| No PII in tokens | COMPLIANT | Only IDs, no names/emails |
| Short-lived access | COMPLIANT | 15 minute expiration |
| Refresh rotation | COMPLIANT | Token rotated on each refresh |
| Session binding | COMPLIANT | sessionId enables revocation |

### 9.2 Claim Manipulation Risks

| Risk | Mitigation |
|------|------------|
| Role elevation | Signature verification prevents tampering |
| Session hijacking | Session validation in Redis required |
| Token theft | Short expiry + httpOnly cookies |
| Replay attack | Session ID + refresh rotation |

### 9.3 Recommendations

1. **Consider adding `jti` claim** - Unique token identifier for revocation tracking
2. **Consider token binding** - Bind tokens to client certificate or device key
3. **Add rate limiting claims** - Track request counts per token

---

## 10. Token Flow Diagrams

### 10.1 Login Flow

```
Client                    Auth Service               Redis
  |                            |                       |
  |-- POST /login ------------>|                       |
  |                            |-- Hash password       |
  |                            |-- Verify user         |
  |                            |-- Generate sessionId  |
  |                            |-- Generate tokens --->|-- Store session
  |                            |                       |-- Store refresh token
  |<-- Set httpOnly cookies ---|                       |
  |<-- Return user data -------|                       |
```

### 10.2 Token Refresh Flow

```
Client                    Auth Service               Redis
  |                            |                       |
  |-- POST /refresh ---------->|                       |
  |   (refresh token cookie)   |                       |
  |                            |-- Verify signature    |
  |                            |-- Check Redis ------->|-- Validate token exists
  |                            |-- Invalidate old ---->|-- Delete old token
  |                            |-- Generate new tokens |
  |                            |-- Store new --------->|-- Store new refresh token
  |<-- Set new cookies --------|                       |
```

### 10.3 Protected Request Flow

```
Client                    API Gateway              Auth Service           Redis
  |                            |                       |                     |
  |-- Request + cookie ------->|                       |                     |
  |                            |-- Extract token       |                     |
  |                            |-- Verify signature -->|                     |
  |                            |                       |-- Check session --->|
  |                            |<-- Valid -------------|<-- Session exists --|
  |                            |-- Forward request --->|                     |
```

---

## 11. Token Audit Log

### 11.1 Events Logged

| Event | Logged Data |
|-------|-------------|
| Token issued | userId, sessionId, loginMethod, deviceId |
| Token refreshed | userId, sessionId |
| Token validation failed | error type, path, IP |
| Session revoked | userId, sessionId, reason |
| Refresh token invalidated | userId, reason |

### 11.2 Log Sanitization

Tokens are NEVER logged in full. Logging patterns:
- Token: `${token.substring(0,10)}...`
- Session ID: Full (non-sensitive)
- User ID: Full (non-sensitive)

---

**End of Token Claim Inventory**

*Document Version: 1.0*
*Last Updated: 2026-01-05*
