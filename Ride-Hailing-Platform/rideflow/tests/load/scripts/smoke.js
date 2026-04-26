/**
 * Smoke Test - Basic functionality verification
 *
 * Purpose: Verify that the system is working under minimal load.
 * Use this test to ensure the system is ready for more intensive testing.
 *
 * Configuration:
 * - 10 Virtual Users (VUs)
 * - 1 minute duration
 * - Conservative thresholds
 *
 * Run: k6 run tests/load/scripts/smoke.js
 */

import { sleep, group } from 'k6';
import http from 'k6/http';
import { getConfig, getStandardThresholds, randomSleep } from '../scenarios/helpers.js';
import { login, logout, getProfile, refreshToken } from '../scenarios/auth.js';
import { getRideEstimate, getRideHistory } from '../scenarios/rides.js';
import { getPaymentMethods, getWalletBalance } from '../scenarios/payments.js';
import { updateLocation, setAvailability } from '../scenarios/driver.js';

const config = getConfig();

// Test configuration
export const options = {
  stages: [
    { duration: '30s', target: 10 }, // Ramp up to 10 users
    { duration: '1m', target: 10 }, // Stay at 10 users
    { duration: '30s', target: 0 }, // Ramp down
  ],
  thresholds: {
    // Stricter thresholds for smoke test
    http_req_duration: ['p(95)<400', 'p(99)<800'],
    http_req_failed: ['rate<0.005'], // Less than 0.5% errors
    http_req_waiting: ['p(95)<350'],

    // Custom metric thresholds
    'auth_success_rate': ['rate>0.99'],
    'ride_booking_success_rate': ['rate>0.95'],
    'payment_success_rate': ['rate>0.99'],

    // Per-endpoint thresholds
    'http_req_duration{name:login}': ['p(95)<300'],
    'http_req_duration{name:ride_estimate}': ['p(95)<400'],
    'http_req_duration{name:get_payment_methods}': ['p(95)<250'],
  },
  tags: {
    testType: 'smoke',
    environment: __ENV.TEST_ENV || 'staging',
  },
};

// Test data
const testRiderEmail = __ENV.TEST_RIDER_EMAIL || 'loadtest-rider@rideflow.io';
const testRiderPassword = __ENV.TEST_RIDER_PASSWORD || 'LoadTest123!';
const testDriverEmail = __ENV.TEST_DRIVER_EMAIL || 'loadtest-driver@rideflow.io';
const testDriverPassword = __ENV.TEST_DRIVER_PASSWORD || 'LoadTest123!';

// Setup function - runs once before test starts
export function setup() {
  console.log(`Starting smoke test against ${config.baseUrl}`);

  // Verify API is reachable
  const healthCheck = http.get(`${config.baseUrl}/health`);
  if (healthCheck.status !== 200) {
    console.warn(`Health check returned status ${healthCheck.status}`);
  }

  return {
    startTime: new Date().toISOString(),
    baseUrl: config.baseUrl,
  };
}

// Main test function - runs for each VU
export default function (data) {
  // Alternate between rider and driver scenarios based on VU ID
  const isDriver = __VU % 2 === 0;

  if (isDriver) {
    driverSmokeTest();
  } else {
    riderSmokeTest();
  }
}

function riderSmokeTest() {
  let authTokens = null;

  group('Rider Authentication', function () {
    // Login
    authTokens = login(testRiderEmail, testRiderPassword);
    if (!authTokens) {
      console.error('Rider login failed');
      return;
    }
    sleep(randomSleep(500, 1000));

    // Get profile
    const profile = getProfile(authTokens.accessToken);
    if (!profile) {
      console.warn('Failed to get rider profile');
    }
    sleep(randomSleep(300, 700));
  });

  if (!authTokens) return;

  group('Rider - Ride Operations', function () {
    // Get ride estimate
    const estimate = getRideEstimate(
      authTokens.accessToken,
      { lat: 40.7128, lng: -74.006, address: 'Test Pickup' },
      { lat: 40.758, lng: -73.9855, address: 'Test Dropoff' }
    );
    if (!estimate) {
      console.warn('Failed to get ride estimate');
    }
    sleep(randomSleep(500, 1000));

    // Get ride history
    const history = getRideHistory(authTokens.accessToken, 5);
    sleep(randomSleep(300, 700));
  });

  group('Rider - Payment Operations', function () {
    // Get payment methods
    const methods = getPaymentMethods(authTokens.accessToken);
    sleep(randomSleep(300, 700));

    // Check wallet balance
    const wallet = getWalletBalance(authTokens.accessToken);
    sleep(randomSleep(300, 700));
  });

  group('Rider - Token Operations', function () {
    // Refresh token
    const newTokens = refreshToken(authTokens.refreshToken);
    if (newTokens) {
      authTokens = newTokens;
    }
    sleep(randomSleep(300, 500));
  });

  group('Rider - Logout', function () {
    logout(authTokens.accessToken);
  });

  // Think time before next iteration
  sleep(randomSleep(1000, 2000));
}

function driverSmokeTest() {
  let authTokens = null;

  group('Driver Authentication', function () {
    // Login
    authTokens = login(testDriverEmail, testDriverPassword);
    if (!authTokens) {
      console.error('Driver login failed');
      return;
    }
    sleep(randomSleep(500, 1000));

    // Get profile
    const profile = getProfile(authTokens.accessToken);
    sleep(randomSleep(300, 700));
  });

  if (!authTokens) return;

  group('Driver - Availability', function () {
    // Set availability
    setAvailability(authTokens.accessToken, true);
    sleep(randomSleep(500, 1000));
  });

  group('Driver - Location Updates', function () {
    // Send a few location updates
    for (let i = 0; i < 3; i++) {
      updateLocation(authTokens.accessToken, {
        lat: 40.7128 + (Math.random() - 0.5) * 0.01,
        lng: -74.006 + (Math.random() - 0.5) * 0.01,
        heading: Math.random() * 360,
        speed: 20 + Math.random() * 30,
      });
      sleep(randomSleep(1000, 2000));
    }
  });

  group('Driver - Go Offline', function () {
    setAvailability(authTokens.accessToken, false);
    sleep(randomSleep(300, 500));
  });

  group('Driver - Logout', function () {
    logout(authTokens.accessToken);
  });

  // Think time before next iteration
  sleep(randomSleep(1000, 2000));
}

// Teardown function - runs once after test completes
export function teardown(data) {
  console.log(`Smoke test completed. Started at: ${data.startTime}`);
  console.log(`Test environment: ${data.baseUrl}`);
}

// Handle summary data
export function handleSummary(data) {
  const now = new Date().toISOString().replace(/[:.]/g, '-');
  return {
    'stdout': textSummary(data, { indent: ' ', enableColors: true }),
    [`tests/load/results/smoke-${now}.json`]: JSON.stringify(data, null, 2),
  };
}

// Simple text summary for console output
function textSummary(data, options) {
  const checks = data.metrics.checks;
  const httpReqDuration = data.metrics.http_req_duration;
  const httpReqFailed = data.metrics.http_req_failed;

  return `
================================================================================
                           SMOKE TEST SUMMARY
================================================================================

Duration: ${data.state.testRunDurationMs / 1000}s
VUs: ${data.metrics.vus?.values?.value || 'N/A'}
Iterations: ${data.metrics.iterations?.values?.count || 'N/A'}

HTTP Requests:
  Total: ${data.metrics.http_reqs?.values?.count || 0}
  Failed: ${(httpReqFailed?.values?.rate * 100 || 0).toFixed(2)}%

Response Times:
  Avg: ${(httpReqDuration?.values?.avg || 0).toFixed(2)}ms
  P95: ${(httpReqDuration?.values?.['p(95)'] || 0).toFixed(2)}ms
  P99: ${(httpReqDuration?.values?.['p(99)'] || 0).toFixed(2)}ms

Checks:
  Passed: ${checks?.values?.passes || 0}
  Failed: ${checks?.values?.fails || 0}
  Rate: ${((checks?.values?.rate || 0) * 100).toFixed(2)}%

================================================================================
`;
}
