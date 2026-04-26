# TDD for TypeScript

## Test Framework Assignment

| Type | Framework | File Pattern | Location |
|------|-----------|-------------|----------|
| Unit | Vitest | `*.test.ts` | `tests/unit/` or co-located |
| Integration | Jest | `*.spec.ts` | `tests/integration/` |
| E2E | Playwright | `*.e2e.ts` | `tests/e2e/` |

## Coverage Requirements

- Unit test coverage: 80% minimum (lines + branches)
- Integration tests: cover every API endpoint and Kafka consumer
- E2E tests: cover critical user flows (sign up, request ride, complete payment)
- Run coverage check in CI — fail build if below threshold

## TDD Workflow (Mandatory)

1. **RED** — Write a failing test that describes the desired behavior
2. **GREEN** — Write the minimum implementation to pass
3. **REFACTOR** — Clean up without changing behavior, verify tests still pass

```typescript
// 1. RED: Write test first
describe('calculateFare', () => {
  it('calculates fare based on distance and ride type', () => {
    const fare = calculateFare({ distanceKm: 5, rideType: 'standard' });
    expect(fare).toBe(12.50);
  });

  it('applies surge multiplier during peak hours', () => {
    const fare = calculateFare({ distanceKm: 5, rideType: 'standard', surgeMultiplier: 1.5 });
    expect(fare).toBe(18.75);
  });
});

// 2. GREEN: Implement
// 3. REFACTOR: Extract constants, simplify
```

## Unit Tests (Vitest)

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('RideService', () => {
  let rideService: RideService;
  let mockRepo: RideRepository;

  beforeEach(() => {
    mockRepo = {
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    };
    rideService = new RideService(mockRepo);
  });

  it('throws NotFoundError when ride does not exist', async () => {
    vi.mocked(mockRepo.findById).mockResolvedValue(null);
    await expect(rideService.getRide('nonexistent')).rejects.toThrow(NotFoundError);
  });
});
```

- Mock external dependencies (DB, HTTP, Kafka) — never hit real services
- Use `vi.fn()` and `vi.mock()` for mocking
- One assertion per test when possible
- Descriptive test names: `it('throws NotFoundError when ride does not exist')`

## Integration Tests (Jest)

- Use real database (test container or dedicated test DB)
- Seed test data in `beforeAll`, clean up in `afterAll`
- Test actual HTTP requests via `supertest`
- Test Kafka consumers with test producer
- Isolate tests — each test file gets its own transaction/rollback

## E2E Tests (Playwright)

- Test critical user journeys end-to-end
- Use Page Object Model pattern
- Run against staging environment in CI
- Include visual regression tests for key screens
- Max 20 E2E tests — keep fast and focused

## Test Isolation

- Each test must be independent — no shared mutable state
- Use `beforeEach` for setup, not module-level variables
- Database tests use transactions that roll back after each test
- Never depend on test execution order

## Fixtures

```typescript
// tests/fixtures/rides.ts
export const createRideFixture = (overrides?: Partial<Ride>): Ride => ({
  id: 'ride-001',
  riderId: 'rider-001',
  driverId: 'driver-001',
  status: 'requested',
  pickupLocation: { lat: 40.7128, lng: -74.0060 },
  dropoffLocation: { lat: 40.7580, lng: -73.9855 },
  fareAmount: 25.00,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
  ...overrides,
});
```

- Factory functions with sensible defaults and overrides
- Share fixtures across test types via `tests/fixtures/`
- Keep fixtures realistic but deterministic

## CI Parallelization

- Vitest runs with `--pool=threads` for parallel unit tests
- Jest uses `--shard` for splitting integration tests across CI runners
- Playwright uses `--workers=4` for parallel browser tests
- Each service's tests run as separate CI job (Turbo caching)
