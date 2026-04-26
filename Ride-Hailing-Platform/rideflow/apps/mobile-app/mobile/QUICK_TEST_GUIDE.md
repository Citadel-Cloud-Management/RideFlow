# Quick Test Guide

## Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Run Tests
```bash
npm test
```

## Common Commands

| Command | Description |
|---------|-------------|
| `npm test` | Run all tests once |
| `npm run test:watch` | Run tests in watch mode (auto-rerun on changes) |
| `npm run test:coverage` | Generate coverage report |
| `npm test -- LoginScreen` | Run specific test file |
| `npm test -- --testNamePattern="login"` | Run tests matching pattern |

## Quick Examples

### Testing a Screen Component

```typescript
import { render, fireEvent, waitFor } from '@/test/utils';
import { MyScreen } from '@/screens/MyScreen';

test('renders and handles button press', async () => {
  const { getByText } = render(<MyScreen />, { withNavigation: false });

  expect(getByText('Welcome')).toBeTruthy();

  fireEvent.press(getByText('Submit'));

  await waitFor(() => {
    expect(getByText('Success')).toBeTruthy();
  });
});
```

### Testing a Store

```typescript
import { renderHook, act } from '@testing-library/react-native';
import { useMyStore } from '@/store/myStore';

test('updates state correctly', async () => {
  const { result } = renderHook(() => useMyStore());

  await act(async () => {
    await result.current.fetchData();
  });

  expect(result.current.data).toBeDefined();
});
```

### Using Test Data

```typescript
import { testUser, testRide, mockApiResponse } from '@/test/utils';

test('displays user info', () => {
  // Use pre-built test data
  const { getByText } = render(<Profile user={testUser} />);
  expect(getByText('John Doe')).toBeTruthy();
});
```

## Project Structure

```
src/
├── __tests__/           # All test files
│   ├── screens/
│   ├── store/
│   └── services/
└── test/                # Test utilities
    ├── setup.ts         # Global setup & mocks
    ├── utils.tsx        # Test helpers
    └── __mocks__/
```

## Coverage Report

After running `npm run test:coverage`, open:
```
coverage/lcov-report/index.html
```

## Tips

1. **Run tests before committing**: `npm test`
2. **Check coverage**: Aim for >70% coverage
3. **Use watch mode** during development: `npm run test:watch`
4. **Mock external calls**: All API, navigation, and storage calls are mocked
5. **Test user behavior**, not implementation details

## Need Help?

- See `TESTING.md` for comprehensive guide
- Check existing test files for examples
- Review test utilities in `src/test/utils.tsx`
