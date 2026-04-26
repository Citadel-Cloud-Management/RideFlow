/**
 * Centralized test data for E2E tests
 * Contains credentials, mock data, and test constants
 */

// Test Credentials
export const testCredentials = {
  rider: {
    email: 'rider@test.com',
    password: 'Password@123',
    phone: '8012345678',
    firstName: 'Test',
    lastName: 'Rider',
    fullPhone: '+2348012345678',
  },
  driver: {
    email: 'driver@test.com',
    password: 'Driver@123',
    phone: '8087654321',
    firstName: 'Test',
    lastName: 'Driver',
    fullPhone: '+2348087654321',
  },
  admin: {
    email: 'admin@rideflow.app',
    password: 'Admin@123',
    firstName: 'Admin',
    lastName: 'User',
  },
  newUser: {
    email: `newuser${Date.now()}@test.com`,
    password: 'NewUser@123',
    phone: '9012345678',
    firstName: 'New',
    lastName: 'User',
  },
};

// Mock Location Data
export const testLocations = {
  pickup: {
    lagos: {
      address: 'Ikeja, Lagos',
      coordinates: { lat: 6.5954, lng: 3.3420 },
    },
    vi: {
      address: 'Victoria Island, Lagos',
      coordinates: { lat: 6.4281, lng: 3.4219 },
    },
  },
  dropoff: {
    lekki: {
      address: 'Lekki Phase 1, Lagos',
      coordinates: { lat: 6.4474, lng: 3.4742 },
    },
    yaba: {
      address: 'Yaba, Lagos',
      coordinates: { lat: 6.5095, lng: 3.3711 },
    },
  },
};

// Mock Payment Data
export const testPaymentMethods = {
  card: {
    number: '4111111111111111',
    expiry: '12/25',
    cvv: '123',
    name: 'Test User',
  },
  bankTransfer: {
    accountNumber: '0123456789',
    bankName: 'Test Bank',
  },
};

// Mock Ride Data
export const testRides = {
  standard: {
    type: 'economy',
    fare: 2500,
    distance: 8.5,
    duration: 25,
    currency: 'NGN',
  },
  premium: {
    type: 'premium',
    fare: 5000,
    distance: 8.5,
    duration: 25,
    currency: 'NGN',
  },
};

// Mock Driver Vehicle Data
export const testVehicle = {
  make: 'Toyota',
  model: 'Camry',
  year: '2020',
  color: 'Silver',
  plateNumber: 'ABC 123 XY',
  type: 'sedan',
};

// Mock Document Data
export const testDocuments = {
  driverLicense: {
    number: 'DL123456789',
    expiryDate: '2025-12-31',
  },
  vehicleRegistration: {
    number: 'VR987654321',
    expiryDate: '2025-06-30',
  },
  insurance: {
    number: 'INS456789123',
    expiryDate: '2025-09-15',
  },
};

// Authentication storage keys
export const storageKeys = {
  rider: 'auth-storage',
  driver: 'auth-storage',
  admin: 'auth-storage',
};

// Mock authenticated user state
export const mockAuthState = {
  rider: {
    state: {
      isAuthenticated: true,
      user: {
        id: 'user-1',
        email: testCredentials.rider.email,
        firstName: testCredentials.rider.firstName,
        lastName: testCredentials.rider.lastName,
        phone: testCredentials.rider.fullPhone,
      },
      token: 'mock-rider-token',
    },
  },
  driver: {
    state: {
      isAuthenticated: true,
      driver: {
        id: 'driver-1',
        email: testCredentials.driver.email,
        firstName: testCredentials.driver.firstName,
        lastName: testCredentials.driver.lastName,
        phone: testCredentials.driver.fullPhone,
        isOnline: false,
        verificationStatus: 'verified',
        rating: 4.8,
        totalRides: 150,
        vehicle: testVehicle,
      },
      token: 'mock-driver-token',
    },
  },
  admin: {
    state: {
      isAuthenticated: true,
      user: {
        id: 'admin-1',
        email: testCredentials.admin.email,
        firstName: testCredentials.admin.firstName,
        lastName: testCredentials.admin.lastName,
        role: 'admin',
      },
      token: 'mock-admin-token',
    },
  },
};

// Test timeouts
export const timeouts = {
  short: 5000,
  medium: 10000,
  long: 30000,
  navigation: 15000,
};

// URL paths
export const paths = {
  rider: {
    login: '/login',
    register: '/register',
    home: '/',
    verifyOtp: '/verify-otp',
    ride: '/ride',
    history: '/history',
    profile: '/profile',
    payment: '/payment',
  },
  driver: {
    login: '/login',
    register: '/register',
    home: '/',
    earnings: '/earnings',
    trips: '/trips',
    profile: '/profile',
    documents: '/documents',
  },
  admin: {
    login: '/login',
    dashboard: '/',
    users: '/users',
    drivers: '/drivers',
    rides: '/rides',
    payments: '/payments',
    reports: '/reports',
    settings: '/settings',
  },
};

// Form selectors (common patterns)
export const selectors = {
  form: {
    email: 'input[type="email"], input#email, input[name="email"]',
    password: 'input[type="password"], input#password, input[name="password"]',
    phone: 'input[type="tel"], input#phone, input[name="phone"]',
    firstName: 'input[name="firstName"], input#firstName',
    lastName: 'input[name="lastName"], input#lastName',
    submit: 'button[type="submit"]',
  },
  common: {
    loadingSpinner: 'svg.animate-spin, .animate-spin',
    errorMessage: '[role="alert"], .error-message, .text-red-500',
    successMessage: '.text-green-500, .success-message',
    toast: '[role="status"], .toast',
    modal: '[role="dialog"], .modal',
    table: 'table',
    tableRow: 'table tbody tr',
  },
};
