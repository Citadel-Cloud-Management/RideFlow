/**
 * K6 Load Testing Configuration
 * Central configuration for all load tests including thresholds, endpoints, and settings
 */

// Environment configuration
export const config = {
  // Base URLs for different services
  baseUrl: __ENV.BASE_URL || 'http://localhost:3000',
  apiGatewayUrl: __ENV.API_GATEWAY_URL || 'http://localhost:8080',
  authServiceUrl: __ENV.AUTH_SERVICE_URL || 'http://localhost:3001',
  rideServiceUrl: __ENV.RIDE_SERVICE_URL || 'http://localhost:3002',
  matchingServiceUrl: __ENV.MATCHING_SERVICE_URL || 'http://localhost:3003',
  paymentServiceUrl: __ENV.PAYMENT_SERVICE_URL || 'http://localhost:3004',
  locationServiceUrl: __ENV.LOCATION_SERVICE_URL || 'http://localhost:3005',

  // WebSocket URLs
  wsUrl: __ENV.WS_URL || 'ws://localhost:8080/ws',
  locationWsUrl: __ENV.LOCATION_WS_URL || 'ws://localhost:3005/location',

  // Test configuration
  testTimeout: 30000, // 30 seconds
  thinkTime: {
    min: 1,
    max: 3,
  },
};

// Default thresholds for all tests
export const defaultThresholds = {
  // HTTP request duration thresholds
  http_req_duration: ['p(95)<500', 'p(99)<1000'], // 95% under 500ms, 99% under 1s
  http_req_failed: ['rate<0.01'], // Less than 1% failure rate

  // HTTP request waiting (TTFB)
  http_req_waiting: ['p(95)<400'],

  // Iteration duration
  iteration_duration: ['p(95)<5000'],

  // Custom checks
  checks: ['rate>0.99'], // 99% of checks should pass
};

// Strict thresholds for critical paths
export const strictThresholds = {
  http_req_duration: ['p(95)<300', 'p(99)<500'],
  http_req_failed: ['rate<0.001'], // Less than 0.1% failure rate
  checks: ['rate>0.999'],
};

// Relaxed thresholds for stress testing
export const stressThresholds = {
  http_req_duration: ['p(95)<2000', 'p(99)<5000'],
  http_req_failed: ['rate<0.05'], // Allow up to 5% failure under stress
  checks: ['rate>0.95'],
};

// WebSocket specific thresholds
export const wsThresholds = {
  ws_connecting: ['p(95)<1000'],
  ws_msgs_received: ['count>0'],
  ws_msgs_sent: ['count>0'],
  ws_session_duration: ['p(95)<60000'],
};

// Service-specific thresholds
export const serviceThresholds = {
  auth: {
    'http_req_duration{name:login}': ['p(95)<400'],
    'http_req_duration{name:register}': ['p(95)<600'],
    'http_req_duration{name:refresh}': ['p(95)<200'],
  },
  ride: {
    'http_req_duration{name:createRide}': ['p(95)<800'],
    'http_req_duration{name:getRideStatus}': ['p(95)<200'],
    'http_req_duration{name:cancelRide}': ['p(95)<300'],
  },
  matching: {
    'http_req_duration{name:findDriver}': ['p(95)<1000'],
    'http_req_duration{name:acceptRide}': ['p(95)<300'],
  },
  payment: {
    'http_req_duration{name:processPayment}': ['p(95)<1500'],
    'http_req_duration{name:refund}': ['p(95)<1000'],
  },
};

// VU (Virtual User) configurations for different scenarios
export const vuConfigs = {
  smoke: {
    vus: 10,
    duration: '1m',
    description: 'Quick sanity check with minimal load',
  },
  load: {
    vus: 100,
    duration: '10m',
    description: 'Normal expected load',
  },
  stress: {
    vus: 500,
    duration: '15m',
    description: 'High load to find breaking points',
  },
  spike: {
    stages: [
      { duration: '1m', target: 50 },
      { duration: '30s', target: 500 },
      { duration: '1m', target: 500 },
      { duration: '30s', target: 50 },
      { duration: '1m', target: 0 },
    ],
    description: 'Sudden traffic spike simulation',
  },
  soak: {
    vus: 100,
    duration: '60m',
    description: 'Extended duration for memory leaks and stability',
  },
};

// HTTP headers
export const headers = {
  json: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
  form: {
    'Content-Type': 'application/x-www-form-urlencoded',
  },
};

// Get headers with auth token
export function getAuthHeaders(token) {
  return {
    ...headers.json,
    Authorization: `Bearer ${token}`,
  };
}

// API endpoints
export const endpoints = {
  auth: {
    login: '/api/v1/auth/login',
    register: '/api/v1/auth/register',
    refresh: '/api/v1/auth/refresh',
    logout: '/api/v1/auth/logout',
    verify: '/api/v1/auth/verify',
  },
  ride: {
    create: '/api/v1/rides',
    get: (id) => `/api/v1/rides/${id}`,
    cancel: (id) => `/api/v1/rides/${id}/cancel`,
    complete: (id) => `/api/v1/rides/${id}/complete`,
    rate: (id) => `/api/v1/rides/${id}/rate`,
    history: '/api/v1/rides/history',
    estimate: '/api/v1/rides/estimate',
  },
  driver: {
    available: '/api/v1/drivers/available',
    location: '/api/v1/drivers/location',
    accept: (rideId) => `/api/v1/drivers/rides/${rideId}/accept`,
    reject: (rideId) => `/api/v1/drivers/rides/${rideId}/reject`,
    arrive: (rideId) => `/api/v1/drivers/rides/${rideId}/arrive`,
    start: (rideId) => `/api/v1/drivers/rides/${rideId}/start`,
    complete: (rideId) => `/api/v1/drivers/rides/${rideId}/complete`,
  },
  matching: {
    find: '/api/v1/matching/find',
    status: (matchId) => `/api/v1/matching/${matchId}/status`,
  },
  payment: {
    process: '/api/v1/payments/process',
    methods: '/api/v1/payments/methods',
    addMethod: '/api/v1/payments/methods',
    history: '/api/v1/payments/history',
    refund: (paymentId) => `/api/v1/payments/${paymentId}/refund`,
  },
  location: {
    update: '/api/v1/location/update',
    track: (rideId) => `/api/v1/location/track/${rideId}`,
  },
  health: '/health',
  ready: '/ready',
};

export default config;
