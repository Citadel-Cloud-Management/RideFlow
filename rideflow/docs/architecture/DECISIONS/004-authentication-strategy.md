# ADR 004: Authentication Strategy

## Status

Accepted

## Date

2024-01-15

## Context

RideFlow needs a robust authentication system that:
- Supports mobile and web applications
- Handles millions of users securely
- Provides fast token validation
- Supports multiple authentication methods
- Enables seamless user experience
- Complies with security best practices

Authentication options considered:
1. **Session-based**: Server-side sessions with cookies
2. **JWT Tokens**: Stateless JSON Web Tokens
3. **OAuth 2.0 / OIDC**: Delegated authorization with identity
4. **Hybrid**: Combination of above

## Decision

We chose a **Hybrid JWT + OAuth 2.0** strategy with **OTP-based phone authentication** as the primary method.

### Authentication Methods

| Method | Primary Use | Users |
|--------|-------------|-------|
| Phone + OTP | Mobile apps | Riders, Drivers |
| Email + Password | Web apps | Admin users |
| Google OAuth | Social login | All users |
| Apple Sign In | iOS users | Riders |
| Facebook OAuth | Social login | Riders |

### Token Strategy

```mermaid
sequenceDiagram
    participant C as Client
    participant AG as API Gateway
    participant AS as Auth Service
    participant RD as Redis

    C->>AS: Login (phone + OTP)
    AS->>AS: Validate credentials
    AS->>AS: Generate tokens
    AS->>RD: Store refresh token
    AS-->>C: {accessToken, refreshToken}

    C->>AG: API Request + accessToken
    AG->>AG: Validate JWT locally
    AG->>Service: Forward request

    Note over C,AG: Access token expires (15 min)

    C->>AS: Refresh token request
    AS->>RD: Validate refresh token
    AS->>AS: Generate new access token
    AS-->>C: {accessToken}
```

### Token Configuration

| Token Type | Lifetime | Storage | Use |
|------------|----------|---------|-----|
| Access Token | 15 minutes | Memory | API requests |
| Refresh Token | 7 days | Redis/Secure storage | Token renewal |
| OTP Code | 5 minutes | Redis | Phone verification |

## Rationale

### Why JWT for Access Tokens?

1. **Stateless Validation**
   - API Gateway validates without database lookup
   - Reduced latency on every request
   - Horizontally scalable

2. **Self-Contained**
   - Contains user ID, roles, permissions
   - No session store required
   - Works across services

3. **Cross-Platform**
   - Works with mobile and web
   - Standard format, wide library support
   - Platform agnostic

### Why Phone + OTP as Primary?

1. **User Convenience**
   - No password to remember
   - Familiar to ride-hailing users
   - Higher conversion rates

2. **Security**
   - Two-factor by design
   - Time-limited codes
   - Device possession required

3. **Regional Fit**
   - Common in emerging markets
   - Works with feature phones
   - SMS widely accessible

### Why Short-Lived Access Tokens?

| Benefit | Description |
|---------|-------------|
| Security | Compromised tokens expire quickly |
| Fresh Claims | Roles/permissions updated on refresh |
| Revocation | Near real-time via refresh denial |

## Consequences

### Positive

- **Performance**: Fast token validation at gateway
- **Scalability**: No shared session state
- **Security**: Short-lived tokens, secure refresh flow
- **Flexibility**: Multiple auth methods supported
- **UX**: Seamless mobile experience

### Negative

- **Token Size**: JWTs larger than session IDs
- **Revocation Delay**: Up to 15 min for access token revocation
- **Complexity**: Multiple flows to maintain
- **SMS Costs**: OTP delivery costs

### Mitigations

| Issue | Mitigation |
|-------|------------|
| Revocation delay | Critical actions check refresh token validity |
| Token size | Minimal claims, compression |
| SMS costs | Rate limiting, fraud detection |
| Complexity | Auth service abstracts complexity |

## Implementation Details

### JWT Structure

**Access Token Claims**
```json
{
  "sub": "user_123",
  "type": "access",
  "role": "rider",
  "iat": 1705312800,
  "exp": 1705313700,
  "jti": "token_abc123"
}
```

**Token Signing**
- Algorithm: RS256 (RSA + SHA-256)
- Key rotation: Every 90 days
- Keys stored in Azure Key Vault

### OTP Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant AS as Auth Service
    participant RD as Redis
    participant TW as Twilio

    C->>AS: POST /auth/otp/request {phone}
    AS->>AS: Rate limit check
    AS->>AS: Generate 6-digit OTP
    AS->>RD: Store OTP (TTL: 5min)
    AS->>TW: Send SMS
    AS-->>C: {message: "OTP sent"}

    C->>AS: POST /auth/otp/verify {phone, otp}
    AS->>RD: Get stored OTP
    AS->>AS: Compare OTP
    AS->>RD: Delete OTP
    AS->>AS: Generate tokens
    AS-->>C: {accessToken, refreshToken}
```

### OAuth 2.0 Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant AS as Auth Service
    participant G as Google/Apple

    C->>G: Redirect to provider
    G->>G: User authenticates
    G-->>C: Authorization code

    C->>AS: POST /auth/oauth {provider, code}
    AS->>G: Exchange code for tokens
    G-->>AS: {id_token, access_token}
    AS->>AS: Validate id_token
    AS->>AS: Create/update user
    AS->>AS: Generate app tokens
    AS-->>C: {accessToken, refreshToken}
```

### Role-Based Access Control

```mermaid
graph TB
    subgraph "Roles"
        R[Rider]
        D[Driver]
        A[Admin]
        SA[Super Admin]
    end

    subgraph "Permissions"
        P1[book:ride]
        P2[view:own_rides]
        P3[accept:ride]
        P4[manage:drivers]
        P5[view:analytics]
        P6[manage:system]
    end

    R --> P1 & P2
    D --> P2 & P3
    A --> P4 & P5
    SA --> P4 & P5 & P6
```

### Security Headers

All authenticated responses include:
```
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
X-XSS-Protection: 1; mode=block
Strict-Transport-Security: max-age=31536000
```

## Rate Limiting

| Endpoint | Limit | Window |
|----------|-------|--------|
| `/auth/otp/request` | 3 | 15 min |
| `/auth/login` | 5 | 15 min |
| `/auth/refresh` | 20 | 1 hour |
| API (authenticated) | 100 | 1 min |

## Monitoring & Alerting

| Metric | Alert Condition |
|--------|-----------------|
| Failed logins | > 100/min |
| OTP requests | > 500/min |
| Token validation errors | > 1% |
| OAuth failures | > 10% |

## Security Measures

1. **Token Storage**
   - Mobile: Secure Keychain (iOS) / Keystore (Android)
   - Web: httpOnly cookies for refresh, memory for access

2. **Transport Security**
   - TLS 1.3 required
   - Certificate pinning (mobile)

3. **Fraud Prevention**
   - Device fingerprinting
   - Anomaly detection
   - Geographic consistency checks

## References

- [OAuth 2.0 RFC 6749](https://datatracker.ietf.org/doc/html/rfc6749)
- [JWT RFC 7519](https://datatracker.ietf.org/doc/html/rfc7519)
- [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)

## Related ADRs

- [ADR 001: Microservices Architecture](./001-microservices-architecture.md)
