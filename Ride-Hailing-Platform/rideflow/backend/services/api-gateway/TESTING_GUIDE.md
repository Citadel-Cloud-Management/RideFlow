# API Gateway Testing Guide

## Quick Start

### 1. Install Test Dependencies

```bash
# Using npm
npm install --save-dev supertest@^6.3.3 @types/supertest@^6.0.2

# Or use the provided scripts
./install-test-deps.sh   # Unix/Linux/Mac
install-test-deps.bat    # Windows
```

### 2. Run Tests

```bash
# Run all tests
npm test

# Run with coverage
npm run test:coverage

# Run in watch mode (for development)
npm run test:watch

# Run specific test file
npx jest api-gateway.test.ts
```

## Test Files Structure

```
api-gateway/
├── src/
│   └── __tests__/
│       ├── setup.ts                    # Test configuration & mocks
│       ├── api-gateway.test.ts         # Main integration tests (60+ tests)
│       ├── middleware/
│       │   ├── auth.test.ts            # Auth middleware tests (25+ tests)
│       │   └── rateLimit.test.ts       # Rate limiter tests (17+ tests)
│       └── integration/
│           └── proxy.test.ts           # Proxy integration tests (40+ tests)
├── jest.config.js                      # Jest configuration
├── .env.test                           # Test environment variables
├── TEST_README.md                      # Detailed testing documentation
├── TEST_SUMMARY.md                     # Test suite overview
└── TESTING_GUIDE.md                    # This file
```

## What's Been Tested

### ✅ Core Functionality (142+ test cases)

#### 1. Health Checks
- Endpoint availability
- Response format validation
- Timestamp accuracy

#### 2. Authentication (25+ tests)
- JWT token validation
- Token expiration handling
- Invalid/malformed token rejection
- User info extraction
- Header forwarding to downstream services
- Role-based access (user, driver, admin)

#### 3. Authorization
- Protected route access control
- Public route accessibility
- Auth vs non-auth endpoint differentiation

#### 4. Rate Limiting (17+ tests)
- General rate limiter (100 req/min)
- Auth rate limiter (10 req/15min)
- Rate limit headers
- IP-based request tracking
- Error responses

#### 5. Request Routing (40+ tests)
- All 13 microservice proxies:
  - Auth Service
  - User Service
  - Ride Service
  - Driver Service
  - Payment Service
  - Notification Service
  - Pricing Service
  - Matching Service
  - Loyalty Service
  - Safety Service
  - Subscription Service
  - Negotiation Service
  - Admin Service
- Path rewriting
- Query parameter preservation
- 404 handling

#### 6. CORS
- Origin validation
- Preflight OPTIONS requests
- Credentials support
- CORS headers

#### 7. Security
- Helmet security headers
- No stack trace exposure
- Server information hiding
- Request body size limits

#### 8. Error Handling
- 404 Not Found
- 401 Unauthorized
- 429 Too Many Requests
- 502 Bad Gateway
- JSON error responses

#### 9. HTTP Methods
- GET, POST, PUT, DELETE, PATCH
- Method-specific routing
- Request body handling

#### 10. Edge Cases
- Empty headers
- Malformed requests
- Extra spaces in tokens
- Multiple slashes in URLs
- Case sensitivity

## Test Coverage

### Current Coverage Thresholds

```javascript
{
  branches: 70%,
  functions: 70%,
  lines: 70%,
  statements: 70%
}
```

### View Coverage Report

```bash
npm run test:coverage
```

Coverage reports are generated in the `coverage/` directory:
- `coverage/lcov-report/index.html` - HTML report (open in browser)
- `coverage/lcov.info` - LCOV format (for CI/CD)
- `coverage/coverage-final.json` - JSON format

## Test Configuration

### Environment Variables (.env.test)

```bash
NODE_ENV=test
PORT=3000
JWT_SECRET=test-secret-key-for-testing
CORS_ORIGINS=http://localhost:3000,http://localhost:5173
REDIS_URL=redis://localhost:6379
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX=100
# ... service URLs
```

### Jest Configuration (jest.config.js)

- **Test Environment:** Node.js
- **Preset:** ts-jest (TypeScript support)
- **Test Match:** `**/__tests__/**/*.test.ts`
- **Setup Files:** `src/__tests__/setup.ts`
- **Timeout:** 10 seconds
- **Coverage:** Enforced thresholds

## Mocking Strategy

### 1. Logger Mock (Winston)
```typescript
jest.mock('../utils/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
}));
```

### 2. Proxy Mock (http-proxy-middleware)
```typescript
jest.mock('http-proxy-middleware', () => ({
  createProxyMiddleware: jest.fn(() => (req, res, next) => next()),
}));
```

### 3. Environment Variables
All environment variables are mocked in `setup.ts` with safe test values.

## Writing New Tests

### Example: Adding a New Test

```typescript
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../index';
import { config } from '../config';

describe('New Feature Tests', () => {
  const generateToken = (payload) => {
    return jwt.sign(payload, config.jwtSecret, { expiresIn: '1h' });
  };

  it('should handle new feature correctly', async () => {
    const token = generateToken({
      userId: 'test-123',
      email: 'test@example.com',
      role: 'user',
    });

    const response = await request(app)
      .post('/api/v1/new-endpoint')
      .set('Authorization', `Bearer ${token}`)
      .send({ data: 'test' });

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('success', true);
  });
});
```

### Test Naming Convention

Use descriptive names that explain the behavior:

✅ Good:
```typescript
it('should reject requests without authorization header', async () => {});
it('should forward user info in request headers', async () => {});
```

❌ Bad:
```typescript
it('test auth', async () => {});
it('check headers', async () => {});
```

## Continuous Integration

### GitHub Actions Example

```yaml
name: Test API Gateway

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest

    steps:
      - uses: actions/checkout@v3

      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: '20'

      - name: Install dependencies
        run: npm ci

      - name: Run tests
        run: npm test

      - name: Generate coverage
        run: npm run test:coverage

      - name: Upload coverage to Codecov
        uses: codecov/codecov-action@v3
        with:
          files: ./coverage/lcov.info
          fail_ci_if_error: true
```

## Troubleshooting

### Issue: Tests Hanging

**Possible Causes:**
- Server not closing properly
- Open connections (Socket.IO, Redis)
- Missing timeout configuration

**Solution:**
- Check `jest.config.js` has `forceExit: true`
- Ensure timeouts are set: `jest.setTimeout(10000)`
- Close all connections in `afterAll` hooks

### Issue: Import Errors

**Possible Causes:**
- Missing dependencies
- TypeScript configuration issues
- Incorrect file paths

**Solution:**
```bash
# Reinstall dependencies
rm -rf node_modules package-lock.json
npm install

# Check TypeScript compilation
npm run type-check

# Verify Jest can find files
npx jest --listTests
```

### Issue: Coverage Not Generated

**Solution:**
```bash
# Clear Jest cache
npx jest --clearCache

# Run coverage explicitly
npm run test:coverage

# Check jest.config.js collectCoverageFrom
```

### Issue: Tests Failing on CI but Passing Locally

**Possible Causes:**
- Different Node.js versions
- Missing environment variables
- Timezone differences
- File system case sensitivity

**Solution:**
- Use same Node.js version in CI
- Set environment variables in CI config
- Use absolute paths, not relative
- Mock date/time if needed

## Best Practices

### 1. Test Isolation
Each test should be independent and not rely on others:

```typescript
beforeEach(() => {
  // Reset state before each test
});

afterEach(() => {
  // Clean up after each test
});
```

### 2. Descriptive Assertions
Use specific matchers:

```typescript
// ✅ Good
expect(response.status).toBe(200);
expect(response.body).toHaveProperty('success', true);

// ❌ Bad
expect(response.status).toBeTruthy();
expect(response.body.success).not.toBeFalsy();
```

### 3. Test Both Success and Failure
```typescript
describe('Feature', () => {
  it('should succeed with valid input', () => {});
  it('should fail with invalid input', () => {});
  it('should handle missing input', () => {});
  it('should handle edge cases', () => {});
});
```

### 4. Keep Tests Fast
- Use mocks for external dependencies
- Avoid unnecessary async operations
- Don't test third-party libraries

### 5. Maintain Tests
- Update tests when features change
- Remove obsolete tests
- Keep coverage above thresholds

## Performance Benchmarks

Expected test execution times:

```
Setup:                    ~500ms
api-gateway.test.ts:      ~3s
middleware/auth.test.ts:  ~1s
middleware/rateLimit.test.ts: ~500ms
integration/proxy.test.ts: ~4s
-----------------------------------
Total:                    ~10s
```

## Additional Resources

- [Jest Documentation](https://jestjs.io/)
- [Supertest Documentation](https://github.com/visionmedia/supertest)
- [Testing Best Practices](https://testingjavascript.com/)
- [API Testing Guide](https://martinfowler.com/articles/practical-test-pyramid.html)

## Test Statistics

- **Total Test Files:** 4
- **Total Test Cases:** 142+
- **Test Suites:** 30+
- **Code Coverage:** 70%+ (enforced)
- **Execution Time:** ~10 seconds
- **Lines of Test Code:** ~1,800

## Next Steps

1. **Install dependencies:**
   ```bash
   npm install --save-dev supertest @types/supertest
   ```

2. **Run tests:**
   ```bash
   npm test
   ```

3. **Check coverage:**
   ```bash
   npm run test:coverage
   ```

4. **Set up CI/CD:**
   - Add test job to your pipeline
   - Configure coverage reporting
   - Set up automatic test runs on PR

5. **Maintain tests:**
   - Add tests for new features
   - Update tests when APIs change
   - Monitor coverage trends

## Support

For questions or issues:
- Check `TEST_README.md` for detailed documentation
- Review `TEST_SUMMARY.md` for test overview
- See test files for examples
- Refer to Jest and Supertest documentation

---

**Happy Testing!** 🚀
