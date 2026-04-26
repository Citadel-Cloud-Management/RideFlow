/**
 * Soak Test Scenario
 * Extended duration test for stability and memory leak detection
 * Purpose: Identify issues that only appear after extended operation
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Counter, Rate, Trend, Gauge } from 'k6/metrics';
import { randomIntBetween, randomItem } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';
import { config, endpoints, headers, getAuthHeaders, defaultThresholds } from '../config.js';
import { setupAuth } from '../utils/auth.js';
import { generateRideRequest, generatePaymentData, getRandomLocation } from '../utils/data.js';

// Custom metrics
const soakSuccessRate = new Rate('soak_success_rate');
const soakResponseTime = new Trend('soak_response_time', true);
const soakErrorRate = new Rate('soak_error_rate');
const requestCount = new Counter('soak_request_count');
const memoryLeakIndicator = new Trend('memory_leak_indicator', true);

// Periodic sampling metrics
const sample1ResponseTime = new Trend('sample_1_response_time', true);
const sample2ResponseTime = new Trend('sample_2_response_time', true);
const sample3ResponseTime = new Trend('sample_3_response_time', true);
const sample4ResponseTime = new Trend('sample_4_response_time', true);

// Soak test configuration
export const options = {
  scenarios: {
    // Sustained load for extended period
    soak_test: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '5m', target: 100 },   // Ramp up
        { duration: '50m', target: 100 },  // Sustained load (main soak period)
        { duration: '5m', target: 0 },     // Ramp down
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    ...defaultThresholds,
    soak_success_rate: ['rate>0.95'],
    soak_error_rate: ['rate<0.05'],
    soak_response_time: ['p(95)<1000'],
    http_req_failed: ['rate<0.03'],
    // Memory leak detection - response times should not increase significantly over time
    sample_1_response_time: ['p(95)<800'],
    sample_2_response_time: ['p(95)<900'],
    sample_3_response_time: ['p(95)<1000'],
    sample_4_response_time: ['p(95)<1100'],
  },
};

// Store tokens
const vuTokens = {};

// Track test progression
const testStartTime = Date.now();

// Get current time sample bucket (1-4 based on test duration)
function getTimeSample() {
  const elapsed = Date.now() - testStartTime;
  const totalDuration = 60 * 60 * 1000; // 60 minutes
  const samplePeriod = totalDuration / 4;

  if (elapsed < samplePeriod) return 1;
  if (elapsed < samplePeriod * 2) return 2;
  if (elapsed < samplePeriod * 3) return 3;
  return 4;
}

// Setup
export function setup() {
  console.log('==========================================');
  console.log('SOAK TEST - Extended Duration (60 min)');
  console.log('==========================================');
  console.log(`Target: ${config.apiGatewayUrl}`);
  console.log(`Duration: 60 minutes`);
  console.log(`VUs: 100 (sustained)`);
  console.log('');
  console.log('This test checks for:');
  console.log('- Memory leaks');
  console.log('- Connection pool exhaustion');
  console.log('- Resource degradation over time');
  console.log('- Database connection issues');
  console.log('- Cache behavior');
  console.log('');

  // Baseline health check
  const healthResponse = http.get(`${config.apiGatewayUrl}${endpoints.health}`);
  const baselineLatency = healthResponse.timings.duration;

  return {
    startTime: new Date().toISOString(),
    baselineHealth: healthResponse.status,
    baselineLatency: baselineLatency,
  };
}

// Helper to get token
function getVuToken(role = 'rider') {
  const vuId = __VU;
  const key = `${role}_${vuId}`;
  if (!vuTokens[key]) {
    const auth = setupAuth(role === 'driver' ? vuId + 10000 : vuId, role);
    if (auth && auth.accessToken) {
      vuTokens[key] = auth.accessToken;
    }
  }
  return vuTokens[key];
}

// Record response time in the appropriate time bucket
function recordTimedResponse(latency) {
  soakResponseTime.add(latency);
  memoryLeakIndicator.add(latency);

  const sample = getTimeSample();
  switch (sample) {
    case 1:
      sample1ResponseTime.add(latency);
      break;
    case 2:
      sample2ResponseTime.add(latency);
      break;
    case 3:
      sample3ResponseTime.add(latency);
      break;
    case 4:
      sample4ResponseTime.add(latency);
      break;
  }
}

// Main soak test
export default function () {
  requestCount.add(1);

  // Realistic distribution of operations
  const operation = randomItem([
    'ride_flow',
    'ride_flow',
    'ride_flow',
    'driver_activity',
    'driver_activity',
    'browse_history',
    'browse_history',
    'payment_check',
    'health_check',
  ]);

  switch (operation) {
    case 'ride_flow':
      soakRideFlow();
      break;
    case 'driver_activity':
      soakDriverActivity();
      break;
    case 'browse_history':
      soakBrowseHistory();
      break;
    case 'payment_check':
      soakPaymentCheck();
      break;
    case 'health_check':
      soakHealthCheck();
      break;
  }

  // Normal think time
  sleep(randomIntBetween(3, 8));
}

// Soak ride flow
function soakRideFlow() {
  const token = getVuToken('rider');
  if (!token) {
    soakSuccessRate.add(0);
    soakErrorRate.add(1);
    return;
  }

  const authHeaders = getAuthHeaders(token);
  const rideRequest = generateRideRequest('nyc');

  group('Soak - Ride Flow', () => {
    // Get estimate
    const estimateStart = Date.now();
    const estimateResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.ride.estimate}`,
      JSON.stringify({
        pickup: rideRequest.pickup,
        dropoff: rideRequest.dropoff,
        vehicleType: rideRequest.vehicleType,
      }),
      {
        headers: authHeaders,
        tags: { name: 'soak_estimate' },
      }
    );

    recordTimedResponse(Date.now() - estimateStart);

    const estimateSuccess = check(estimateResponse, {
      'soak estimate succeeds': (r) => r.status === 200,
    });

    if (!estimateSuccess) {
      soakSuccessRate.add(0);
      soakErrorRate.add(1);
      return;
    }

    sleep(randomIntBetween(2, 4));

    // Book ride
    const bookStart = Date.now();
    const bookingResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.ride.create}`,
      JSON.stringify(rideRequest),
      {
        headers: authHeaders,
        tags: { name: 'soak_book' },
      }
    );

    recordTimedResponse(Date.now() - bookStart);

    const bookingSuccess = check(bookingResponse, {
      'soak booking succeeds': (r) => r.status === 200 || r.status === 201,
    });

    if (!bookingSuccess) {
      soakSuccessRate.add(0);
      soakErrorRate.add(1);
      return;
    }

    let rideId;
    try {
      const body = JSON.parse(bookingResponse.body);
      rideId = body.id || body.rideId;
    } catch {
      soakSuccessRate.add(1);
      soakErrorRate.add(0);
      return;
    }

    sleep(randomIntBetween(3, 6));

    // Check status
    const statusStart = Date.now();
    const statusResponse = http.get(
      `${config.apiGatewayUrl}${endpoints.ride.get(rideId)}`,
      {
        headers: authHeaders,
        tags: { name: 'soak_status' },
      }
    );

    recordTimedResponse(Date.now() - statusStart);

    check(statusResponse, {
      'soak status succeeds': (r) => r.status === 200,
    });

    // Occasionally cancel
    if (Math.random() < 0.2) {
      sleep(2);
      http.post(
        `${config.apiGatewayUrl}${endpoints.ride.cancel(rideId)}`,
        JSON.stringify({ reason: 'Soak test' }),
        {
          headers: authHeaders,
          tags: { name: 'soak_cancel' },
        }
      );
    }

    soakSuccessRate.add(1);
    soakErrorRate.add(0);
  });
}

// Soak driver activity
function soakDriverActivity() {
  const token = getVuToken('driver');
  if (!token) {
    soakSuccessRate.add(0);
    soakErrorRate.add(1);
    return;
  }

  const authHeaders = getAuthHeaders(token);
  const location = getRandomLocation('nyc');

  group('Soak - Driver Activity', () => {
    // Go online
    const onlineStart = Date.now();
    const onlineResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.driver.available}`,
      JSON.stringify({
        available: true,
        location: {
          latitude: location.lat,
          longitude: location.lng,
        },
      }),
      {
        headers: authHeaders,
        tags: { name: 'soak_online' },
      }
    );

    recordTimedResponse(Date.now() - onlineStart);

    if (onlineResponse.status !== 200 && onlineResponse.status !== 201) {
      soakSuccessRate.add(0);
      soakErrorRate.add(1);
      return;
    }

    // Send location updates
    const updateCount = randomIntBetween(3, 6);
    for (let i = 0; i < updateCount; i++) {
      const locStart = Date.now();
      const locResponse = http.post(
        `${config.apiGatewayUrl}${endpoints.driver.location}`,
        JSON.stringify({
          latitude: location.lat + (Math.random() - 0.5) * 0.01,
          longitude: location.lng + (Math.random() - 0.5) * 0.01,
          heading: randomIntBetween(0, 360),
          speed: randomIntBetween(0, 40),
        }),
        {
          headers: authHeaders,
          tags: { name: 'soak_location' },
        }
      );

      recordTimedResponse(Date.now() - locStart);

      check(locResponse, {
        'soak location succeeds': (r) =>
          r.status === 200 || r.status === 201 || r.status === 204,
      });

      sleep(randomIntBetween(4, 8));
    }

    // Go offline
    http.post(
      `${config.apiGatewayUrl}${endpoints.driver.available}`,
      JSON.stringify({ available: false }),
      {
        headers: authHeaders,
        tags: { name: 'soak_offline' },
      }
    );

    soakSuccessRate.add(1);
    soakErrorRate.add(0);
  });
}

// Soak browse history
function soakBrowseHistory() {
  const token = getVuToken('rider');
  if (!token) {
    soakSuccessRate.add(0);
    soakErrorRate.add(1);
    return;
  }

  const authHeaders = getAuthHeaders(token);

  group('Soak - Browse History', () => {
    // Ride history
    const rideHistoryStart = Date.now();
    const rideHistoryResponse = http.get(
      `${config.apiGatewayUrl}${endpoints.ride.history}?limit=20`,
      {
        headers: authHeaders,
        tags: { name: 'soak_ride_history' },
      }
    );

    recordTimedResponse(Date.now() - rideHistoryStart);

    const historySuccess = check(rideHistoryResponse, {
      'soak ride history succeeds': (r) => r.status === 200,
    });

    if (!historySuccess) {
      soakSuccessRate.add(0);
      soakErrorRate.add(1);
      return;
    }

    sleep(randomIntBetween(2, 4));

    // Payment history
    const paymentHistoryStart = Date.now();
    const paymentHistoryResponse = http.get(
      `${config.apiGatewayUrl}${endpoints.payment.history}?limit=20`,
      {
        headers: authHeaders,
        tags: { name: 'soak_payment_history' },
      }
    );

    recordTimedResponse(Date.now() - paymentHistoryStart);

    check(paymentHistoryResponse, {
      'soak payment history succeeds': (r) => r.status === 200,
    });

    soakSuccessRate.add(1);
    soakErrorRate.add(0);
  });
}

// Soak payment check
function soakPaymentCheck() {
  const token = getVuToken('rider');
  if (!token) {
    soakSuccessRate.add(0);
    soakErrorRate.add(1);
    return;
  }

  const authHeaders = getAuthHeaders(token);

  group('Soak - Payment Check', () => {
    const methodsStart = Date.now();
    const methodsResponse = http.get(
      `${config.apiGatewayUrl}${endpoints.payment.methods}`,
      {
        headers: authHeaders,
        tags: { name: 'soak_payment_methods' },
      }
    );

    recordTimedResponse(Date.now() - methodsStart);

    const success = check(methodsResponse, {
      'soak payment methods succeeds': (r) => r.status === 200,
    });

    if (success) {
      soakSuccessRate.add(1);
      soakErrorRate.add(0);
    } else {
      soakSuccessRate.add(0);
      soakErrorRate.add(1);
    }
  });
}

// Soak health check
function soakHealthCheck() {
  const startTime = Date.now();

  const response = http.get(`${config.apiGatewayUrl}${endpoints.health}`, {
    tags: { name: 'soak_health' },
  });

  recordTimedResponse(Date.now() - startTime);

  const success = check(response, {
    'soak health succeeds': (r) => r.status === 200,
  });

  if (success) {
    soakSuccessRate.add(1);
    soakErrorRate.add(0);
  } else {
    soakSuccessRate.add(0);
    soakErrorRate.add(1);
  }
}

// Teardown
export function teardown(data) {
  console.log('');
  console.log('==========================================');
  console.log('SOAK TEST COMPLETE');
  console.log('==========================================');
  console.log(`Started: ${data.startTime}`);
  console.log(`Finished: ${new Date().toISOString()}`);
  console.log(`Baseline Health: ${data.baselineHealth}`);
  console.log(`Baseline Latency: ${data.baselineLatency}ms`);
  console.log('');
  console.log('Key indicators to check:');
  console.log('');
  console.log('Memory Leak Detection:');
  console.log('  Compare sample_1_response_time through sample_4_response_time');
  console.log('  If latency increases steadily, investigate memory leaks');
  console.log('');
  console.log('Connection Pool Issues:');
  console.log('  Check for increasing error rates over time');
  console.log('  Look for connection timeout errors');
  console.log('');
  console.log('Database Issues:');
  console.log('  Monitor query response times');
  console.log('  Check for lock contention');
}
