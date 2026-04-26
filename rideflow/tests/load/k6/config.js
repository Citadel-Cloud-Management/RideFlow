/**
 * k6 Load Testing Configuration
 * Environment-specific settings for RideFlow load tests
 */

export const environments = {
  local: {
    apiGateway: 'http://localhost:3000',
    wsEndpoint: 'ws://localhost:3000',
    authService: 'http://localhost:3001',
    rideService: 'http://localhost:3002',
    driverService: 'http://localhost:3003',
    pricingService: 'http://localhost:3004',
    paymentService: 'http://localhost:3005',
    notificationService: 'http://localhost:3006',
  },
  staging: {
    apiGateway: __ENV.STAGING_API_GATEWAY || 'https://staging-api.rideflow.com',
    wsEndpoint: __ENV.STAGING_WS_ENDPOINT || 'wss://staging-ws.rideflow.com',
    authService: __ENV.STAGING_AUTH_SERVICE || 'https://staging-auth.rideflow.com',
    rideService: __ENV.STAGING_RIDE_SERVICE || 'https://staging-ride.rideflow.com',
    driverService: __ENV.STAGING_DRIVER_SERVICE || 'https://staging-driver.rideflow.com',
    pricingService: __ENV.STAGING_PRICING_SERVICE || 'https://staging-pricing.rideflow.com',
    paymentService: __ENV.STAGING_PAYMENT_SERVICE || 'https://staging-payment.rideflow.com',
    notificationService: __ENV.STAGING_NOTIFICATION_SERVICE || 'https://staging-notification.rideflow.com',
  },
  production: {
    apiGateway: __ENV.PROD_API_GATEWAY || 'https://api.rideflow.com',
    wsEndpoint: __ENV.PROD_WS_ENDPOINT || 'wss://ws.rideflow.com',
    authService: __ENV.PROD_AUTH_SERVICE || 'https://auth.rideflow.com',
    rideService: __ENV.PROD_RIDE_SERVICE || 'https://ride.rideflow.com',
    driverService: __ENV.PROD_DRIVER_SERVICE || 'https://driver.rideflow.com',
    pricingService: __ENV.PROD_PRICING_SERVICE || 'https://pricing.rideflow.com',
    paymentService: __ENV.PROD_PAYMENT_SERVICE || 'https://payment.rideflow.com',
    notificationService: __ENV.PROD_NOTIFICATION_SERVICE || 'https://notification.rideflow.com',
  },
};

// Get current environment (default: local)
export const getEnvironment = () => {
  const env = __ENV.TEST_ENV || 'local';
  return environments[env];
};

// Load test profiles
export const profiles = {
  smoke: {
    vus: 1,
    duration: '1m',
    description: 'Minimal load to verify test scripts work',
  },
  load: {
    stages: [
      { duration: '2m', target: 100 },  // Ramp up
      { duration: '5m', target: 100 },  // Steady state
      { duration: '2m', target: 0 },    // Ramp down
    ],
    description: 'Normal load test',
  },
  stress: {
    stages: [
      { duration: '2m', target: 100 },  // Below normal load
      { duration: '5m', target: 100 },
      { duration: '2m', target: 200 },  // Normal load
      { duration: '5m', target: 200 },
      { duration: '2m', target: 300 },  // Around breaking point
      { duration: '5m', target: 300 },
      { duration: '2m', target: 400 },  // Beyond breaking point
      { duration: '5m', target: 400 },
      { duration: '5m', target: 0 },    // Scale down
    ],
    description: 'Gradually increase load to find breaking point',
  },
  spike: {
    stages: [
      { duration: '10s', target: 100 },  // Normal load
      { duration: '1m', target: 2000 },  // Spike to high load
      { duration: '3m', target: 2000 },  // Stay at high load
      { duration: '10s', target: 100 },  // Scale down to normal
      { duration: '3m', target: 100 },   // Recovery
    ],
    description: 'Sudden spike in traffic',
  },
  soak: {
    stages: [
      { duration: '2m', target: 100 },   // Ramp up
      { duration: '3h', target: 100 },   // Stay at load
      { duration: '2m', target: 0 },     // Ramp down
    ],
    description: 'Extended duration test for memory leaks and stability',
  },
  peakHour: {
    stages: [
      { duration: '5m', target: 500 },   // Friday evening ramp
      { duration: '30m', target: 1500 }, // Peak traffic
      { duration: '5m', target: 500 },   // Post-peak decline
      { duration: '5m', target: 0 },     // End
    ],
    description: 'Simulates Friday evening rush hour',
  },
  eventSurge: {
    stages: [
      { duration: '2m', target: 200 },   // Normal evening
      { duration: '1m', target: 3000 },  // Event ends - massive surge
      { duration: '10m', target: 3000 }, // Sustained high demand
      { duration: '5m', target: 800 },   // Gradual decline
      { duration: '5m', target: 200 },   // Return to normal
      { duration: '2m', target: 0 },     // End
    ],
    description: 'Simulates event ending (concert, sports game)',
  },
};

// Get load profile
export const getProfile = () => {
  const profileName = __ENV.LOAD_PROFILE || 'load';
  return profiles[profileName];
};

// Test data configuration
export const testDataConfig = {
  usersPerVU: 5,
  driversPerVU: 3,
  geoBounds: {
    // San Francisco Bay Area for realistic testing
    minLat: 37.7,
    maxLat: 37.8,
    minLng: -122.5,
    maxLng: -122.4,
  },
  paymentMethods: ['credit_card', 'debit_card', 'paypal', 'apple_pay', 'google_pay'],
  vehicleTypes: ['economy', 'comfort', 'premium', 'xl', 'pool'],
};

// Performance budgets (used in thresholds)
export const performanceBudgets = {
  apiResponseTime: {
    p95: 500,   // 95th percentile should be under 500ms
    p99: 1000,  // 99th percentile should be under 1s
  },
  wsConnectionTime: {
    p95: 200,   // WebSocket connections under 200ms
  },
  errorRate: 0.01,  // Max 1% error rate
  successRate: 0.99, // Min 99% success rate
};

export default {
  getEnvironment,
  getProfile,
  testDataConfig,
  performanceBudgets,
};
