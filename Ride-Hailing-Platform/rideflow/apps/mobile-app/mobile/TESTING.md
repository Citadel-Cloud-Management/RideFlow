# Testing Infrastructure

This document describes the testing setup for the RideFlow mobile application.

## Overview

The testing infrastructure uses:
- **Jest** as the test runner
- **React Native Testing Library** for component testing
- **@testing-library/jest-native** for additional matchers
- **TypeScript** for type-safe tests

## Setup

### Installation

Install the required dependencies:

```bash
npm install
```

### Configuration Files

- `jest.config.js` - Jest configuration with React Native preset
- `src/test/setup.ts` - Global test setup with mocks
- `src/test/utils.tsx` - Custom render functions and test utilities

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

### Run tests in CI mode
```bash
npm run test:ci
```

## Test Structure

```
src/
├── __tests__/
│   ├── screens/
│   │   ├── auth/
│   │   │   ├── LoginScreen.test.tsx
│   │   │   └── RegisterScreen.test.tsx
│   │   └── rider/
│   │       ├── HomeScreen.test.tsx
│   │       └── BookRideScreen.test.tsx
│   ├── store/
│   │   ├── authStore.test.ts
│   │   └── rideStore.test.ts
│   └── services/
│       └── api.test.ts
└── test/
    ├── setup.ts          # Global test setup
    ├── utils.tsx         # Test utilities and helpers
    └── __mocks__/
        └── svgMock.js    # SVG mock

```

## Mocked Dependencies

The following dependencies are mocked globally in `src/test/setup.ts`:

### Storage & State
- `@react-native-async-storage/async-storage`

### Navigation
- `@react-navigation/native`
- `@react-navigation/native-stack`
- `@react-navigation/bottom-tabs`

### Maps & Location
- `react-native-maps`
- `react-native-geolocation-service`
- `react-native-permissions`

### Firebase
- `@react-native-firebase/app`
- `@react-native-firebase/messaging`

### Real-time Communication
- `socket.io-client`

### UI Components
- `react-native-vector-icons`
- `react-native-config`
- `react-native-reanimated`

## Test Utilities

### Custom Render

Use the custom render function for components that need navigation:

```typescript
import { render } from '@/test/utils';

test('renders correctly', () => {
  const { getByText } = render(<MyComponent />, { withNavigation: true });
  expect(getByText('Hello')).toBeTruthy();
});
```

### Mock Factories

Pre-built test data factories:

```typescript
import {
  testUser,
  testDriver,
  testRide,
  testLocation,
  createMockAuthState,
  createMockRideState
} from '@/test/utils';
```

### Mock Navigation

```typescript
import { createMockNavigation, createMockRoute } from '@/test/utils';

const mockNav = createMockNavigation();
const mockRoute = createMockRoute({ param: 'value' });
```

### API Response Helpers

```typescript
import { mockApiResponse, mockApiError } from '@/test/utils';

// Mock successful response
const successResponse = mockApiResponse({ data: 'value' });

// Mock error response
const errorResponse = mockApiError('Error message', 400);
```

## Writing Tests

### Screen Tests

Example screen test:

```typescript
import React from 'react';
import { render, fireEvent, waitFor } from '@/test/utils';
import { MyScreen } from '@/screens/MyScreen';
import { useMyStore } from '@/store/myStore';

jest.mock('@/store/myStore');

describe('MyScreen', () => {
  beforeEach(() => {
    (useMyStore as jest.Mock).mockReturnValue({
      data: [],
      isLoading: false,
      fetchData: jest.fn(),
    });
  });

  it('renders correctly', () => {
    const { getByText } = render(<MyScreen />, { withNavigation: false });
    expect(getByText('My Screen')).toBeTruthy();
  });

  it('handles button press', async () => {
    const mockFetch = jest.fn();
    (useMyStore as jest.Mock).mockReturnValue({
      data: [],
      isLoading: false,
      fetchData: mockFetch,
    });

    const { getByText } = render(<MyScreen />, { withNavigation: false });

    fireEvent.press(getByText('Fetch'));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalled();
    });
  });
});
```

### Store Tests

Example store test:

```typescript
import { renderHook, act } from '@testing-library/react-native';
import { useMyStore } from '@/store/myStore';
import { api } from '@/services/api';

jest.mock('@/services/api');

describe('myStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useMyStore.setState({ data: null, isLoading: false });
  });

  it('fetches data successfully', async () => {
    const mockData = { id: '1', name: 'Test' };
    (api.get as jest.Mock).mockResolvedValue({ data: { data: mockData } });

    const { result } = renderHook(() => useMyStore());

    await act(async () => {
      await result.current.fetchData();
    });

    expect(result.current.data).toEqual(mockData);
    expect(result.current.isLoading).toBe(false);
  });
});
```

### Service Tests

Example service test:

```typescript
import { api } from '@/services/api';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('axios');
jest.mock('@react-native-async-storage/async-storage');

describe('API Service', () => {
  it('adds auth token to requests', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue('mock-token');

    // Test your API interceptor logic
  });
});
```

## Coverage Thresholds

Current coverage thresholds (configured in `jest.config.js`):

- Statements: 70%
- Branches: 60%
- Functions: 70%
- Lines: 70%

## Best Practices

1. **Isolate Tests**: Each test should be independent and not rely on the execution order
2. **Mock External Dependencies**: Always mock API calls, navigation, and external services
3. **Use Data Factories**: Use the provided test data factories for consistent test data
4. **Test User Interactions**: Focus on testing user interactions and behaviors, not implementation details
5. **Async Testing**: Always use `waitFor` for asynchronous operations
6. **Clear Mocks**: Use `jest.clearAllMocks()` in `beforeEach` to reset mocks
7. **Descriptive Test Names**: Use clear, descriptive names that explain what is being tested

## Debugging Tests

### Run a single test file
```bash
npm test -- LoginScreen.test.tsx
```

### Run tests matching a pattern
```bash
npm test -- --testNamePattern="login"
```

### Debug with verbose output
```bash
npm test -- --verbose
```

### Update snapshots
```bash
npm test -- -u
```

## Common Issues

### Issue: "Cannot find module"
**Solution**: Check path aliases in `jest.config.js` match `tsconfig.json`

### Issue: "Timeout exceeded"
**Solution**: Increase timeout for async tests:
```typescript
jest.setTimeout(10000);
```

### Issue: "Mock not working"
**Solution**: Ensure mock is hoisted above imports:
```typescript
jest.mock('@/store/myStore');
```

## Additional Resources

- [Jest Documentation](https://jestjs.io/)
- [React Native Testing Library](https://callstack.github.io/react-native-testing-library/)
- [Testing Best Practices](https://kentcdodds.com/blog/common-mistakes-with-react-testing-library)
