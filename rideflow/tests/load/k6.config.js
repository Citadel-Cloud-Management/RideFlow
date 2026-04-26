/**
 * K6 Load Testing Configuration
 * RideFlow - Comprehensive Load Testing Suite
 */

export const config = {
  // Base API URL
  baseUrl: __ENV.API_URL || 'http://localhost:4000',

  // WebSocket URL
  wsUrl: __ENV.WS_URL || 'ws://localhost:3017',

  // Environment
  environment: __ENV.ENVIRONMENT || 'development',

  // Test data configuration
  testData: {
    userPoolSize: parseInt(__ENV.USER_POOL_SIZE || '1000'),
    driverPoolSize: parseInt(__ENV.DRIVER_POOL_SIZE || '500'),
    rideRequestsPerMinute: parseInt(__ENV.RIDE_REQUESTS_PER_MIN || '100'),
  },

  // Thresholds - Define SLOs (Service Level Objectives)
  thresholds: {
    // HTTP request duration
    http_req_duration: [
      'p(95)<500',   // 95% of requests must complete below 500ms
      'p(99)<1000',  // 99% of requests must complete below 1s
      'avg<300',     // Average response time must be below 300ms
    ],

    // HTTP request failure rate
    http_req_failed: [
      'rate<0.01',   // Error rate must be less than 1%
    ],

    // Specific endpoint thresholds
    'http_req_duration{endpoint:auth}': ['p(95)<300'],
    'http_req_duration{endpoint:ride}': ['p(95)<500'],
    'http_req_duration{endpoint:payment}': ['p(95)<800'],
    'http_req_duration{endpoint:location}': ['p(95)<200'],

    // WebSocket thresholds
    ws_connecting: ['p(95)<1000'],
    ws_session_duration: ['avg>30000'], // Sessions should last at least 30s

    // Custom metrics thresholds
    ride_completion_rate: ['rate>0.95'],  // 95% of rides should complete successfully
    driver_match_time: ['p(95)<5000'],     // Driver matching under 5s for 95%
    payment_success_rate: ['rate>0.99'],   // 99% payment success rate
  },

  // Rate limiting configuration
  rateLimit: {
    enabled: __ENV.RATE_LIMIT_ENABLED !== 'false',
    requestsPerSecond: parseInt(__ENV.RATE_LIMIT_RPS || '1000'),
  },

  // Test execution options
  options: {
    // Graceful shutdown
    gracefulStop: '30s',

    // Tags for all requests
    tags: {
      testType: 'load',
      environment: __ENV.ENVIRONMENT || 'development',
    },

    // Summary configuration
    summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],

    // Console output
    noVUConnectionReuse: false,
    userAgent: 'K6LoadTest/1.0 (RideFlow)',
  },

  // Scenario configurations
  scenarios: {
    // Auth flow scenario
    authFlow: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: 20 },   // Ramp up to 20 users
        { duration: '3m', target: 100 },  // Ramp up to 100 users
        { duration: '5m', target: 100 },  // Stay at 100 users
        { duration: '1m', target: 0 },    // Ramp down
      ],
      gracefulRampDown: '30s',
      tags: { scenario: 'auth' },
    },

    // Ride booking scenario
    rideBooking: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 10 },   // Warm up
        { duration: '3m', target: 50 },   // Ramp to target
        { duration: '10m', target: 50 },  // Sustained load
        { duration: '2m', target: 0 },    // Cool down
      ],
      gracefulRampDown: '30s',
      tags: { scenario: 'ride-booking' },
    },

    // Driver operations scenario
    driverOperations: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 50 },    // Initial ramp
        { duration: '5m', target: 200 },   // Scale to peak
        { duration: '15m', target: 200 },  // Peak load
        { duration: '3m', target: 50 },    // Scale down
        { duration: '2m', target: 0 },     // Cool down
      ],
      gracefulRampDown: '30s',
      tags: { scenario: 'driver-ops' },
    },

    // WebSocket load scenario
    websocketLoad: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 100 },   // Gradual connection
        { duration: '5m', target: 500 },   // Ramp to 500 connections
        { duration: '10m', target: 500 },  // Sustained connections
        { duration: '2m', target: 0 },     // Disconnect all
      ],
      gracefulRampDown: '30s',
      tags: { scenario: 'websocket' },
    },
  },

  // Stress test scenarios (alternative configuration)
  stressScenarios: {
    spike: {
      executor: 'ramping-arrival-rate',
      startRate: 10,
      timeUnit: '1s',
      preAllocatedVUs: 100,
      maxVUs: 1000,
      stages: [
        { duration: '1m', target: 50 },     // Normal load
        { duration: '30s', target: 500 },   // Spike!
        { duration: '2m', target: 500 },    // Sustain spike
        { duration: '1m', target: 50 },     // Return to normal
      ],
      tags: { scenario: 'spike-test' },
    },

    soak: {
      executor: 'constant-vus',
      vus: 100,
      duration: '2h',
      tags: { scenario: 'soak-test' },
    },
  },

  // Custom metrics configuration
  customMetrics: {
    rideCompletionRate: {
      type: 'rate',
      contains: 'default',
    },
    driverMatchTime: {
      type: 'trend',
      contains: 'time',
    },
    paymentSuccessRate: {
      type: 'rate',
      contains: 'default',
    },
    websocketMessageLatency: {
      type: 'trend',
      contains: 'time',
    },
  },

  // Authentication configuration
  auth: {
    tokenRefreshThreshold: 60000, // Refresh token if expires in < 60s
    maxRetries: 3,
    retryDelay: 1000, // ms
  },

  // Error handling
  errorHandling: {
    continueOnError: true,
    maxConsecutiveErrors: 10,
    errorThrottleMs: 1000,
  },
};

// Helper function to get scenario-specific configuration
export function getScenarioConfig(scenarioName) {
  return config.scenarios[scenarioName] || config.stressScenarios[scenarioName];
}

// Helper function to build full URL
export function buildUrl(path) {
  return `${config.baseUrl}${path}`;
}

// Helper function to build WebSocket URL
export function buildWsUrl(path) {
  return `${config.wsUrl}${path}`;
}

// Export default configuration
export default config;
