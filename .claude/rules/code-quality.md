# TypeScript Code Quality

## Immutability

Always prefer immutable data structures:

```typescript
// Use readonly for object properties
interface Ride {
  readonly id: string;
  readonly status: RideStatus;
  readonly pickupLocation: Readonly<Location>;
}

// Use as const for literal objects
const RIDE_STATUSES = ['requested', 'accepted', 'in_progress', 'completed'] as const;
type RideStatus = typeof RIDE_STATUSES[number];

// Use Readonly<T> for function parameters
function calculateFare(ride: Readonly<Ride>): number { ... }

// Use ReadonlyArray<T> for arrays
function filterActiveRides(rides: ReadonlyArray<Ride>): ReadonlyArray<Ride> { ... }

// Return new objects — never mutate
function updateRideStatus(ride: Readonly<Ride>, status: RideStatus): Ride {
  return { ...ride, status };
}
```

## File Size Limits

- Target: 200-400 lines per file
- Hard max: 800 lines — split if exceeded
- Extract utility functions into separate modules
- One class/major export per file
- Group related small types in a single types file

## Pure Functions

- Prefer pure functions over methods with side effects
- Side effects (DB, network, logging) confined to service layer boundaries
- Utility functions must be pure — same input always produces same output
- Mark pure functions with clear naming (e.g., `calculateFare`, `formatAddress`)

## No `any` Type

- `any` is forbidden — use `unknown` for truly unknown types
- Enable `noImplicitAny` in tsconfig (already strict mode)
- Use type guards to narrow `unknown`:

```typescript
function isRideEvent(event: unknown): event is RideEvent {
  return (
    typeof event === 'object' &&
    event !== null &&
    'type' in event &&
    'rideId' in event
  );
}
```

## Strict Null Checks

- `strictNullChecks` enabled — handle null/undefined explicitly
- Use nullish coalescing (`??`) over logical OR (`||`) for defaults
- Use optional chaining (`?.`) — but check the result
- Never use non-null assertion (`!`) except in tests with known fixtures

## Exhaustive Switch/Case

Always handle all union members with exhaustive checks:

```typescript
function getRideAction(status: RideStatus): string {
  switch (status) {
    case 'requested': return 'assign_driver';
    case 'accepted': return 'navigate_to_pickup';
    case 'in_progress': return 'navigate_to_destination';
    case 'completed': return 'process_payment';
    case 'cancelled': return 'release_driver';
    default: {
      const _exhaustive: never = status;
      throw new Error(`Unhandled status: ${_exhaustive}`);
    }
  }
}
```

## Async/Await Error Handling

- Always wrap async operations in try/catch at the service layer
- Never use `.catch()` on promises — use try/catch for consistency
- Rethrow as domain-specific errors with context:

```typescript
async function findRide(id: string): Promise<Ride> {
  try {
    const ride = await rideRepo.findById(id);
    if (!ride) {
      throw new NotFoundError('Ride', id);
    }
    return ride;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new InternalError('Failed to fetch ride', { rideId: id, cause: error });
  }
}
```

## Additional Rules

- Use `const` over `let` — never use `var`
- Prefer `interface` over `type` for object shapes (better error messages, extensibility)
- Use discriminated unions over boolean flags for state
- Avoid nested ternaries — use early returns or switch
- Max function length: 50 lines — extract helpers if longer
- Max nesting depth: 4 levels — flatten with early returns or extraction
- No magic numbers — define named constants
