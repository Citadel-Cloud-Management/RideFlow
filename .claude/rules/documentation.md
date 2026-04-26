# Documentation Rules

## OpenAPI / Swagger for APIs

- Every backend service maintains an `openapi.yaml` in its `docs/` directory
- OpenAPI 3.1 specification — keep in sync with actual endpoints
- Document all request/response schemas, status codes, and auth requirements
- Include realistic example values for every field
- Serve Swagger UI at `/api/v1/docs` in development and staging (disabled in production)
- Generate TypeScript types from OpenAPI spec — never hand-duplicate API types

## JSDoc for Public Functions

Document exported functions, classes, and interfaces:

```typescript
/**
 * Calculates the fare for a ride based on distance, ride type, and surge pricing.
 *
 * @param distanceKm - Distance in kilometers between pickup and dropoff
 * @param rideType - Type of ride (standard, premium, xl)
 * @param surgeMultiplier - Current surge pricing multiplier (default: 1.0)
 * @returns Calculated fare amount in USD
 * @throws {ValidationError} If distanceKm is negative or rideType is invalid
 */
export function calculateFare(
  distanceKm: number,
  rideType: RideType,
  surgeMultiplier: number = 1.0
): number { ... }
```

- Document parameters, return values, and thrown errors
- Skip JSDoc for private/internal functions unless logic is non-obvious
- Skip JSDoc for simple getters, setters, and trivial functions
- Types serve as documentation — JSDoc supplements, not duplicates them

## README Per Service

Every service and shared package has a README with:

1. **Purpose** — one-sentence description of what the service does
2. **Setup** — how to run locally (env vars, dependencies, database)
3. **API** — link to OpenAPI spec or brief endpoint listing
4. **Architecture** — key design decisions, data flow
5. **Testing** — how to run tests
6. **Deployment** — relevant Helm chart and environment config

Keep READMEs concise — link to detailed docs rather than duplicating.

## Architecture Decision Records (ADRs)

Store in `docs/adr/` at the monorepo root:

```
docs/adr/
├── 0001-use-kafka-for-async-events.md
├── 0002-prisma-over-typeorm.md
├── 0003-zustand-for-frontend-state.md
└── template.md
```

ADR format:
- **Title**: Short descriptive name
- **Status**: Proposed / Accepted / Deprecated / Superseded
- **Context**: What problem prompted this decision
- **Decision**: What was decided and why
- **Consequences**: Trade-offs, what changes as a result

Write an ADR for:
- Technology choices (framework, database, queue, state management)
- Architectural patterns (microservice boundaries, event schemas)
- Breaking changes to shared interfaces
- Security-impacting decisions

## Runbook for Operations

Maintain `docs/runbook/` with operational procedures:

- Service restart procedures
- Database migration rollback steps
- Incident response checklist
- Secret rotation steps
- Scaling procedures (manual and auto)
- Disaster recovery steps

Format: numbered steps, copy-pasteable commands, expected outputs.

## Changelog

- Maintain `CHANGELOG.md` at the monorepo root
- Follow Keep a Changelog format (Added, Changed, Deprecated, Removed, Fixed, Security)
- Update changelog in the same PR as the code change
- Link to PR/issue numbers for traceability

## Inline Comments

- Write comments for **why**, not **what** — the code shows what, comments explain why
- Comment non-obvious business rules, workarounds, and edge cases
- Use `// TODO:` with ticket number for planned work: `// TODO(RF-200): Add retry logic`
- Use `// HACK:` for temporary workarounds with explanation
- Delete commented-out code — git history preserves it
- No comment blocks restating what the code does line by line
