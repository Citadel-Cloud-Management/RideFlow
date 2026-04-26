/**
 * Stress Test Scenario
 * High load simulation (500 users) to find system limits
 * Purpose: Identify breaking points and system behavior under extreme load
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Counter, Rate, Trend, Gauge } from 'k6/metrics';
import { randomIntBetween, randomItem } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';
import { config, endpoints, headers, getAuthHeaders, stressThresholds } from '../config.js';
import { setupAuth } from '../utils/auth.js';
import { generateRideRequest, generatePaymentData, getRandomLocation } from '../utils/data.js';

// Custom metrics
const stressSuccessRate = new Rate('stress_success_rate');
const responseTime = new Trend('stress_response_time', true);
const errorRate = new Rate('stress_error_rate');
const concurrentUsers = new Gauge('concurrent_users');
const requestsPerSecond = new Counter('requests_per_second');
const timeoutErrors = new Counter('timeout_errors');
const serverErrors = new Counter('server_errors');

// Stress test configuration
export const options = {
  scenarios: {
    // Aggressive ramp-up to 500 users
    stress_load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 100 },   // Warm up
        { duration: '2m', target: 250 },   // Ramp to medium
        { duration: '3m', target: 500 },   // Ramp to peak
        { duration: '5m', target: 500 },   // Hold at peak
        { duration: '2m', target: 250 },   // Ramp down
        { duration: '1m', target: 0 },     // Cool down
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    ...stressThresholds,
    stress_success_rate: ['rate>0.80'], // 80% success under stress
    stress_error_rate: ['rate<0.20'], // Less than 20% errors
    stress_response_time: ['p(95)<3000', 'p(99)<5000'],
    http_req_duration: ['p(95)<2000', 'p(99)<5000'],
    http_req_failed: ['rate<0.10'], // Allow up to 10% failure under stress
    timeout_errors: ['count<100'],
    server_errors: ['count<50'],
  },
};

// Store tokens
const vuTokens = {};

// Setup
export function setup() {
  console.log('==========================================');
  console.log('STRESS TEST - High Load (500 VUs)');
  console.log('==========================================');
  console.log(`Target: ${config.apiGatewayUrl}`);
  console.log(`Duration: ~15 minutes`);
  console.log(`Peak VUs: 500`);
  console.log('');
  console.log('WARNING: This test may cause system degradation!');
  console.log('');

  // Verify service health before stressing
  const healthResponse = http.get(`${config.apiGatewayUrl}${endpoints.health}`);
  if (healthResponse.status !== 200) {
    console.warn(`Warning: Health check returned ${healthResponse.status}`);
  }

  return {
    startTime: new Date().toISOString(),
    initialHealthStatus: healthResponse.status,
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

// Main stress test
export default function () {
  concurrentUsers.add(1);

  // Mix of operations with shorter think times
  const operation = randomItem([
    'ride_request',
    'ride_request',
    'ride_request',
    'driver_location',
    'driver_location',
    'api_calls',
    'api_calls',
    'health_check',
  ]);

  switch (operation) {
    case 'ride_request':
      stressRideRequest();
      break;
    case 'driver_location':
      stressDriverLocation();
      break;
    case 'api_calls':
      stressApiCalls();
      break;
    case 'health_check':
      stressHealthCheck();
      break;
  }

  requestsPerSecond.add(1);
  concurrentUsers.add(-1);

  // Minimal think time for stress test
  sleep(randomIntBetween(1, 3));
}

// Stress ride request flow
function stressRideRequest() {
  const token = getVuToken('rider');
  if (!token) {
    stressSuccessRate.add(0);
    errorRate.add(1);
    return;
  }

  const authHeaders = getAuthHeaders(token);
  const rideRequest = generateRideRequest('nyc');

  group('Stress - Ride Request', () => {
    const startTime = Date.now();

    // Get estimate
    const estimateResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.ride.estimate}`,
      JSON.stringify({
        pickup: rideRequest.pickup,
        dropoff: rideRequest.dropoff,
        vehicleType: rideRequest.vehicleType,
      }),
      {
        headers: authHeaders,
        tags: { name: 'stress_estimate' },
        timeout: '10s',
      }
    );

    responseTime.add(Date.now() - startTime);

    if (estimateResponse.status === 0) {
      timeoutErrors.add(1);
      errorRate.add(1);
      stressSuccessRate.add(0);
      return;
    }

    if (estimateResponse.status >= 500) {
      serverErrors.add(1);
      errorRate.add(1);
      stressSuccessRate.add(0);
      return;
    }

    const estimateSuccess = check(estimateResponse, {
      'stress estimate succeeds': (r) => r.status === 200 || r.status === 429,
    });

    if (!estimateSuccess) {
      errorRate.add(1);
      stressSuccessRate.add(0);
      return;
    }

    if (estimateResponse.status === 429) {
      // Rate limited - this is acceptable under stress
      stressSuccessRate.add(1);
      return;
    }

    sleep(1);

    // Create ride
    const bookStartTime = Date.now();
    const bookingResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.ride.create}`,
      JSON.stringify(rideRequest),
      {
        headers: authHeaders,
        tags: { name: 'stress_book_ride' },
        timeout: '15s',
      }
    );

    responseTime.add(Date.now() - bookStartTime);

    if (bookingResponse.status === 0) {
      timeoutErrors.add(1);
      errorRate.add(1);
      stressSuccessRate.add(0);
      return;
    }

    if (bookingResponse.status >= 500) {
      serverErrors.add(1);
      errorRate.add(1);
      stressSuccessRate.add(0);
      return;
    }

    const bookingSuccess = check(bookingResponse, {
      'stress booking succeeds': (r) =>
        r.status === 200 || r.status === 201 || r.status === 429,
    });

    if (bookingSuccess) {
      stressSuccessRate.add(1);
      errorRate.add(0);
    } else {
      stressSuccessRate.add(0);
      errorRate.add(1);
    }
  });
}

// Stress driver location updates
function stressDriverLocation() {
  const token = getVuToken('driver');
  if (!token) {
    stressSuccessRate.add(0);
    errorRate.add(1);
    return;
  }

  const authHeaders = getAuthHeaders(token);
  const location = getRandomLocation('nyc');

  group('Stress - Driver Location', () => {
    // Rapid location updates
    const updateCount = randomIntBetween(3, 5);

    for (let i = 0; i < updateCount; i++) {
      const startTime = Date.now();

      const response = http.post(
        `${config.apiGatewayUrl}${endpoints.driver.location}`,
        JSON.stringify({
          latitude: location.lat + (Math.random() - 0.5) * 0.01,
          longitude: location.lng + (Math.random() - 0.5) * 0.01,
          heading: randomIntBetween(0, 360),
          speed: randomIntBetween(0, 50),
          timestamp: new Date().toISOString(),
        }),
        {
          headers: authHeaders,
          tags: { name: 'stress_location' },
          timeout: '5s',
        }
      );

      responseTime.add(Date.now() - startTime);

      if (response.status === 0) {
        timeoutErrors.add(1);
        errorRate.add(1);
        continue;
      }

      if (response.status >= 500) {
        serverErrors.add(1);
        errorRate.add(1);
        continue;
      }

      const success = check(response, {
        'stress location update succeeds': (r) =>
          r.status === 200 || r.status === 201 || r.status === 204 || r.status === 429,
      });

      if (success) {
        stressSuccessRate.add(1);
        errorRate.add(0);
      } else {
        stressSuccessRate.add(0);
        errorRate.add(1);
      }

      sleep(1);
    }
  });
}

// Stress API calls (mixed endpoints)
function stressApiCalls() {
  const token = getVuToken('rider');
  if (!token) {
    stressSuccessRate.add(0);
    errorRate.add(1);
    return;
  }

  const authHeaders = getAuthHeaders(token);

  group('Stress - API Calls', () => {
    const endpoints_to_test = [
      endpoints.ride.history + '?limit=5',
      endpoints.payment.methods,
      endpoints.payment.history + '?limit=5',
      endpoints.auth.verify,
    ];

    const endpoint = randomItem(endpoints_to_test);
    const startTime = Date.now();

    const response = http.get(
      `${config.apiGatewayUrl}${endpoint}`,
      {
        headers: authHeaders,
        tags: { name: 'stress_api_call' },
        timeout: '10s',
      }
    );

    responseTime.add(Date.now() - startTime);

    if (response.status === 0) {
      timeoutErrors.add(1);
      errorRate.add(1);
      stressSuccessRate.add(0);
      return;
    }

    if (response.status >= 500) {
      serverErrors.add(1);
      errorRate.add(1);
      stressSuccessRate.add(0);
      return;
    }

    const success = check(response, {
      'stress API call succeeds': (r) =>
        r.status === 200 || r.status === 404 || r.status === 429,
    });

    if (success) {
      stressSuccessRate.add(1);
      errorRate.add(0);
    } else {
      stressSuccessRate.add(0);
      errorRate.add(1);
    }
  });
}

// Stress health check (baseline)
function stressHealthCheck() {
  const startTime = Date.now();

  const response = http.get(`${config.apiGatewayUrl}${endpoints.health}`, {
    tags: { name: 'stress_health' },
    timeout: '5s',
  });

  responseTime.add(Date.now() - startTime);

  if (response.status === 0) {
    timeoutErrors.add(1);
    errorRate.add(1);
    stressSuccessRate.add(0);
    return;
  }

  if (response.status >= 500) {
    serverErrors.add(1);
    errorRate.add(1);
    stressSuccessRate.add(0);
    return;
  }

  const success = check(response, {
    'stress health succeeds': (r) => r.status === 200,
  });

  if (success) {
    stressSuccessRate.add(1);
    errorRate.add(0);
  } else {
    stressSuccessRate.add(0);
    errorRate.add(1);
  }
}

// Teardown
export function teardown(data) {
  console.log('');
  console.log('==========================================');
  console.log('STRESS TEST COMPLETE');
  console.log('==========================================');
  console.log(`Started: ${data.startTime}`);
  console.log(`Finished: ${new Date().toISOString()}`);
  console.log(`Initial Health Status: ${data.initialHealthStatus}`);
  console.log('');
  console.log('Review metrics to identify:');
  console.log('- System breaking points');
  console.log('- Error rates under load');
  console.log('- Response time degradation');
  console.log('- Resource bottlenecks');
}
