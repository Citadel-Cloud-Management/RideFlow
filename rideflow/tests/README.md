# RideFlow E2E Testing Guide

Complete guide for running and managing End-to-End tests for the RideFlow platform.

## Table of Contents

- [Overview](#overview)
- [Test Structure](#test-structure)
- [Prerequisites](#prerequisites)
- [Setup](#setup)
- [Running Tests](#running-tests)
- [Test Data](#test-data)
- [Writing Tests](#writing-tests)
- [CI/CD Integration](#cicd-integration)
- [Troubleshooting](#troubleshooting)

## Overview

RideFlow uses a comprehensive E2E testing strategy covering both API and UI interactions:

- **API E2E Tests**: Testing backend services and APIs using Jest
- **UI E2E Tests**: Testing user interfaces using Playwright

## Test Structure

```
tests/
├── e2e/                           # API E2E Tests (Jest)
│   ├── auth.test.ts              # Authentication flows
│   ├── rides.test.ts             # Ride lifecycle
│   ├── drivers.test.ts           # Driver operations
│   ├── payments.test.ts          # Payment processing
│   ├── matching.test.ts          # Driver matching
│   ├── pricing.test.ts           # Fare calculation
│   ├── ride-flow.test.ts         # Complete ride flows
│   ├── driver-onboarding.test.ts # Driver onboarding
│   ├── payment-disputes.test.ts  # Dispute handling
│   ├── scheduled-rides.test.ts   # Scheduled rides
│   ├── emergency.test.ts         # SOS/Emergency
│   ├── config.ts                 # Test configuration
│   ├── jest.config.js            # Jest configuration
│   ├── package.json              # E2E dependencies
│   └── utils/                    # Test utilities
│       ├── api-client.ts         # HTTP client wrapper
│       ├── socket-client.ts      # WebSocket client
│       └── test-helpers.ts       # Helper functions
│
├── e2e-ui/                       # UI E2E Tests (Playwright)
│   ├── admin/
│   │   ├── dashboard.spec.ts    # Admin dashboard UI
│   │   └── pages.spec.ts        # Admin pages
│   ├── rider/
│   │   └── booking.spec.ts      # Rider booking UI
│   └── driver/
│       └── home.spec.ts         # Driver app UI
│
├── seed-test-data.ts            # Test data seeding script
└── README.md                    # This file
```

## Prerequisites

### Required Software

- Node.js >= 20.0.0
- pnpm >= 8.0.0
- Docker and Docker Compose (for running services)
- PostgreSQL (for database)
- Redis (for caching)

### Environment Variables

Create a `.env.test` file in the root directory:

```bash
# API Gateway
API_GATEWAY_URL=http://localhost:3000

# Service URLs
AUTH_SERVICE_URL=http://localhost:3001
USER_SERVICE_URL=http://localhost:3002
DRIVER_SERVICE_URL=http://localhost:3003
RIDE_SERVICE_URL=http://localhost:3010
MATCHING_SERVICE_URL=http://localhost:3007
PRICING_SERVICE_URL=http://localhost:3005
PAYMENT_SERVICE_URL=http://localhost:3006
NOTIFICATION_SERVICE_URL=http://localhost:3004

# Database
DATABASE_URL=postgresql://postgres:password@localhost:5432/rideflow_test

# Redis
REDIS_URL=redis://localhost:6379

# Test Configuration
TEST_TIMEOUT=30000
NODE_ENV=test
```

## Setup

### 1. Install Dependencies

```bash
# Install root dependencies
pnpm install

# Install E2E test dependencies
cd tests/e2e
pnpm install
cd ../..
```

### 2. Start Services

Using Docker Compose:

```bash
# Start all services in test mode
docker-compose -f infrastructure/docker-compose/docker-compose.test.yml up -d

# Wait for services to be healthy
docker-compose -f infrastructure/docker-compose/docker-compose.test.yml ps
```

Or manually:

```bash
# Start each service in test mode
pnpm run dev:test
```

### 3. Run Database Migrations

```bash
# Run migrations for test database
pnpm run db:migrate:test
```

### 4. Seed Test Data

```bash
# Seed test database with sample data
pnpm run test:seed
```

## Running Tests

### API E2E Tests

```bash
# Run all API E2E tests
pnpm test:e2e

# Run specific test suite
pnpm test:e2e:auth
pnpm test:e2e:rides
pnpm test:e2e:drivers
pnpm test:e2e:payments
pnpm test:e2e:matching
pnpm test:e2e:pricing
pnpm test:e2e:flow

# Run with coverage
pnpm test:e2e:coverage

# Watch mode (for development)
cd tests/e2e
pnpm test:watch
```

### UI E2E Tests

```bash
# Run all UI E2E tests
pnpm test:e2e:ui

# Run in headed mode (see browser)
pnpm test:e2e:ui -- --headed

# Run specific browser
pnpm test:e2e:ui -- --project=chromium
pnpm test:e2e:ui -- --project=firefox
pnpm test:e2e:ui -- --project=webkit

# Run specific test file
pnpm test:e2e:ui tests/e2e-ui/admin/dashboard.spec.ts

# Show test report
pnpm test:e2e:ui:report

# Debug mode
pnpm test:e2e:ui -- --debug
```

### Run All E2E Tests

```bash
# Run both API and UI tests
pnpm test:e2e:all
```

### CI Mode

```bash
# Run tests in CI environment
pnpm test:e2e:ci
```

## Test Data

### Test Accounts

After running `pnpm test:seed`, the following accounts are available:

#### Admin Account
- Email: `admin@rideflow.com`
- Password: `AdminPass123!`

#### Rider Accounts
- Email: `test.rider1@rideflow.test` to `test.rider5@rideflow.test`
- Password: `TestRider123!`

#### Driver Accounts
- Email: `test.driver1@rideflow.test` to `test.driver10@rideflow.test`
- Password: `TestDriver123!`

### Test Promo Codes

- `WELCOME50` - 50% off (max N1000 discount)
- `FLAT500` - Flat N500 off
- `WEEKEND20` - 20% off (max N500 discount)

### Test Locations (Lagos, Nigeria)

- **Victoria Island**: 6.5244, 3.3792
- **Lekki Phase 1**: 6.4541, 3.3947
- **Ikeja**: 6.6018, 3.3515
- **Ajah**: 6.4281, 3.4219

### Test Payment Methods

Test card numbers (all expire 12/2026, CVV: 123):
- Visa: `4111111111111111`
- Mastercard: `5555555555554444`
- Invalid card: `1234567890123456`

## Writing Tests

### API Test Example

```typescript
import { apiClient } from './utils/api-client';
import { config } from './config';
import { createTestRider } from './utils/test-helpers';

describe('Feature E2E Tests', () => {
  let token: string;

  beforeAll(async () => {
    const rider = await createTestRider();
    token = rider.token;
  });

  beforeEach(() => {
    apiClient.setToken(token);
  });

  it('should test feature', async () => {
    const response = await apiClient.post('/endpoint', {
      data: 'value',
    });

    expect(response.status).toBe(200);
    expect(response.data.success).toBe(true);
  });
});
```

### UI Test Example

```typescript
import { test, expect } from '@playwright/test';

test.describe('Feature UI Tests', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('should display element', async ({ page }) => {
    const element = page.locator('.element');
    await expect(element).toBeVisible();
  });
});
```

### Best Practices

1. **Isolation**: Each test should be independent
2. **Cleanup**: Clean up test data after tests
3. **Assertions**: Use descriptive assertions
4. **Async/Await**: Always use async/await for async operations
5. **Error Handling**: Use try-catch for expected errors
6. **Test Data**: Use helper functions to create test data
7. **Naming**: Use descriptive test names
8. **Organization**: Group related tests with describe blocks

## CI/CD Integration

### GitHub Actions

```yaml
name: E2E Tests

on: [push, pull_request]

jobs:
  e2e:
    runs-on: ubuntu-latest

    steps:
      - uses: actions/checkout@v3

      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: '20'

      - name: Install pnpm
        uses: pnpm/action-setup@v2
        with:
          version: 8

      - name: Install dependencies
        run: pnpm install

      - name: Start services
        run: docker-compose -f infrastructure/docker-compose/docker-compose.test.yml up -d

      - name: Wait for services
        run: sleep 30

      - name: Run migrations
        run: pnpm run db:migrate:test

      - name: Seed test data
        run: pnpm run test:seed

      - name: Run E2E tests
        run: pnpm test:e2e:all

      - name: Upload test results
        if: always()
        uses: actions/upload-artifact@v3
        with:
          name: test-results
          path: test-results/
```

### Jenkins

```groovy
pipeline {
  agent any

  stages {
    stage('Setup') {
      steps {
        sh 'pnpm install'
      }
    }

    stage('Start Services') {
      steps {
        sh 'docker-compose -f infrastructure/docker-compose/docker-compose.test.yml up -d'
        sh 'sleep 30'
      }
    }

    stage('Prepare Database') {
      steps {
        sh 'pnpm run db:migrate:test'
        sh 'pnpm run test:seed'
      }
    }

    stage('Run Tests') {
      parallel {
        stage('API Tests') {
          steps {
            sh 'pnpm test:e2e'
          }
        }
        stage('UI Tests') {
          steps {
            sh 'pnpm test:e2e:ui'
          }
        }
      }
    }
  }

  post {
    always {
      junit 'test-results/**/*.xml'
      publishHTML([
        reportDir: 'playwright-report',
        reportFiles: 'index.html',
        reportName: 'Playwright Report'
      ])
    }
    cleanup {
      sh 'docker-compose -f infrastructure/docker-compose/docker-compose.test.yml down'
    }
  }
}
```

## Troubleshooting

### Common Issues

#### Tests timing out

```bash
# Increase timeout in jest.config.js
testTimeout: 60000 // 60 seconds
```

#### Services not starting

```bash
# Check service health
docker-compose -f infrastructure/docker-compose/docker-compose.test.yml ps

# View logs
docker-compose -f infrastructure/docker-compose/docker-compose.test.yml logs -f

# Restart services
docker-compose -f infrastructure/docker-compose/docker-compose.test.yml restart
```

#### Database connection errors

```bash
# Check DATABASE_URL is correct
echo $DATABASE_URL

# Test connection
psql $DATABASE_URL

# Reset database
pnpm run db:reset:test
pnpm run db:migrate:test
pnpm run test:seed
```

#### Port already in use

```bash
# Find process using port
lsof -i :3000

# Kill process
kill -9 <PID>
```

#### Playwright browser issues

```bash
# Install browsers
npx playwright install

# Install system dependencies
npx playwright install-deps
```

### Debug Mode

#### API Tests

```bash
# Run with Node debugger
node --inspect-brk ./node_modules/.bin/jest tests/e2e/auth.test.ts
```

#### UI Tests

```bash
# Run in debug mode
pnpm test:e2e:ui -- --debug

# Run with trace
pnpm test:e2e:ui -- --trace on
```

### Logs

```bash
# API test logs
tail -f logs/e2e-tests.log

# Service logs
docker-compose -f infrastructure/docker-compose/docker-compose.test.yml logs -f [service-name]
```

## Performance

### Parallel Execution

API tests run sequentially to avoid conflicts:
```bash
jest --runInBand
```

UI tests can run in parallel:
```bash
playwright test --workers=4
```

### Test Duration

Expected durations:
- Auth tests: ~30s
- Ride tests: ~2min
- Payment tests: ~1min
- UI tests: ~3min
- Full suite: ~10min

## Reporting

### Test Coverage

```bash
# Generate coverage report
pnpm test:e2e:coverage

# View coverage
open coverage/lcov-report/index.html
```

### Playwright Reports

```bash
# Generate and view report
pnpm test:e2e:ui:report
```

## Support

For issues or questions:
- Create an issue in the repository
- Contact the QA team
- Check the documentation at `/docs`

## Contributing

When adding new tests:
1. Follow the existing structure
2. Use helper functions from `test-helpers.ts`
3. Add test documentation
4. Update this README if needed
5. Ensure tests pass locally before committing
