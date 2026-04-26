# Naming Conventions

## Case Rules

| Context | Convention | Examples |
|---------|-----------|----------|
| Variables, functions | camelCase | `rideStatus`, `calculateFare`, `getUserById` |
| Classes, types, interfaces | PascalCase | `RideService`, `PaymentStatus`, `UserRepository` |
| React components | PascalCase | `RideCard`, `DriverDashboard`, `MapView` |
| Constants | UPPER_SNAKE_CASE | `MAX_RETRY_COUNT`, `DEFAULT_PAGE_SIZE` |
| Environment variables | UPPER_SNAKE_CASE | `DATABASE_URL`, `JWT_SECRET`, `KAFKA_BROKERS` |
| Enum members | UPPER_SNAKE_CASE | `RideStatus.IN_PROGRESS`, `PaymentType.CREDIT_CARD` |
| Files (TypeScript) | kebab-case | `ride-service.ts`, `auth-middleware.ts` |
| Files (React components) | PascalCase | `RideCard.tsx`, `DriverDashboard.tsx` |
| URLs, routes | kebab-case | `/api/v1/ride-requests`, `/api/v1/driver-locations` |
| CSS classes (Tailwind) | kebab-case | `ride-card`, `driver-status-badge` |
| Database tables | snake_case, plural | `rides`, `driver_locations`, `payment_transactions` |
| Database columns | snake_case | `rider_id`, `pickup_lat`, `created_at` |
| Prisma models | PascalCase, singular | `Ride`, `User`, `Payment` |
| Prisma fields | camelCase | `riderId`, `pickupLat`, `createdAt` |
| Kafka topics | dot-separated | `ride.trip.completed`, `payment.charge.succeeded` |
| Kafka consumer groups | dot-separated | `ride-service.payment.charge.succeeded` |

## Singular vs Plural

- **Singular**: Models, types, interfaces, classes (`Ride`, `User`, `Payment`)
- **Plural**: Database tables, REST routes, collections (`rides`, `/api/v1/users`, `activeRides[]`)

## Naming Patterns

### Functions

- Use verbs: `createRide`, `findDriverById`, `calculateSurgePricing`
- Boolean returns: prefix with `is`, `has`, `can`, `should` (`isActive`, `hasPaymentMethod`)
- Event handlers: prefix with `handle` (`handleRideAccepted`, `handlePaymentFailed`)
- Async fetchers: prefix with `fetch` or `load` (`fetchRideHistory`, `loadDriverProfile`)

### Variables

- Booleans: prefix with `is`, `has`, `can`, `should` (`isLoading`, `hasError`, `canCancel`)
- Collections: plural noun (`rides`, `activeDrivers`, `pendingPayments`)
- Counts: suffix with `Count` (`rideCount`, `retryCount`)
- Timestamps: suffix with `At` (`createdAt`, `completedAt`, `expiresAt`)
- Durations: suffix with `Ms` or `Seconds` (`timeoutMs`, `retryDelaySeconds`)

### Types and Interfaces

- Interfaces: no `I` prefix — just `UserRepository`, not `IUserRepository`
- Props: suffix with `Props` (`RideCardProps`, `DriverMapProps`)
- DTOs: suffix with `Dto` (`CreateRideDto`, `UpdateDriverDto`)
- Request/Response: suffix with `Request`/`Response` (`CreateRideRequest`, `RideResponse`)
- Enums: singular PascalCase (`RideStatus`, `PaymentMethod`, `UserRole`)

### Files and Directories

```
ride-service.ts          # Service class
ride-repository.ts       # Repository
ride-controller.ts       # Controller
ride-routes.ts           # Route definitions
ride.types.ts            # Types for ride domain
ride.test.ts             # Unit tests
ride.spec.ts             # Integration tests
create-ride.dto.ts       # DTO schema
```

## Abbreviations

- Avoid abbreviations except universally known ones: `id`, `url`, `api`, `http`, `db`
- Spell out domain terms: `ride` not `rd`, `driver` not `drv`, `payment` not `pmt`
- Acronyms in camelCase: `apiKey`, `httpClient`, `userId`
- Acronyms in PascalCase: `ApiResponse`, `HttpClient`, `UserId`
