/**
 * Smoke Test Scenario
 * Quick sanity check with minimal load (10 users)
 * Purpose: Verify basic functionality before running heavier tests
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate, Trend } from 'k6/metrics';
import { config, endpoints, headers, getAuthHeaders, defaultThresholds } from '../config.js';
import { setupAuth } from '../utils/auth.js';
import { generateRideRequest } from '../utils/data.js';

// Custom metrics
const successRate = new Rate('smoke_success_rate');
const responseTimes = new Trend('smoke_response_times', true);

// Smoke test configuration
export const options = {
  vus: 10,
  duration: '1m',
  thresholds: {
    ...defaultThresholds,
    smoke_success_rate: ['rate>0.99'], // 99% success rate required
    smoke_response_times: ['p(95)<500'], // 95% under 500ms
    http_req_failed: ['rate<0.01'], // Less than 1% failure
  },
  // Exit early on failure
  abortOnFail: true,
};

// Store tokens
const vuTokens = {};

// Setup
export function setup() {
  console.log('=================================');
  console.log('SMOKE TEST - Quick Sanity Check');
  console.log('=================================');
  console.log(`Target: ${config.apiGatewayUrl}`);
  console.log(`VUs: ${options.vus}`);
  console.log(`Duration: ${options.duration}`);
  console.log('');

  // Pre-flight checks
  const checks = [];

  // Check health endpoint
  const healthResponse = http.get(`${config.apiGatewayUrl}${endpoints.health}`);
  checks.push({
    name: 'Health endpoint',
    status: healthResponse.status,
    passed: healthResponse.status === 200,
  });

  // Check ready endpoint
  const readyResponse = http.get(`${config.apiGatewayUrl}${endpoints.ready}`);
  checks.push({
    name: 'Ready endpoint',
    status: readyResponse.status,
    passed: readyResponse.status === 200,
  });

  // Log pre-flight results
  console.log('Pre-flight Checks:');
  checks.forEach((c) => {
    console.log(`  ${c.passed ? '[PASS]' : '[FAIL]'} ${c.name}: ${c.status}`);
  });

  const allPassed = checks.every((c) => c.passed);
  if (!allPassed) {
    console.log('');
    console.log('WARNING: Some pre-flight checks failed!');
  }

  return {
    startTime: new Date().toISOString(),
    preflightPassed: allPassed,
  };
}

// Helper to get token
function getVuToken() {
  const vuId = __VU;
  if (!vuTokens[vuId]) {
    const auth = setupAuth(vuId, 'rider');
    if (auth && auth.accessToken) {
      vuTokens[vuId] = auth.accessToken;
    }
  }
  return vuTokens[vuId];
}

// Main smoke test function
export default function () {
  group('Smoke Test - Core Functionality', () => {
    // Test 1: Health check
    group('Health Check', () => {
      const startTime = Date.now();
      const response = http.get(`${config.apiGatewayUrl}${endpoints.health}`, {
        tags: { name: 'smoke_health' },
      });

      responseTimes.add(Date.now() - startTime);

      const passed = check(response, {
        'health returns 200': (r) => r.status === 200,
        'health responds quickly': (r) => r.timings.duration < 100,
      });

      successRate.add(passed ? 1 : 0);
    });

    sleep(1);

    // Test 2: Authentication
    group('Authentication', () => {
      const token = getVuToken();

      const passed = check(null, {
        'auth token obtained': () => token !== null && token !== undefined,
      });

      if (token) {
        const startTime = Date.now();
        const verifyResponse = http.get(
          `${config.apiGatewayUrl}${endpoints.auth.verify}`,
          {
            headers: getAuthHeaders(token),
            tags: { name: 'smoke_verify' },
          }
        );

        responseTimes.add(Date.now() - startTime);

        const verifyPassed = check(verifyResponse, {
          'token verification succeeds': (r) => r.status === 200,
        });

        successRate.add(verifyPassed ? 1 : 0);
      } else {
        successRate.add(0);
      }
    });

    sleep(1);

    // Test 3: Ride Estimation
    group('Ride Estimation', () => {
      const token = getVuToken();
      if (!token) {
        successRate.add(0);
        return;
      }

      const rideRequest = generateRideRequest('nyc');
      const startTime = Date.now();

      const response = http.post(
        `${config.apiGatewayUrl}${endpoints.ride.estimate}`,
        JSON.stringify({
          pickup: rideRequest.pickup,
          dropoff: rideRequest.dropoff,
          vehicleType: rideRequest.vehicleType,
        }),
        {
          headers: getAuthHeaders(token),
          tags: { name: 'smoke_estimate' },
        }
      );

      responseTimes.add(Date.now() - startTime);

      const passed = check(response, {
        'estimate returns success': (r) => r.status === 200,
        'estimate has price data': (r) => {
          try {
            const body = JSON.parse(r.body);
            return body.price !== undefined || body.estimate !== undefined;
          } catch {
            return false;
          }
        },
      });

      successRate.add(passed ? 1 : 0);
    });

    sleep(1);

    // Test 4: API Response Time
    group('API Response Times', () => {
      const token = getVuToken();
      if (!token) return;

      const endpoints_to_test = [
        { path: endpoints.ride.history + '?limit=1', name: 'ride_history' },
        { path: endpoints.payment.methods, name: 'payment_methods' },
      ];

      endpoints_to_test.forEach((endpoint) => {
        const startTime = Date.now();
        const response = http.get(
          `${config.apiGatewayUrl}${endpoint.path}`,
          {
            headers: getAuthHeaders(token),
            tags: { name: `smoke_${endpoint.name}` },
          }
        );

        responseTimes.add(Date.now() - startTime);

        const passed = check(response, {
          [`${endpoint.name} returns success`]: (r) =>
            r.status === 200 || r.status === 404,
        });

        successRate.add(passed ? 1 : 0);
      });
    });

    sleep(1);
  });
}

// Teardown
export function teardown(data) {
  console.log('');
  console.log('=================================');
  console.log('SMOKE TEST COMPLETE');
  console.log('=================================');
  console.log(`Started: ${data.startTime}`);
  console.log(`Finished: ${new Date().toISOString()}`);
  console.log(`Pre-flight passed: ${data.preflightPassed}`);
  console.log('');
  console.log('If all thresholds passed, proceed with load testing.');
}
