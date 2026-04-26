/**
 * E2E Test Configuration
 * Configure service URLs and test data
 */

export const config = {
  // Service URLs - update these based on your environment
  services: {
    apiGateway: process.env.API_GATEWAY_URL || 'http://localhost:3000',
    authService: process.env.AUTH_SERVICE_URL || 'http://localhost:3001',
    userService: process.env.USER_SERVICE_URL || 'http://localhost:3002',
    driverService: process.env.DRIVER_SERVICE_URL || 'http://localhost:3003',
    rideService: process.env.RIDE_SERVICE_URL || 'http://localhost:3010',
    matchingService: process.env.MATCHING_SERVICE_URL || 'http://localhost:3007',
    pricingService: process.env.PRICING_SERVICE_URL || 'http://localhost:3005',
    paymentService: process.env.PAYMENT_SERVICE_URL || 'http://localhost:3006',
    notificationService: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3004',
  },

  // Test timeouts
  timeouts: {
    short: 5000,
    medium: 10000,
    long: 30000,
    rideMatching: 60000,
  },

  // Test locations (Lagos, Nigeria)
  locations: {
    pickup: {
      lat: 6.5244,
      lng: 3.3792,
      address: '123 Victoria Island, Lagos',
    },
    dropoff: {
      lat: 6.4541,
      lng: 3.3947,
      address: '456 Lekki Phase 1, Lagos',
    },
    driver: {
      lat: 6.5200,
      lng: 3.3750,
      address: 'Near pickup location',
    },
  },

  // Test user credentials
  testUsers: {
    rider: {
      email: 'test.rider@rideflow.com',
      phone: '+2348012345678',
      password: 'TestRider123!',
      firstName: 'Test',
      lastName: 'Rider',
    },
    driver: {
      email: 'test.driver@rideflow.com',
      phone: '+2348023456789',
      password: 'TestDriver123!',
      firstName: 'Test',
      lastName: 'Driver',
    },
    admin: {
      email: 'admin@rideflow.com',
      password: 'AdminPass123!',
    },
  },

  // Test vehicle data
  testVehicle: {
    type: 'economy',
    make: 'Toyota',
    model: 'Corolla',
    year: 2020,
    color: 'Black',
    licensePlate: 'LAG-123-XY',
  },
};

export type Config = typeof config;
