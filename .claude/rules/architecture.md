# Clean Architecture for Express Microservices

## Layer Structure

Every service follows this strict layer order — dependencies flow inward only:

```
Routes → Controllers → Services → Repositories → Prisma Client
```

- **Routes**: Define Express routes, apply middleware (auth, validation, rate limiting)
- **Controllers**: Parse request, call service, format response envelope
- **Services**: Business logic, orchestration, domain rules — no HTTP concepts
- **Repositories**: Data access via Prisma, query building, caching layer
- **Prisma Client**: Generated ORM — never imported outside repositories

## File Organization Per Service

```
backend/services/<service-name>/
├── src/
│   ├── routes/           # Express router definitions
│   ├── controllers/      # Request handling, response formatting
│   ├── services/         # Business logic
│   ├── repositories/     # Data access (Prisma)
│   ├── middleware/        # Auth, validation, error handling
│   ├── events/           # Kafka producers and consumers
│   │   ├── producers/
│   │   └── consumers/
│   ├── types/            # TypeScript interfaces and types
│   ├── utils/            # Pure utility functions
│   ├── config/           # Environment config, constants
│   └── index.ts          # App entry point
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── tests/
│   ├── unit/
│   ├── integration/
│   └── fixtures/
└── package.json
```

## Dependency Injection

Use constructor injection — no service locators or global singletons:

```typescript
// Service depends on repository interface, not concrete implementation
class RideService {
  constructor(
    private readonly rideRepo: RideRepository,
    private readonly eventProducer: EventProducer,
    private readonly cacheService: CacheService
  ) {}
}

// Wire up in composition root (src/container.ts)
const rideRepo = new PrismaRideRepository(prisma);
const eventProducer = new KafkaEventProducer(kafka);
const cacheService = new RedisCacheService(redis);
const rideService = new RideService(rideRepo, eventProducer, cacheService);
```

## Cross-Service Communication

### Kafka Events (async, preferred)

- Use for state changes that other services react to
- Topic naming: `<domain>.<entity>.<event>` (e.g., `ride.trip.completed`)
- Events are immutable facts — include full entity state, not diffs
- Every event has: `eventId`, `type`, `timestamp`, `version`, `payload`
- Consumer groups named: `<consuming-service>.<topic>`

### HTTP (sync, when necessary)

- Use only when the caller needs an immediate response
- Call via shared HTTP client with circuit breaker and timeout
- Internal service URLs from environment config, never hardcoded
- Set timeout to 5s for internal calls, 30s for external

## Shared Packages (Turbo)

Shared code lives in `packages/` at the monorepo root:

```
packages/
├── shared-types/       # TypeScript interfaces shared across services
├── shared-utils/       # Pure utility functions
├── shared-middleware/  # Express middleware (auth, logging, errors)
├── shared-events/      # Kafka event schemas and helpers
└── shared-config/      # Common configuration patterns
```

- Never put business logic in shared packages
- Shared packages must be stateless and side-effect-free
- Version shared packages via Turbo workspace protocol

## Separation of Concerns

- Controllers never call Prisma directly
- Services never access `req` or `res` objects
- Repositories never throw HTTP errors — throw domain errors
- Event consumers call services, not repositories directly
- Middleware handles cross-cutting concerns (auth, logging, validation)
- Config is loaded once at startup, injected where needed
