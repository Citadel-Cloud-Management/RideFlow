# RideFlow Platform API Documentation

This directory contains comprehensive OpenAPI 3.0 specifications for all RideFlow platform services.

## Overview

RideFlow is a microservices-based ride-hailing platform with 19 specialized backend services. Each service has its own OpenAPI specification file documenting all endpoints, request/response schemas, and authentication requirements.

## API Specifications

| Service | File | Port | Description |
|---------|------|------|-------------|
| **API Gateway** | - | 3000 | Single entry point for all API requests |
| Auth Service | `auth-service.yaml` | 3001 | Authentication, registration, sessions |
| User Service | `user-service.yaml` | 3002 | User profiles, favorites, addresses |
| Driver Service | `driver-service.yaml` | 3003 | Driver management, vehicles, locations |
| Ride Service | `ride-service.yaml` | 3004 | Ride requests, tracking, lifecycle |
| Payment Service | `payment-service.yaml` | 3005 | Payment processing, wallets, refunds |
| Pricing Service | `pricing-service.yaml` | 3006 | Fare estimation, surge pricing |
| Matching Service | `matching-service.yaml` | 3007 | Driver-rider matching algorithms |
| Notification Service | `notification-service.yaml` | 3008 | Push, SMS, email notifications |
| Maps Service | `maps-service.yaml` | 3009 | Geocoding, routing, ETA |
| Safety Service | `safety-service.yaml` | 3010 | SOS, trip sharing, safety features |
| Analytics Service | `analytics-service.yaml` | 3011 | Business intelligence, reporting |
| Sustainability Service | `sustainability-service.yaml` | 3012 | Carbon footprint, green credits |
| Pooling Service | `pooling-service.yaml` | 3013 | Ride pooling/sharing |
| Driver Finance Service | `driver-finance-service.yaml` | 3014 | Driver wallets, payouts, loans |
| Subscription Service | `subscription-service.yaml` | 3015 | Subscription plans, billing |
| Loyalty Service | `loyalty-service.yaml` | 3016 | Points, rewards, challenges |
| Negotiation Service | `negotiation-service.yaml` | 3017 | Fare negotiations |
| Admin Service | `admin-service.yaml` | 3018 | Admin dashboard, management |
| AI Service | `ai-service.yaml` | 3019 | ML predictions, recommendations |

## Combined Specification

The `openapi-combined.yaml` file provides a unified view of the entire API, referencing all individual service specifications. This is useful for:

- Generating a complete API documentation website
- Creating a unified Postman collection
- SDK generation for all services

## Base URLs

| Environment | Base URL |
|-------------|----------|
| Production | `https://api.rideflow.com` |
| Staging | `https://staging-api.rideflow.com` |
| Local Development | `http://localhost:3000` |

## Authentication

### JWT Bearer Token

Most endpoints require JWT authentication. Obtain tokens from the Auth Service:

```bash
# Login to get tokens
curl -X POST https://api.rideflow.com/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "user@example.com", "password": "yourpassword"}'

# Response includes accessToken and refreshToken
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIs...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIs...",
    "expiresIn": 3600
  }
}
```

Include the token in subsequent requests:

```bash
curl -X GET https://api.rideflow.com/api/v1/users/me \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIs..."
```

### Token Refresh

Access tokens expire after 1 hour. Use the refresh token to obtain new tokens:

```bash
curl -X POST https://api.rideflow.com/api/v1/auth/refresh \
  -H "Content-Type: application/json" \
  -d '{"refreshToken": "eyJhbGciOiJIUzI1NiIs..."}'
```

## Response Format

All API responses follow a consistent format:

### Success Response

```json
{
  "success": true,
  "data": {
    // Response data varies by endpoint
  },
  "meta": {
    "timestamp": "2024-01-15T10:30:00Z",
    "requestId": "req_abc123"
  }
}
```

### Paginated Response

```json
{
  "success": true,
  "data": {
    "items": [...],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 150,
      "totalPages": 8
    }
  }
}
```

### Error Response

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request parameters",
    "details": {
      "field": "email",
      "issue": "Invalid email format"
    }
  }
}
```

## Common Error Codes

| HTTP Status | Error Code | Description |
|-------------|------------|-------------|
| 400 | `VALIDATION_ERROR` | Invalid request parameters |
| 400 | `INVALID_INPUT` | Malformed request body |
| 401 | `UNAUTHORIZED` | Missing or invalid authentication |
| 401 | `TOKEN_EXPIRED` | JWT token has expired |
| 403 | `FORBIDDEN` | Insufficient permissions |
| 404 | `NOT_FOUND` | Resource not found |
| 409 | `CONFLICT` | Resource already exists |
| 422 | `UNPROCESSABLE_ENTITY` | Business logic validation failed |
| 429 | `RATE_LIMIT_EXCEEDED` | Too many requests |
| 500 | `INTERNAL_ERROR` | Server error |
| 503 | `SERVICE_UNAVAILABLE` | Service temporarily unavailable |

## Rate Limiting

API requests are rate-limited to ensure fair usage:

| Endpoint Type | Limit |
|--------------|-------|
| Standard endpoints | 100 requests/minute |
| Authentication endpoints | 10 requests/minute |
| Public endpoints | 50 requests/minute |
| Webhook endpoints | 1000 requests/minute |

Rate limit information is included in response headers:

```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 1705312800
```

## Webhooks

RideFlow supports webhooks for real-time event notifications. Configure webhooks via the Admin dashboard or API.

### Available Events

| Event | Description |
|-------|-------------|
| `ride.requested` | New ride requested |
| `ride.accepted` | Driver accepted ride |
| `ride.started` | Ride started |
| `ride.completed` | Ride completed |
| `ride.cancelled` | Ride cancelled |
| `payment.completed` | Payment processed |
| `payment.failed` | Payment failed |
| `driver.online` | Driver came online |
| `driver.offline` | Driver went offline |
| `sos.triggered` | SOS alert triggered |

### Webhook Payload

```json
{
  "id": "evt_abc123",
  "type": "ride.completed",
  "created": "2024-01-15T10:30:00Z",
  "data": {
    "rideId": "ride_xyz789",
    "riderId": "user_abc",
    "driverId": "driver_def",
    "fare": 2500,
    "currency": "NGN"
  }
}
```

### Webhook Signature

Verify webhook authenticity using the `X-RideFlow-Signature` header:

```javascript
const crypto = require('crypto');

function verifyWebhookSignature(payload, signature, secret) {
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expectedSignature)
  );
}
```

## Using the OpenAPI Specs

### Swagger UI

View interactive documentation using Swagger UI:

```bash
# Using Docker
docker run -p 8080:8080 \
  -e SWAGGER_JSON=/api/openapi-combined.yaml \
  -v $(pwd):/api \
  swaggerapi/swagger-ui

# Open http://localhost:8080
```

### Redoc

Generate beautiful documentation with Redoc:

```bash
# Using npx
npx @redocly/cli preview-docs openapi-combined.yaml

# Using Docker
docker run -p 8080:80 \
  -v $(pwd)/openapi-combined.yaml:/usr/share/nginx/html/openapi.yaml \
  -e SPEC_URL=openapi.yaml \
  redocly/redoc
```

### Postman Import

Import specifications into Postman:

1. Open Postman
2. Click "Import" button
3. Select "OpenAPI" tab
4. Upload `openapi-combined.yaml` or individual service files
5. Postman will create a collection with all endpoints

### SDK Generation

Generate client SDKs using OpenAPI Generator:

```bash
# TypeScript/JavaScript
openapi-generator-cli generate \
  -i openapi-combined.yaml \
  -g typescript-axios \
  -o ./sdk/typescript

# Python
openapi-generator-cli generate \
  -i openapi-combined.yaml \
  -g python \
  -o ./sdk/python

# Swift (iOS)
openapi-generator-cli generate \
  -i openapi-combined.yaml \
  -g swift5 \
  -o ./sdk/swift

# Kotlin (Android)
openapi-generator-cli generate \
  -i openapi-combined.yaml \
  -g kotlin \
  -o ./sdk/kotlin
```

## API Versioning

The API uses URL path versioning:

```
https://api.rideflow.com/api/v1/...
```

When new versions are released:
- v1 endpoints continue to work
- v2 endpoints are introduced at `/api/v2/...`
- Deprecation notices are sent 6 months before version sunset

## Testing

### Sandbox Environment

Use the staging environment for testing:

```
https://staging-api.rideflow.com
```

Staging environment features:
- Test payment methods that always succeed/fail
- Simulated driver locations
- No real SMS/email notifications
- Test user accounts available

### Test Credentials

| User Type | Email | Password |
|-----------|-------|----------|
| Rider | `test-rider@rideflow.com` | `TestRider123!` |
| Driver | `test-driver@rideflow.com` | `TestDriver123!` |
| Admin | `test-admin@rideflow.com` | `TestAdmin123!` |

### Test Payment Methods

| Card Number | Result |
|-------------|--------|
| `4242424242424242` | Success |
| `4000000000000002` | Declined |
| `4000000000009995` | Insufficient funds |

## Support

- **Developer Portal**: https://developers.rideflow.com
- **API Status**: https://status.rideflow.com
- **Support Email**: api-support@rideflow.com
- **Discord**: https://discord.gg/rideflow-dev

## Changelog

### v1.0.0 (2024-01-15)
- Initial release of all 19 service APIs
- Complete OpenAPI 3.0 documentation
- JWT authentication
- Rate limiting
- Webhook support
