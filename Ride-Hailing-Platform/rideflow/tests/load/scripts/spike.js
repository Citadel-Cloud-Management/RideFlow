/**
 * Spike Test - Sudden traffic surge simulation
 *
 * Purpose: Test system behavior under sudden, extreme load spikes.
 * This simulates scenarios like flash sales, viral events, or DDoS attacks.
 *
 * Configuration:
 * - Sudden spike to 1000 VUs
 * - Multiple spike cycles
 * - Focus on recovery behavior
 *
 * Run: k6 run tests/load/scripts/spike.js
 */

import { sleep, group } from 'k6';
import http from 'k6/http';
import { Rate, Trend, Counter, Gauge } from 'k6/metrics';
import { getConfig, randomSleep, getRandomLocation, getRandomVehicleType } from '../scenarios/helpers.js';
import { login, logout, refreshToken } from '../scenarios/auth.js';
import { getRideEstimate, createRide, trackRide } from '../scenarios/rides.js';
import { getPaymentMethods } from '../scenarios/payments.js';
import { updateLocation, setAvailability } from '../scenarios/driver.js';

const config = getConfig();

// Custom metrics for spike analysis
const spikeRecoveryTime = new Trend('spike_recovery_time');
const requestsDuringSpike = new Counter('requests_during_spike');
const errorsDuringSpike = new Counter('errors_during_spike');
const errorsAfterSpike = new Counter('errors_after_spike');
const currentVUGauge = new Gauge('current_vu_gauge');
const responseTimeDuringSpike = new Trend('response_time_during_spike');
const responseTimeAfterSpike = new Trend('response_time_after_spike');

// Test configuration with spike pattern
export const options = {
  stages: [
    // Baseline - establish normal performance
    { duration: '30s', target: 100 },
    { duration: '1m', target: 100 },

    // SPIKE 1 - Sudden surge to 1000 VUs
    { duration: '10s', target: 1000 },
    { duration: '3m', target: 1000 },

    // Recovery 1 - Back to baseline
    { duration: '10s', target: 100 },
    { duration: '2m', target: 100 },

    // SPIKE 2 - Second spike (test repeated spike handling)
    { duration: '10s', target: 1000 },
    { duration: '3m', target: 1000 },

    // Recovery 2
    { duration: '10s', target: 100 },
    { duration: '2m', target: 100 },

    // SPIKE 3 - Final spike with gradual recovery
    { duration: '10s', target: 1000 },
    { duration: '2m', target: 1000 },

    // Gradual recovery to observe behavior
    { duration: '30s', target: 500 },
    { duration: '30s', target: 250 },
    { duration: '30s', target: 100 },
    { duration: '1m', target: 100 },

    // Cool down
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    // Very relaxed thresholds - we expect degradation during spikes
    http_req_duration: ['p(95)<1500', 'p(99)<3000'],
    http_req_failed: ['rate<0.10'], // Allow up to 10% errors during spikes
    http_req_waiting: ['p(95)<1200'],

    // Recovery thresholds
    'http_req_duration{phase:recovery}': ['p(95)<600'],
    'http_req_failed{phase:recovery}': ['rate<0.02'],

    // Custom metrics
    'auth_success_rate': ['rate>0.70'], // Lower expectations during spikes
    'ride_booking_success_rate': ['rate>0.60'],
    'payment_success_rate': ['rate>0.90'],

    // Spike-specific
    'response_time_during_spike': ['p(95)<2000'],
    'response_time_after_spike': ['p(95)<800'],
  },
  tags: {
    testType: 'spike',
    environment: __ENV.TEST_ENV || 'staging',
  },
  // Aggressive batching for spike handling
  batch: 50,
  batchPerHost: 20,
};

// Test data
const testRiderEmail = __ENV.TEST_RIDER_EMAIL || 'loadtest-rider@rideflow.io';
const testRiderPassword = __ENV.TEST_RIDER_PASSWORD || 'LoadTest123!';
const testDriverEmail = __ENV.TEST_DRIVER_EMAIL || 'loadtest-driver@rideflow.io';
const testDriverPassword = __ENV.TEST_DRIVER_PASSWORD || 'LoadTest123!';

// Phase tracking
const SPIKE_VU_THRESHOLD = 500;

export function setup() {
  console.log(`Starting spike test against ${config.baseUrl}`);
  console.log('Pattern: 100 -> 1000 -> 100 (repeated 3x with recovery periods)');

  const healthCheck = http.get(`${config.baseUrl}/health`);
  if (healthCheck.status !== 200) {
    console.warn(`Health check returned status ${healthCheck.status}`);
  }

  return {
    startTime: new Date().toISOString(),
    baseUrl: config.baseUrl,
    spikeThreshold: SPIKE_VU_THRESHOLD,
  };
}

export default function (data) {
  // Track current VU count
  currentVUGauge.add(__VU);

  // Determine if we're in a spike phase based on VU count
  const isSpike = __VU > SPIKE_VU_THRESHOLD;
  const phase = isSpike ? 'spike' : 'recovery';

  // Select scenario based on phase and randomness
  const scenario = Math.random();

  if (isSpike) {
    // During spikes, use lighter scenarios
    if (scenario < 0.50) {
      lightweightAuthScenario(phase);
    } else if (scenario < 0.80) {
      estimateOnlyScenario(phase);
    } else {
      quickLocationUpdateScenario(phase);
    }
  } else {
    // During recovery, use normal scenarios
    if (scenario < 0.40) {
      fullAuthScenario(phase);
    } else if (scenario < 0.70) {
      rideFlowScenario(phase);
    } else {
      driverSessionScenario(phase);
    }
  }
}

/**
 * Lightweight auth - minimal operations
 */
function lightweightAuthScenario(phase) {
  const tags = { phase: phase };

  group('Spike - Lightweight Auth', function () {
    const startTime = Date.now();

    const authTokens = login(testRiderEmail, testRiderPassword);
    const duration = Date.now() - startTime;

    if (phase === 'spike') {
      requestsDuringSpike.add(1);
      responseTimeDuringSpike.add(duration);
      if (!authTokens) errorsDuringSpike.add(1);
    } else {
      responseTimeAfterSpike.add(duration);
      if (!authTokens) errorsAfterSpike.add(1);
    }

    if (authTokens) {
      sleep(randomSleep(100, 300));
      logout(authTokens.accessToken);
    }
  });

  sleep(randomSleep(200, 500));
}

/**
 * Full auth scenario with profile check
 */
function fullAuthScenario(phase) {
  const tags = { phase: phase };

  group('Recovery - Full Auth', function () {
    const startTime = Date.now();

    const authTokens = login(testRiderEmail, testRiderPassword);
    responseTimeAfterSpike.add(Date.now() - startTime);

    if (!authTokens) {
      errorsAfterSpike.add(1);
      return;
    }

    sleep(randomSleep(300, 700));

    // Get profile
    const profileResponse = http.get(`${config.baseUrl}/api/v1/auth/me`, {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authTokens.accessToken}`,
      },
      tags: { name: 'get_profile', phase: phase },
    });

    sleep(randomSleep(300, 700));

    // Token refresh
    refreshToken(authTokens.refreshToken);
    sleep(randomSleep(200, 500));

    logout(authTokens.accessToken);
  });

  sleep(randomSleep(500, 1000));
}

/**
 * Estimate only - read-only, cacheable
 */
function estimateOnlyScenario(phase) {
  group('Spike - Estimate Only', function () {
    const authTokens = login(testRiderEmail, testRiderPassword);

    if (!authTokens) {
      if (phase === 'spike') {
        errorsDuringSpike.add(1);
        requestsDuringSpike.add(1);
      }
      return;
    }

    sleep(randomSleep(100, 200));

    const pickup = getRandomLocation('pickup');
    const dropoff = getRandomLocation('dropoff');

    const startTime = Date.now();
    const estimate = getRideEstimate(authTokens.accessToken, pickup, dropoff);
    const duration = Date.now() - startTime;

    if (phase === 'spike') {
      requestsDuringSpike.add(1);
      responseTimeDuringSpike.add(duration);
      if (!estimate) errorsDuringSpike.add(1);
    } else {
      responseTimeAfterSpike.add(duration);
      if (!estimate) errorsAfterSpike.add(1);
    }

    sleep(randomSleep(100, 200));
    logout(authTokens.accessToken);
  });

  sleep(randomSleep(200, 500));
}

/**
 * Quick location update
 */
function quickLocationUpdateScenario(phase) {
  group('Spike - Quick Location', function () {
    const authTokens = login(testDriverEmail, testDriverPassword);

    if (!authTokens) {
      if (phase === 'spike') errorsDuringSpike.add(1);
      return;
    }

    const startTime = Date.now();
    const success = updateLocation(authTokens.accessToken, {
      lat: 40.7128 + (Math.random() - 0.5) * 0.01,
      lng: -74.006 + (Math.random() - 0.5) * 0.01,
      heading: Math.random() * 360,
      speed: 20 + Math.random() * 40,
    });
    const duration = Date.now() - startTime;

    if (phase === 'spike') {
      requestsDuringSpike.add(1);
      responseTimeDuringSpike.add(duration);
      if (!success) errorsDuringSpike.add(1);
    }

    logout(authTokens.accessToken);
  });

  sleep(randomSleep(200, 400));
}

/**
 * Full ride flow for recovery phase
 */
function rideFlowScenario(phase) {
  group('Recovery - Ride Flow', function () {
    const authTokens = login(testRiderEmail, testRiderPassword);
    if (!authTokens) {
      errorsAfterSpike.add(1);
      return;
    }

    sleep(randomSleep(300, 700));

    // Get payment method
    const methods = getPaymentMethods(authTokens.accessToken);
    const paymentMethodId = methods && methods.length > 0 ? (methods[0].id || methods[0].paymentMethodId) : null;

    if (!paymentMethodId) {
      logout(authTokens.accessToken);
      return;
    }

    const pickup = getRandomLocation('pickup');
    const dropoff = getRandomLocation('dropoff');

    // Estimate
    const startTime = Date.now();
    const estimate = getRideEstimate(authTokens.accessToken, pickup, dropoff);
    responseTimeAfterSpike.add(Date.now() - startTime);

    if (!estimate) {
      errorsAfterSpike.add(1);
      logout(authTokens.accessToken);
      return;
    }

    sleep(randomSleep(500, 1000));

    // Create ride
    const rideStart = Date.now();
    const ride = createRide(authTokens.accessToken, {
      estimateId: estimate.estimateId,
      pickup: pickup,
      dropoff: dropoff,
      vehicleType: getRandomVehicleType(),
      paymentMethodId: paymentMethodId,
    });
    responseTimeAfterSpike.add(Date.now() - rideStart);

    if (!ride) {
      errorsAfterSpike.add(1);
    } else {
      sleep(randomSleep(1000, 2000));
      trackRide(authTokens.accessToken, ride.rideId);
    }

    logout(authTokens.accessToken);
  });

  sleep(randomSleep(1000, 2000));
}

/**
 * Driver session for recovery phase
 */
function driverSessionScenario(phase) {
  group('Recovery - Driver Session', function () {
    const authTokens = login(testDriverEmail, testDriverPassword);
    if (!authTokens) {
      errorsAfterSpike.add(1);
      return;
    }

    setAvailability(authTokens.accessToken, true);
    sleep(randomSleep(300, 700));

    // Multiple location updates
    let currentLat = 40.7128;
    let currentLng = -74.006;

    for (let i = 0; i < 5; i++) {
      currentLat += (Math.random() - 0.5) * 0.001;
      currentLng += (Math.random() - 0.5) * 0.001;

      const startTime = Date.now();
      updateLocation(authTokens.accessToken, {
        lat: currentLat,
        lng: currentLng,
        heading: Math.random() * 360,
        speed: 20 + Math.random() * 40,
      });
      responseTimeAfterSpike.add(Date.now() - startTime);

      sleep(randomSleep(1000, 2000));
    }

    setAvailability(authTokens.accessToken, false);
    logout(authTokens.accessToken);
  });

  sleep(randomSleep(500, 1000));
}

export function teardown(data) {
  console.log(`Spike test completed. Started at: ${data.startTime}`);
  console.log('Review spike recovery metrics in the results.');
}

export function handleSummary(data) {
  const now = new Date().toISOString().replace(/[:.]/g, '-');
  const analysis = analyzeSpikeResults(data);

  return {
    'stdout': spikeSummary(data, analysis),
    [`tests/load/results/spike-${now}.json`]: JSON.stringify(data, null, 2),
    [`tests/load/results/spike-analysis-${now}.json`]: JSON.stringify(analysis, null, 2),
  };
}

function analyzeSpikeResults(data) {
  const metrics = data.metrics;

  const spikeErrors = metrics.errors_during_spike?.values?.count || 0;
  const spikeRequests = metrics.requests_during_spike?.values?.count || 1;
  const afterErrors = metrics.errors_after_spike?.values?.count || 0;

  return {
    maxVUs: metrics.vus_max?.values?.value || 0,
    totalRequests: metrics.http_reqs?.values?.count || 0,

    spikeMetrics: {
      requests: spikeRequests,
      errors: spikeErrors,
      errorRate: (spikeErrors / spikeRequests) * 100,
      avgResponseTime: metrics.response_time_during_spike?.values?.avg || 0,
      p95ResponseTime: metrics.response_time_during_spike?.values?.['p(95)'] || 0,
    },

    recoveryMetrics: {
      errors: afterErrors,
      avgResponseTime: metrics.response_time_after_spike?.values?.avg || 0,
      p95ResponseTime: metrics.response_time_after_spike?.values?.['p(95)'] || 0,
    },

    overallErrorRate: metrics.http_req_failed?.values?.rate || 0,
    resilience: calculateResilienceScore(metrics),
  };
}

function calculateResilienceScore(metrics) {
  // Score from 0-100 based on:
  // - Error rate during spike (40%)
  // - Recovery time (30%)
  // - Post-spike error rate (30%)

  const spikeErrorRate = (metrics.errors_during_spike?.values?.count || 0) /
    Math.max(metrics.requests_during_spike?.values?.count || 1, 1);
  const postSpikeErrorRate = (metrics.errors_after_spike?.values?.count || 0) /
    Math.max(metrics.http_reqs?.values?.count || 1, 1);

  const spikeScore = Math.max(0, 40 - (spikeErrorRate * 400));
  const recoveryP95 = metrics.response_time_after_spike?.values?.['p(95)'] || 500;
  const recoveryScore = Math.max(0, 30 - ((recoveryP95 - 500) / 50));
  const postScore = Math.max(0, 30 - (postSpikeErrorRate * 300));

  return Math.round(spikeScore + recoveryScore + postScore);
}

function spikeSummary(data, analysis) {
  const metrics = data.metrics;

  return `
================================================================================
                           SPIKE TEST SUMMARY
================================================================================

Test Duration: ${(data.state.testRunDurationMs / 1000 / 60).toFixed(2)} minutes
Max VUs: ${analysis.maxVUs}
Total Requests: ${analysis.totalRequests.toLocaleString()}

SPIKE PHASE METRICS (VUs > 500):
  Requests: ${analysis.spikeMetrics.requests.toLocaleString()}
  Errors: ${analysis.spikeMetrics.errors}
  Error Rate: ${analysis.spikeMetrics.errorRate.toFixed(2)}%
  Avg Response Time: ${analysis.spikeMetrics.avgResponseTime.toFixed(2)}ms
  P95 Response Time: ${analysis.spikeMetrics.p95ResponseTime.toFixed(2)}ms

RECOVERY PHASE METRICS:
  Errors: ${analysis.recoveryMetrics.errors}
  Avg Response Time: ${analysis.recoveryMetrics.avgResponseTime.toFixed(2)}ms
  P95 Response Time: ${analysis.recoveryMetrics.p95ResponseTime.toFixed(2)}ms

Overall Error Rate: ${(analysis.overallErrorRate * 100).toFixed(3)}%

Service Availability:
  Auth Success: ${((metrics.auth_success_rate?.values?.rate || 0) * 100).toFixed(2)}%
  Ride Booking: ${((metrics.ride_booking_success_rate?.values?.rate || 0) * 100).toFixed(2)}%
  Payment Success: ${((metrics.payment_success_rate?.values?.rate || 0) * 100).toFixed(2)}%

================================================================================
                        RESILIENCE SCORE: ${analysis.resilience}/100
================================================================================

${getResilienceRecommendations(analysis.resilience)}

================================================================================
`;
}

function getResilienceRecommendations(score) {
  if (score >= 80) {
    return `EXCELLENT: System handles spikes well.
  - Consider even higher spike loads for stress testing
  - Current autoscaling appears effective`;
  } else if (score >= 60) {
    return `GOOD: System recovers from spikes but has room for improvement.
  - Review autoscaling policies for faster scale-up
  - Consider implementing request queuing
  - Add circuit breakers for non-critical services`;
  } else if (score >= 40) {
    return `MODERATE: System struggles under spike loads.
  - Implement aggressive autoscaling
  - Add caching layers for read-heavy operations
  - Consider rate limiting to protect critical services
  - Review database connection pooling`;
  } else {
    return `NEEDS IMPROVEMENT: System has difficulty handling spikes.
  - Urgent: Implement rate limiting and circuit breakers
  - Add request queuing with back-pressure
  - Scale up base infrastructure capacity
  - Review and optimize database queries
  - Consider CDN for static content`;
  }
}
