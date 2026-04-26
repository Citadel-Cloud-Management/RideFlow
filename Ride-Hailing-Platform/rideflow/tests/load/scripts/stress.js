/**
 * Stress Test - Find breaking point
 *
 * Purpose: Identify the system's breaking point and maximum capacity.
 * This test gradually increases load to find where performance degrades.
 *
 * Configuration:
 * - Ramping from 0 to 500 VUs
 * - Multiple stages with increasing load
 * - Relaxed thresholds to observe behavior under stress
 *
 * Run: k6 run tests/load/scripts/stress.js
 */

import { sleep, group } from 'k6';
import http from 'k6/http';
import { Rate, Trend, Counter } from 'k6/metrics';
import { getConfig, getStandardThresholds, randomSleep, getRandomLocation, getRandomVehicleType } from '../scenarios/helpers.js';
import { login, logout, getProfile, refreshToken } from '../scenarios/auth.js';
import { getRideEstimate, createRide, trackRide, getRideHistory } from '../scenarios/rides.js';
import { getPaymentMethods, processPayment } from '../scenarios/payments.js';
import { updateLocation, setAvailability } from '../scenarios/driver.js';

const config = getConfig();

// Custom metrics for stress test analysis
const stressBreakpointVUs = new Counter('stress_breakpoint_vus');
const responseTimeUnderStress = new Trend('response_time_under_stress');
const errorRateByStage = new Rate('error_rate_by_stage');

// Test configuration with ramping stages
export const options = {
  stages: [
    // Warm-up
    { duration: '2m', target: 100 },
    // Hold at baseline
    { duration: '3m', target: 100 },
    // Ramp to moderate load
    { duration: '2m', target: 200 },
    // Hold at moderate
    { duration: '3m', target: 200 },
    // Ramp to high load
    { duration: '2m', target: 300 },
    // Hold at high
    { duration: '3m', target: 300 },
    // Ramp to stress load
    { duration: '2m', target: 400 },
    // Hold at stress
    { duration: '3m', target: 400 },
    // Push to maximum
    { duration: '2m', target: 500 },
    // Hold at maximum
    { duration: '5m', target: 500 },
    // Recovery - ramp down
    { duration: '3m', target: 100 },
    // Verify recovery
    { duration: '2m', target: 100 },
    // Cool down
    { duration: '2m', target: 0 },
  ],
  thresholds: {
    // Relaxed thresholds for stress test - we want to observe behavior
    http_req_duration: ['p(95)<800', 'p(99)<2000'],
    http_req_failed: ['rate<0.05'], // Allow up to 5% errors under stress
    http_req_waiting: ['p(95)<700'],

    // Custom metric thresholds
    'auth_success_rate': ['rate>0.85'],
    'ride_booking_success_rate': ['rate>0.80'],
    'payment_success_rate': ['rate>0.95'],

    // Per-endpoint (relaxed for stress)
    'http_req_duration{name:login}': ['p(95)<500'],
    'http_req_duration{name:ride_estimate}': ['p(95)<700'],
    'http_req_duration{name:ride_create}': ['p(95)<1000'],
    'http_req_duration{name:process_payment}': ['p(95)<1200'],
    'http_req_duration{name:driver_location_update}': ['p(95)<300'],
  },
  tags: {
    testType: 'stress',
    environment: __ENV.TEST_ENV || 'staging',
  },
  // Batch requests to reduce connection overhead
  batch: 20,
  batchPerHost: 10,
};

// Test data
const testRiderEmail = __ENV.TEST_RIDER_EMAIL || 'loadtest-rider@rideflow.io';
const testRiderPassword = __ENV.TEST_RIDER_PASSWORD || 'LoadTest123!';
const testDriverEmail = __ENV.TEST_DRIVER_EMAIL || 'loadtest-driver@rideflow.io';
const testDriverPassword = __ENV.TEST_DRIVER_PASSWORD || 'LoadTest123!';

// Track current stage for analysis
let currentStage = 0;
const stageVUTargets = [100, 100, 200, 200, 300, 300, 400, 400, 500, 500, 100, 100, 0];

export function setup() {
  console.log(`Starting stress test against ${config.baseUrl}`);
  console.log('Stages: 0-100-200-300-400-500 VUs with holds and recovery');

  const healthCheck = http.get(`${config.baseUrl}/health`);
  if (healthCheck.status !== 200) {
    console.warn(`Health check returned status ${healthCheck.status}`);
  }

  return {
    startTime: new Date().toISOString(),
    baseUrl: config.baseUrl,
    stageTargets: stageVUTargets,
  };
}

export default function (data) {
  // Mix of scenarios weighted toward high-throughput operations
  const scenario = Math.random();

  if (scenario < 0.35) {
    // 35% - Quick authentication flow
    quickAuthScenario();
  } else if (scenario < 0.60) {
    // 25% - Ride estimate (read-heavy)
    rideEstimateScenario();
  } else if (scenario < 0.80) {
    // 20% - Full ride booking
    fullRideBookingScenario();
  } else if (scenario < 0.95) {
    // 15% - Driver location updates (write-heavy)
    driverLocationScenario();
  } else {
    // 5% - Payment operations
    paymentScenario();
  }
}

/**
 * Quick authentication - login, check profile, logout
 */
function quickAuthScenario() {
  const startTime = Date.now();

  group('Stress - Quick Auth', function () {
    const authTokens = login(testRiderEmail, testRiderPassword);
    if (!authTokens) {
      errorRateByStage.add(true);
      return;
    }

    responseTimeUnderStress.add(Date.now() - startTime);
    sleep(randomSleep(200, 500));

    getProfile(authTokens.accessToken);
    sleep(randomSleep(200, 500));

    // Refresh token
    const newTokens = refreshToken(authTokens.refreshToken);
    sleep(randomSleep(200, 500));

    logout(newTokens?.accessToken || authTokens.accessToken);
    errorRateByStage.add(false);
  });

  sleep(randomSleep(500, 1500));
}

/**
 * Ride estimate scenario - read-heavy
 */
function rideEstimateScenario() {
  group('Stress - Ride Estimate', function () {
    const authTokens = login(testRiderEmail, testRiderPassword);
    if (!authTokens) {
      errorRateByStage.add(true);
      return;
    }

    sleep(randomSleep(200, 500));

    // Multiple estimate requests
    for (let i = 0; i < 3; i++) {
      const pickup = getRandomLocation('pickup');
      const dropoff = getRandomLocation('dropoff');

      const startTime = Date.now();
      const estimate = getRideEstimate(authTokens.accessToken, pickup, dropoff);
      responseTimeUnderStress.add(Date.now() - startTime);

      if (!estimate) {
        errorRateByStage.add(true);
      } else {
        errorRateByStage.add(false);
      }

      sleep(randomSleep(500, 1000));
    }

    logout(authTokens.accessToken);
  });

  sleep(randomSleep(500, 1500));
}

/**
 * Full ride booking scenario
 */
function fullRideBookingScenario() {
  group('Stress - Full Ride Booking', function () {
    const authTokens = login(testRiderEmail, testRiderPassword);
    if (!authTokens) {
      errorRateByStage.add(true);
      return;
    }

    sleep(randomSleep(200, 500));

    // Get payment method
    const methods = getPaymentMethods(authTokens.accessToken);
    const paymentMethodId = methods && methods.length > 0 ? (methods[0].id || methods[0].paymentMethodId) : null;

    if (!paymentMethodId) {
      console.warn('No payment method available for stress test');
      logout(authTokens.accessToken);
      return;
    }

    const pickup = getRandomLocation('pickup');
    const dropoff = getRandomLocation('dropoff');

    // Estimate
    const estimate = getRideEstimate(authTokens.accessToken, pickup, dropoff);
    if (!estimate) {
      errorRateByStage.add(true);
      logout(authTokens.accessToken);
      return;
    }

    sleep(randomSleep(500, 1000));

    // Create ride
    const createStart = Date.now();
    const ride = createRide(authTokens.accessToken, {
      estimateId: estimate.estimateId,
      pickup: pickup,
      dropoff: dropoff,
      vehicleType: getRandomVehicleType(),
      paymentMethodId: paymentMethodId,
    });
    responseTimeUnderStress.add(Date.now() - createStart);

    if (!ride) {
      errorRateByStage.add(true);
      logout(authTokens.accessToken);
      return;
    }

    errorRateByStage.add(false);

    // Quick track
    sleep(randomSleep(1000, 2000));
    trackRide(authTokens.accessToken, ride.rideId);

    logout(authTokens.accessToken);
  });

  sleep(randomSleep(1000, 2000));
}

/**
 * Driver location updates - write-heavy
 */
function driverLocationScenario() {
  group('Stress - Driver Location', function () {
    const authTokens = login(testDriverEmail, testDriverPassword);
    if (!authTokens) {
      errorRateByStage.add(true);
      return;
    }

    // Set available
    setAvailability(authTokens.accessToken, true);
    sleep(randomSleep(200, 500));

    // Multiple location updates
    let currentLat = 40.7128;
    let currentLng = -74.006;

    for (let i = 0; i < 10; i++) {
      currentLat += (Math.random() - 0.5) * 0.001;
      currentLng += (Math.random() - 0.5) * 0.001;

      const startTime = Date.now();
      const success = updateLocation(authTokens.accessToken, {
        lat: currentLat,
        lng: currentLng,
        heading: Math.random() * 360,
        speed: 20 + Math.random() * 40,
      });
      responseTimeUnderStress.add(Date.now() - startTime);
      errorRateByStage.add(!success);

      sleep(randomSleep(500, 1000));
    }

    setAvailability(authTokens.accessToken, false);
    logout(authTokens.accessToken);
  });

  sleep(randomSleep(500, 1000));
}

/**
 * Payment scenario
 */
function paymentScenario() {
  group('Stress - Payment', function () {
    const authTokens = login(testRiderEmail, testRiderPassword);
    if (!authTokens) {
      errorRateByStage.add(true);
      return;
    }

    sleep(randomSleep(200, 500));

    // Get payment methods
    const methods = getPaymentMethods(authTokens.accessToken);
    sleep(randomSleep(300, 700));

    // Get payment history
    getPaymentHistory(authTokens.accessToken, 10);
    errorRateByStage.add(false);

    logout(authTokens.accessToken);
  });

  sleep(randomSleep(1000, 2000));
}

function getPaymentHistory(accessToken, limit) {
  const response = http.get(`${config.baseUrl}/api/v1/payments/history?limit=${limit}`, {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${accessToken}`,
    },
    tags: { name: 'get_payment_history' },
  });
  return response.status === 200;
}

export function teardown(data) {
  console.log(`Stress test completed. Started at: ${data.startTime}`);
  console.log('Review results to identify breaking points and recovery behavior.');
}

export function handleSummary(data) {
  const now = new Date().toISOString().replace(/[:.]/g, '-');

  // Analyze for breaking points
  const analysis = analyzeStressResults(data);

  return {
    'stdout': stressSummary(data, analysis),
    [`tests/load/results/stress-${now}.json`]: JSON.stringify(data, null, 2),
    [`tests/load/results/stress-analysis-${now}.json`]: JSON.stringify(analysis, null, 2),
  };
}

function analyzeStressResults(data) {
  const metrics = data.metrics;

  return {
    maxVUs: metrics.vus_max?.values?.value || 0,
    totalRequests: metrics.http_reqs?.values?.count || 0,
    overallErrorRate: metrics.http_req_failed?.values?.rate || 0,
    p95ResponseTime: metrics.http_req_duration?.values?.['p(95)'] || 0,
    p99ResponseTime: metrics.http_req_duration?.values?.['p(99)'] || 0,
    maxResponseTime: metrics.http_req_duration?.values?.max || 0,
    recommendations: generateRecommendations(metrics),
  };
}

function generateRecommendations(metrics) {
  const recommendations = [];
  const errorRate = metrics.http_req_failed?.values?.rate || 0;
  const p95 = metrics.http_req_duration?.values?.['p(95)'] || 0;
  const p99 = metrics.http_req_duration?.values?.['p(99)'] || 0;

  if (errorRate > 0.05) {
    recommendations.push('High error rate detected. Consider scaling horizontally or optimizing database queries.');
  }
  if (p95 > 800) {
    recommendations.push('P95 latency exceeds target. Review slow endpoints and add caching.');
  }
  if (p99 > 2000) {
    recommendations.push('P99 latency is very high. Investigate outliers and add circuit breakers.');
  }
  if (errorRate < 0.01 && p95 < 500) {
    recommendations.push('System handled stress well. Consider testing with higher load.');
  }

  return recommendations;
}

function stressSummary(data, analysis) {
  const metrics = data.metrics;

  return `
================================================================================
                          STRESS TEST SUMMARY
================================================================================

Test Duration: ${(data.state.testRunDurationMs / 1000 / 60).toFixed(2)} minutes
Max VUs Reached: ${analysis.maxVUs}
Total Requests: ${analysis.totalRequests.toLocaleString()}
Request Rate: ${(metrics.http_reqs?.values?.rate || 0).toFixed(2)}/s

Error Analysis:
  Overall Error Rate: ${(analysis.overallErrorRate * 100).toFixed(3)}%
  Errors Under Stress: ${((metrics.error_rate_by_stage?.values?.rate || 0) * 100).toFixed(2)}%

Response Time Analysis:
  Average: ${(metrics.http_req_duration?.values?.avg || 0).toFixed(2)}ms
  Median: ${(metrics.http_req_duration?.values?.med || 0).toFixed(2)}ms
  P90: ${(metrics.http_req_duration?.values?.['p(90)'] || 0).toFixed(2)}ms
  P95: ${analysis.p95ResponseTime.toFixed(2)}ms
  P99: ${analysis.p99ResponseTime.toFixed(2)}ms
  Max: ${analysis.maxResponseTime.toFixed(2)}ms

Response Time Under Stress:
  Average: ${(metrics.response_time_under_stress?.values?.avg || 0).toFixed(2)}ms
  P95: ${(metrics.response_time_under_stress?.values?.['p(95)'] || 0).toFixed(2)}ms

Service-Specific Metrics:
  Auth Success Rate: ${((metrics.auth_success_rate?.values?.rate || 0) * 100).toFixed(2)}%
  Ride Booking Success: ${((metrics.ride_booking_success_rate?.values?.rate || 0) * 100).toFixed(2)}%
  Payment Success Rate: ${((metrics.payment_success_rate?.values?.rate || 0) * 100).toFixed(2)}%

Recommendations:
${analysis.recommendations.map(r => `  - ${r}`).join('\n') || '  - No specific recommendations'}

================================================================================
`;
}
