# API Gateway Test Suite

This directory contains comprehensive tests for the RideFlow API Gateway service.

## Setup

### Install Dependencies

Before running tests, install the required testing dependencies:

```bash
npm install --save-dev supertest@^6.3.3 @types/supertest@^6.0.2
```

These dependencies are required for testing HTTP endpoints.

## Running Tests

### Run all tests
```bash
npm test
```

### Run tests in watch mode
```bash
npm run test:watch
```

### Run tests with coverage
```bash
npm run test:coverage
```

### Run specific test file
```bash
npx jest api-gateway.test.ts
npx jest middleware/auth.test.ts
npx jest middleware/rateLimit.test.ts
```

## Test Structure

### Test Files

- `src/__tests__/setup.ts` - Test configuration and mocks
- `src/__tests__/api-gateway.test.ts` - Main API Gateway integration tests
- `src/__tests__/middleware/auth.test.ts` - Authentication middleware unit tests
- `src/__tests__/middleware/rateLimit.test.ts` - Rate limiting middleware tests

### Test Coverage

The test suite covers:

#### Health Checks
- `/health` endpoint availability
- Health status response format
- Timestamp validation

#### Authentication Middleware
- Rejection of requests without auth tokens
- Rejection of malformed auth headers
- Rejection of invalid JWT tokens
- Rejection of expired JWT tokens
- Acceptance of valid tokens
- User info extraction and forwarding
- Token signed with wrong secret
- Different user roles (user, driver, admin)

#### Public Routes
- Auth routes (`/api/v1/auth/*`)
- Pricing routes (`/api/v1/pricing/*`)
- Geocoding routes (`/api/v1/geocode/*`)
- Active promos (`/api/v1/promos/active`)

#### Protected Routes
- User service routes
- Ride service routes
- Driver service routes
- Payment service routes
- Notification service routes
- Matching service routes
- Loyalty service routes
- Safety service routes
- Subscription service routes
- Negotiation service routes
- Admin service routes

#### Rate Limiting
- Requests under rate limit
- Rate limit headers inclusion
- Rate limit exceeded behavior
- Different limits for auth vs general endpoints

#### Request Routing
- Proper routing to all microservices
- 404 for unknown routes
- Route prefix validation

#### Error Handling
- 404 error handling
- Internal error sanitization
- JSON error response format
- No exposure of stack traces

#### CORS
- CORS headers presence
- Preflight OPTIONS requests
- Configured origins support
- Credentials support

#### Request Validation
- JSON content-type handling
- GET requests without body
- Oversized request body rejection
- Empty body handling

#### Security Headers
- Helmet security headers
- No server information exposure
- Content security policies

#### HTTP Methods
- GET, POST, PUT, DELETE, PATCH support
- Method-specific routing

#### Edge Cases
- Empty authorization headers
- Bearer tokens with extra spaces
- Multiple slashes in URLs
- Query parameters
- Case-sensitive routes

## Configuration

Tests use the following configuration (from `setup.ts`):

- Test environment variables
- Mock logger to suppress console output
- Mock http-proxy-middleware to prevent actual proxy calls
- 10-second test timeout
- JWT secret: `test-secret-key-for-testing`

## Coverage Thresholds

The test suite enforces minimum coverage thresholds:

- Branches: 70%
- Functions: 70%
- Lines: 70%
- Statements: 70%

## Mocking Strategy

### Logger Mock
Winston logger is mocked to prevent console output during tests while maintaining the same API.

### Proxy Mock
`http-proxy-middleware` is mocked to prevent actual HTTP calls to downstream services. This allows testing the gateway logic in isolation.

### Environment Variables
All required environment variables are mocked in `setup.ts` with test values.

## Writing New Tests

When adding new tests:

1. Follow the existing test structure
2. Use descriptive test names that explain the behavior
3. Mock external dependencies
4. Test both success and failure cases
5. Include edge cases
6. Maintain or improve coverage thresholds

### Example Test

```typescript
describe('New Feature', () => {
  it('should handle new scenario', async () => {
    const validToken = generateToken({
      userId: 'user-123',
      email: 'test@example.com',
      role: 'user',
    });

    const response = await request(app)
      .get('/api/v1/new-route')
      .set('Authorization', `Bearer ${validToken}`)
      .send();

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('expectedField');
  });
});
```

## Troubleshooting

### Tests Hanging
If tests hang, check:
- Socket.IO server is not running
- Database connections are mocked
- Redis connections are mocked
- Timeouts are properly configured

### Import Errors
If you see import errors:
- Ensure all dependencies are installed: `npm install`
- Check TypeScript configuration
- Verify Jest configuration in `jest.config.js`

### Coverage Not Generated
- Run with `--coverage` flag: `npm run test:coverage`
- Check `collectCoverageFrom` in `jest.config.js`
- Ensure test files match the pattern in `testMatch`

## CI/CD Integration

Tests can be integrated into CI/CD pipelines:

```yaml
# Example GitHub Actions
- name: Run tests
  run: npm test

- name: Run tests with coverage
  run: npm run test:coverage

- name: Upload coverage
  uses: codecov/codecov-action@v3
  with:
    files: ./coverage/lcov.info
```

## Best Practices

1. **Isolation**: Each test should be independent and not rely on others
2. **Clarity**: Test names should clearly describe what is being tested
3. **Coverage**: Aim for high coverage but focus on meaningful tests
4. **Mocking**: Mock external dependencies to test in isolation
5. **Assertions**: Use specific assertions rather than generic ones
6. **Cleanup**: Clean up resources after tests (handled by Jest's reset/restore)

## Future Enhancements

Potential areas for additional testing:

- WebSocket connection tests
- Real-time event handling tests
- Load testing for rate limiters
- Integration tests with actual service instances
- Performance benchmarks
- Security vulnerability scanning
