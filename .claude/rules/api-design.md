# REST API Design Rules

## Route Naming

- All routes prefixed with `/api/v1/`
- Use plural nouns for resources: `/api/v1/rides`, `/api/v1/drivers`
- Nest sub-resources max one level: `/api/v1/rides/:rideId/payments`
- Use kebab-case for multi-word routes: `/api/v1/ride-requests`
- Actions as sub-resources with verbs only when CRUD doesn't fit: `POST /api/v1/rides/:id/cancel`

## Versioning

- Version in URL path: `/api/v1/`, `/api/v2/`
- Never break existing version contracts — deprecate and migrate
- Set `Sunset` header on deprecated endpoints with removal date

## Response Envelope

Every response MUST use this envelope:

```typescript
interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  error: { code: string; message: string; details?: unknown } | null;
  meta?: { total: number; page: number; limit: number; cursor?: string };
}
```

- `success: true` — `data` populated, `error` is null
- `success: false` — `error` populated, `data` is null
- Never return raw arrays or primitives as top-level response

## Pagination

Support both cursor-based and offset pagination:

```typescript
// Cursor-based (preferred for large/realtime datasets)
GET /api/v1/rides?cursor=abc123&limit=20

// Offset-based (for admin dashboards, reports)
GET /api/v1/rides?page=2&limit=20
```

- Default limit: 20, max limit: 100
- Always return `meta` with pagination info
- Cursor pagination for rides, events, notifications
- Offset pagination for admin listings, analytics

## HTTP Status Codes

| Code | Usage |
|------|-------|
| 200 | Success (GET, PUT, PATCH) |
| 201 | Created (POST) |
| 204 | No Content (DELETE) |
| 400 | Validation error, bad request |
| 401 | Missing or invalid authentication |
| 403 | Authenticated but not authorized |
| 404 | Resource not found |
| 409 | Conflict (duplicate, state conflict) |
| 422 | Unprocessable entity (business rule violation) |
| 429 | Rate limited |
| 500 | Internal server error |

## Error Codes

Use domain-prefixed error codes:

```typescript
// Examples
"RIDE_NOT_FOUND"
"PAYMENT_INSUFFICIENT_FUNDS"
"AUTH_TOKEN_EXPIRED"
"DRIVER_ALREADY_ASSIGNED"
"VALIDATION_FAILED"
```

## Rate Limiting

- Global: 100 requests/minute per authenticated user
- Auth endpoints: 10 requests/minute per IP
- Payment endpoints: 30 requests/minute per user
- Webhook endpoints: 500 requests/minute per service
- Return `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` headers

## OpenAPI Documentation

- Maintain OpenAPI 3.1 spec per service in `docs/openapi.yaml`
- Generate types from OpenAPI spec — never hand-write duplicate types
- Serve Swagger UI at `/api/v1/docs` in non-production environments
- Document all request/response schemas, error codes, and auth requirements
- Include example values for every field

## Request Validation

- Validate request body with Zod schemas at the controller layer
- Validate query params and path params separately
- Return 400 with field-level error details on validation failure
