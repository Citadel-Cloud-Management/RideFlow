/**
 * Load Test - Normal traffic simulation
 *
 * Purpose: Verify system performance under expected production load.
 * This test simulates typical user behavior patterns.
 *
 * Configuration:
 * - 100 Virtual Users (VUs)
 * - 10 minute duration
 * - Production-like thresholds
 *
 * Run: k6 run tests/load/scripts/load.js
 */

import { sleep, group } from 'k6';
import http from 'k6/http';
import { SharedArray } from 'k6/data';
import { getConfig, getStandardThresholds, randomSleep, getRandomLocation, getRandomVehicleType } from '../scenarios/helpers.js';
import { login, logout, getProfile, refreshToken } from '../scenarios/auth.js';
import { getRideEstimate, createRide, trackRide, cancelRide, getRideHistory, rateRide } from '../scenarios/rides.js';
import { getPaymentMethods, addPaymentMethod, processPayment, getPaymentHistory } from '../scenarios/payments.js';
import { updateLocation, setAvailability, locationWebSocketScenario, httpLocationUpdateScenario } from '../scenarios/driver.js';

const config = getConfig();

// Test configuration
export const options = {
  stages: [
    { duration: '2m', target: 50 }, // Ramp up to 50 users
    { duration: '2m', target: 100 }, // Ramp up to 100 users
    { duration: '5m', target: 100 }, // Stay at 100 users
    { duration: '1m', target: 0 }, // Ramp down
  ],
  thresholds: {
    // Overall thresholds
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    http_req_failed: ['rate<0.01'], // Less than 1% errors
    http_req_waiting: ['p(95)<400'],

    // Custom metric thresholds
    'auth_success_rate': ['rate>0.95'],
    'ride_booking_success_rate': ['rate>0.90'],
    'payment_success_rate': ['rate>0.99'],
    'ws_connection_success_rate': ['rate>0.90'],

    // Per-endpoint thresholds
    'http_req_duration{name:login}': ['p(95)<300', 'p(99)<500'],
    'http_req_duration{name:token_refresh}': ['p(95)<200', 'p(99)<400'],
    'http_req_duration{name:ride_estimate}': ['p(95)<400', 'p(99)<800'],
    'http_req_duration{name:ride_create}': ['p(95)<500', 'p(99)<1000'],
    'http_req_duration{name:ride_track}': ['p(95)<200', 'p(99)<400'],
    'http_req_duration{name:process_payment}': ['p(95)<600', 'p(99)<1200'],
    'http_req_duration{name:driver_location_update}': ['p(95)<100', 'p(99)<200'],

    // Trend metrics
    'login_duration': ['p(95)<300'],
    'ride_estimate_duration': ['p(95)<400'],
    'ride_create_duration': ['p(95)<500'],
    'payment_duration': ['p(95)<600'],
  },
  tags: {
    testType: 'load',
    environment: __ENV.TEST_ENV || 'staging',
  },
};

// Test data
const testRiderEmail = __ENV.TEST_RIDER_EMAIL || 'loadtest-rider@rideflow.io';
const testRiderPassword = __ENV.TEST_RIDER_PASSWORD || 'LoadTest123!';
const testDriverEmail = __ENV.TEST_DRIVER_EMAIL || 'loadtest-driver@rideflow.io';
const testDriverPassword = __ENV.TEST_DRIVER_PASSWORD || 'LoadTest123!';

// Scenario weights (percentage of VUs)
const SCENARIO_WEIGHTS = {
  riderFullFlow: 40, // 40% of VUs do full ride booking
  riderBrowsing: 20, // 20% just browse and estimate
  driverActive: 30, // 30% simulate active drivers
  paymentOperations: 10, // 10% do payment operations
};

export function setup() {
  console.log(`Starting load test against ${config.baseUrl}`);

  const healthCheck = http.get(`${config.baseUrl}/health`);
  if (healthCheck.status !== 200) {
    console.warn(`Health check returned status ${healthCheck.status}`);
  }

  return {
    startTime: new Date().toISOString(),
    baseUrl: config.baseUrl,
    scenarioWeights: SCENARIO_WEIGHTS,
  };
}

export default function (data) {
  // Determine scenario based on VU ID and weights
  const vuMod = __VU % 100;

  if (vuMod < SCENARIO_WEIGHTS.riderFullFlow) {
    riderFullFlowScenario();
  } else if (vuMod < SCENARIO_WEIGHTS.riderFullFlow + SCENARIO_WEIGHTS.riderBrowsing) {
    riderBrowsingScenario();
  } else if (vuMod < SCENARIO_WEIGHTS.riderFullFlow + SCENARIO_WEIGHTS.riderBrowsing + SCENARIO_WEIGHTS.driverActive) {
    driverActiveScenario();
  } else {
    paymentOperationsScenario();
  }
}

/**
 * Full ride booking flow - estimate, book, track, complete
 */
function riderFullFlowScenario() {
  let authTokens = null;
  let paymentMethodId = null;

  // Login
  group('Rider Full Flow - Authentication', function () {
    authTokens = login(testRiderEmail, testRiderPassword);
    if (!authTokens) {
      console.error('Rider login failed');
      return;
    }
    sleep(randomSleep(500, 1000));
  });

  if (!authTokens) return;

  // Get or create payment method
  group('Rider Full Flow - Payment Setup', function () {
    const methods = getPaymentMethods(authTokens.accessToken);
    if (methods && methods.length > 0) {
      paymentMethodId = methods[0].id || methods[0].paymentMethodId;
    } else {
      const newMethod = addPaymentMethod(authTokens.accessToken);
      if (newMethod) {
        paymentMethodId = newMethod.paymentMethodId;
      }
    }
    sleep(randomSleep(500, 1000));
  });

  if (!paymentMethodId) {
    console.error('No payment method available');
    logout(authTokens.accessToken);
    return;
  }

  // Ride booking flow
  group('Rider Full Flow - Ride Booking', function () {
    const pickup = getRandomLocation('pickup');
    const dropoff = getRandomLocation('dropoff');

    // Get estimate
    const estimate = getRideEstimate(authTokens.accessToken, pickup, dropoff);
    if (!estimate) {
      console.error('Failed to get ride estimate');
      return;
    }
    sleep(randomSleep(2000, 4000)); // User reviews options

    // Create ride
    const ride = createRide(authTokens.accessToken, {
      estimateId: estimate.estimateId,
      pickup: pickup,
      dropoff: dropoff,
      vehicleType: getRandomVehicleType(),
      paymentMethodId: paymentMethodId,
    });

    if (!ride) {
      console.error('Failed to create ride');
      return;
    }

    // Track ride (multiple checks)
    for (let i = 0; i < 5; i++) {
      sleep(randomSleep(3000, 6000));
      const status = trackRide(authTokens.accessToken, ride.rideId);
      if (status && (status.status === 'completed' || status.status === 'cancelled')) {
        break;
      }
    }

    // Randomly cancel some rides (10% cancellation rate)
    if (Math.random() < 0.1) {
      cancelRide(authTokens.accessToken, ride.rideId, 'Load test - random cancel');
    } else {
      // Rate the ride
      sleep(randomSleep(1000, 2000));
      rateRide(authTokens.accessToken, ride.rideId, Math.floor(Math.random() * 2) + 4, 'Load test ride');
    }
  });

  // Logout
  group('Rider Full Flow - Cleanup', function () {
    sleep(randomSleep(500, 1000));
    logout(authTokens.accessToken);
  });

  // Think time before next iteration
  sleep(randomSleep(5000, 10000));
}

/**
 * Rider browsing scenario - estimate but don't book
 */
function riderBrowsingScenario() {
  let authTokens = null;

  group('Rider Browsing - Authentication', function () {
    authTokens = login(testRiderEmail, testRiderPassword);
    if (!authTokens) return;
    sleep(randomSleep(500, 1000));
  });

  if (!authTokens) return;

  group('Rider Browsing - Explore', function () {
    // Get profile
    getProfile(authTokens.accessToken);
    sleep(randomSleep(1000, 2000));

    // Check multiple estimates
    for (let i = 0; i < 3; i++) {
      const pickup = getRandomLocation('pickup');
      const dropoff = getRandomLocation('dropoff');
      getRideEstimate(authTokens.accessToken, pickup, dropoff);
      sleep(randomSleep(2000, 4000)); // User considers options
    }

    // Check ride history
    getRideHistory(authTokens.accessToken, 10);
    sleep(randomSleep(1000, 2000));

    // Check payment methods
    getPaymentMethods(authTokens.accessToken);
    sleep(randomSleep(500, 1000));
  });

  group('Rider Browsing - Logout', function () {
    logout(authTokens.accessToken);
  });

  sleep(randomSleep(3000, 6000));
}

/**
 * Active driver scenario - availability and location updates
 */
function driverActiveScenario() {
  let authTokens = null;

  group('Driver Active - Authentication', function () {
    authTokens = login(testDriverEmail, testDriverPassword);
    if (!authTokens) return;
    sleep(randomSleep(500, 1000));
  });

  if (!authTokens) return;

  group('Driver Active - Go Online', function () {
    setAvailability(authTokens.accessToken, true);
    sleep(randomSleep(500, 1000));
  });

  group('Driver Active - Location Updates', function () {
    // Use HTTP-based location updates for compatibility
    httpLocationUpdateScenario(authTokens.accessToken, 15);
  });

  group('Driver Active - Go Offline', function () {
    setAvailability(authTokens.accessToken, false);
    sleep(randomSleep(500, 1000));
  });

  group('Driver Active - Logout', function () {
    logout(authTokens.accessToken);
  });

  sleep(randomSleep(2000, 5000));
}

/**
 * Payment operations scenario
 */
function paymentOperationsScenario() {
  let authTokens = null;

  group('Payment Ops - Authentication', function () {
    authTokens = login(testRiderEmail, testRiderPassword);
    if (!authTokens) return;
    sleep(randomSleep(500, 1000));
  });

  if (!authTokens) return;

  group('Payment Ops - Methods Management', function () {
    // Get existing payment methods
    let methods = getPaymentMethods(authTokens.accessToken);
    sleep(randomSleep(500, 1000));

    // Add a new payment method (if not too many)
    if (!methods || methods.length < 3) {
      addPaymentMethod(authTokens.accessToken);
      sleep(randomSleep(500, 1000));
    }

    // Check wallet
    getWalletBalance(authTokens.accessToken);
    sleep(randomSleep(500, 1000));
  });

  group('Payment Ops - History', function () {
    // Get payment history
    getPaymentHistory(authTokens.accessToken, 20);
    sleep(randomSleep(1000, 2000));
  });

  group('Payment Ops - Logout', function () {
    logout(authTokens.accessToken);
  });

  sleep(randomSleep(3000, 6000));
}

export function teardown(data) {
  console.log(`Load test completed. Started at: ${data.startTime}`);
  console.log(`Test environment: ${data.baseUrl}`);
}

export function handleSummary(data) {
  const now = new Date().toISOString().replace(/[:.]/g, '-');
  return {
    'stdout': textSummary(data),
    [`tests/load/results/load-${now}.json`]: JSON.stringify(data, null, 2),
  };
}

function textSummary(data) {
  const metrics = data.metrics;
  const httpDuration = metrics.http_req_duration?.values;
  const httpFailed = metrics.http_req_failed?.values;
  const checks = metrics.checks?.values;

  return `
================================================================================
                           LOAD TEST SUMMARY
================================================================================

Duration: ${(data.state.testRunDurationMs / 1000 / 60).toFixed(2)} minutes
Max VUs: ${metrics.vus_max?.values?.value || 'N/A'}
Total Iterations: ${metrics.iterations?.values?.count || 'N/A'}

HTTP Requests:
  Total Requests: ${metrics.http_reqs?.values?.count || 0}
  Failed Rate: ${((httpFailed?.rate || 0) * 100).toFixed(3)}%
  Request Rate: ${(metrics.http_reqs?.values?.rate || 0).toFixed(2)}/s

Response Times:
  Average: ${(httpDuration?.avg || 0).toFixed(2)}ms
  Median: ${(httpDuration?.med || 0).toFixed(2)}ms
  P90: ${(httpDuration?.['p(90)'] || 0).toFixed(2)}ms
  P95: ${(httpDuration?.['p(95)'] || 0).toFixed(2)}ms
  P99: ${(httpDuration?.['p(99)'] || 0).toFixed(2)}ms
  Max: ${(httpDuration?.max || 0).toFixed(2)}ms

Checks:
  Passed: ${checks?.passes || 0}
  Failed: ${checks?.fails || 0}
  Success Rate: ${((checks?.rate || 0) * 100).toFixed(2)}%

Custom Metrics:
  Auth Success Rate: ${((metrics.auth_success_rate?.values?.rate || 0) * 100).toFixed(2)}%
  Ride Booking Rate: ${((metrics.ride_booking_success_rate?.values?.rate || 0) * 100).toFixed(2)}%
  Payment Success Rate: ${((metrics.payment_success_rate?.values?.rate || 0) * 100).toFixed(2)}%

Rides:
  Total Booked: ${metrics.total_rides_booked?.values?.count || 0}

Payments:
  Total Processed: ${metrics.total_payments_processed?.values?.count || 0}

Location Updates:
  Total Updates: ${metrics.total_location_updates?.values?.count || 0}

================================================================================
`;
}

function getWalletBalance(accessToken) {
  const response = http.get(`${config.baseUrl}/api/v1/payments/wallet`, {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${accessToken}`,
    },
    tags: { name: 'get_wallet' },
  });
  return response.status === 200;
}
