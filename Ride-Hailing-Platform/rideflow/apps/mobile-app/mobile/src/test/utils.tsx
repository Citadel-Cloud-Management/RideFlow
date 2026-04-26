import React, { ReactElement } from 'react';
import { render, RenderOptions } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

const Stack = createNativeStackNavigator();

// Wrapper for components that need navigation
interface WrapperProps {
  children: React.ReactNode;
}

export function NavigationWrapper({ children }: WrapperProps) {
  return (
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen name="Test" component={() => <>{children}</>} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

// Custom render function with providers
interface CustomRenderOptions extends Omit<RenderOptions, 'wrapper'> {
  withNavigation?: boolean;
}

export function customRender(
  ui: ReactElement,
  options?: CustomRenderOptions
) {
  const { withNavigation = true, ...renderOptions } = options || {};

  const Wrapper = ({ children }: WrapperProps) => {
    if (withNavigation) {
      return <NavigationWrapper>{children}</NavigationWrapper>;
    }
    return <>{children}</>;
  };

  return render(ui, { wrapper: Wrapper, ...renderOptions });
}

// Mock navigation prop generator
export function createMockNavigation<T extends Record<string, any> = any>(
  overrides?: Partial<NativeStackNavigationProp<T>>
): NativeStackNavigationProp<T> {
  return {
    navigate: jest.fn(),
    goBack: jest.fn(),
    dispatch: jest.fn(),
    reset: jest.fn(),
    setOptions: jest.fn(),
    setParams: jest.fn(),
    addListener: jest.fn(() => jest.fn()),
    removeListener: jest.fn(),
    canGoBack: jest.fn(() => true),
    isFocused: jest.fn(() => true),
    push: jest.fn(),
    pop: jest.fn(),
    popToTop: jest.fn(),
    replace: jest.fn(),
    getId: jest.fn(() => 'test-id'),
    getParent: jest.fn(),
    getState: jest.fn(() => ({
      key: 'test-key',
      index: 0,
      routeNames: ['Test'],
      routes: [{ key: 'test-route', name: 'Test' }],
      type: 'stack',
      stale: false,
    })),
    ...overrides,
  } as NativeStackNavigationProp<T>;
}

// Mock route prop generator
export function createMockRoute<T extends Record<string, any> = any>(
  params?: T
) {
  return {
    key: 'test-route-key',
    name: 'TestScreen',
    params: params || {},
  };
}

// Test data factories
export const testUser = {
  id: 'user-123',
  email: 'test@example.com',
  phone: '+2348012345678',
  phoneVerified: true,
  emailVerified: true,
  firstName: 'John',
  lastName: 'Doe',
  role: 'rider' as const,
  status: 'active',
  profilePhotoUrl: 'https://example.com/photo.jpg',
};

export const testDriver = {
  id: 'driver-456',
  firstName: 'Jane',
  lastName: 'Smith',
  phone: '+2348087654321',
  rating: 4.8,
  vehicle: {
    make: 'Toyota',
    model: 'Camry',
    color: 'Black',
    licensePlate: 'ABC-123-XY',
  },
};

export const testLocation = {
  lat: 6.5244,
  lng: 3.3792,
  address: '123 Test Street, Lagos, Nigeria',
};

export const testRide = {
  id: 'ride-789',
  status: 'pending',
  pickup: { lat: 6.5244, lng: 3.3792 },
  dropoff: { lat: 6.4541, lng: 3.3947 },
  pickupAddress: '123 Test Street, Lagos',
  dropoffAddress: '456 Destination Avenue, Lagos',
  estimatedFare: 2500,
  vehicleType: 'standard',
};

export const testRideWithDriver = {
  ...testRide,
  status: 'accepted',
  driver: testDriver,
  driverLocation: { lat: 6.5200, lng: 3.3800 },
  eta: 5,
};

export const testRideEstimate = {
  vehicleType: 'standard',
  estimatedFare: 2500,
  estimatedDuration: 20,
  estimatedDistance: 8.5,
  surgeMultiplier: 1.0,
};

export const testSavedPlace = {
  id: 'place-001',
  name: 'Home',
  type: 'home' as const,
  address: '123 Home Street, Lagos',
  location: {
    latitude: 6.5244,
    longitude: 3.3792,
  },
};

export const testPromoCode = {
  id: 'promo-001',
  code: 'SAVE20',
  name: 'Save 20%',
  description: 'Get 20% off your next ride',
  type: 'percentage' as const,
  value: 20,
  minAmount: 1000,
  maxDiscount: 500,
  validFrom: new Date('2024-01-01'),
  validUntil: new Date('2024-12-31'),
  active: true,
};

// Helper to wait for async updates
export const waitForAsync = () =>
  new Promise((resolve) => setTimeout(resolve, 0));

// Helper to mock API responses
export function mockApiResponse<T>(data: T) {
  return {
    data: {
      success: true,
      data,
    },
    status: 200,
    statusText: 'OK',
    headers: {},
    config: {} as any,
  };
}

export function mockApiError(message: string, status = 400) {
  return {
    response: {
      data: {
        error: {
          message,
        },
      },
      status,
      statusText: 'Error',
      headers: {},
      config: {} as any,
    },
  };
}

// Helper to create mock store state
export function createMockAuthState(overrides?: any) {
  return {
    user: testUser,
    token: 'mock-token',
    refreshToken: 'mock-refresh-token',
    isAuthenticated: true,
    isLoading: false,
    error: null,
    phoneNumber: null,
    otpSent: false,
    isNewUser: false,
    login: jest.fn(),
    loginWithPhone: jest.fn(),
    verifyOTP: jest.fn(),
    resendOTP: jest.fn(),
    register: jest.fn(),
    completeProfile: jest.fn(),
    logout: jest.fn(),
    checkAuth: jest.fn(),
    refreshAccessToken: jest.fn(),
    updateProfile: jest.fn(),
    clearError: jest.fn(),
    resetOTPState: jest.fn(),
    ...overrides,
  };
}

export function createMockRideState(overrides?: any) {
  return {
    currentRide: null,
    estimates: [],
    isLoading: false,
    error: null,
    getEstimates: jest.fn(),
    requestRide: jest.fn(),
    cancelRide: jest.fn(),
    rateRide: jest.fn(),
    setCurrentRide: jest.fn(),
    updateDriverLocation: jest.fn(),
    clearEstimates: jest.fn(),
    ...overrides,
  };
}

// Re-export everything from @testing-library/react-native
export * from '@testing-library/react-native';
export { customRender as render };
