/**
 * API Gateway Throughput Load Test
 * Tests API gateway performance, rate limiting, and overall throughput
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { randomIntBetween, randomItem } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';
import { config, endpoints, headers, defaultThresholds, getAuthHeaders } from './config.js';
import { setupAuth } from './utils/auth.js';

// Custom metrics
const requestDuration = new Trend('gateway_request_duration', true);
const healthCheckDuration = new Trend('health_check_duration', true);
const rateLimitHits = new Counter('rate_limit_hits');
const successfulRequests = new Counter('successful_requests');
const failedRequests = new Counter('failed_requests');
const throughputRate = new Rate('throughput_rate');

// Test configuration
export const options = {
  scenarios: {
    // High-throughput test
    throughput_test: {
      executor: 'constant-arrival-rate',
      rate: 500,
      timeUnit: '1s',
      duration: '5m',
      preAllocatedVUs: 500,
      maxVUs: 1000,
      exec: 'throughputTest',
    },
    // Ramping load test
    ramping_load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: 100 },
        { duration: '3m', target: 300 },
        { duration: '2m', target: 500 },
        { duration: '2m', target: 500 },
        { duration: '1m', target: 100 },
        { duration: '1m', target: 0 },
      ],
      exec: 'rampingLoadTest',
      startTime: '30s',
    },
    // Health endpoint stress
    health_stress: {
      executor: 'constant-arrival-rate',
      rate: 200,
      timeUnit: '1s',
      duration: '8m',
      preAllocatedVUs: 100,
      exec: 'healthEndpointTest',
      startTime: '1m',
    },
    // Mixed endpoint test
    mixed_endpoints: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 100 },
        { duration: '5m', target: 200 },
        { duration: '2m', target: 0 },
      ],
      exec: 'mixedEndpointTest',
      startTime: '2m',
    },
  },
  thresholds: {
    ...defaultThresholds,
    gateway_request_duration: ['p(95)<300', 'p(99)<500'],
    health_check_duration: ['p(95)<50', 'p(99)<100'],
    throughput_rate: ['rate>0.95'],
    http_reqs: ['rate>100'], // At least 100 requests per second
  },
};

// Store tokens per VU
const vuTokens = {};

// Setup function
export function setup() {
  console.log('Starting API Gateway Throughput Load Test');
  console.log(`Target: ${config.apiGatewayUrl}`);

  // Verify the gateway is available
  const healthCheck = http.get(`${config.apiGatewayUrl}${endpoints.health}`);
  const readyCheck = http.get(`${config.apiGatewayUrl}${endpoints.ready}`);

  console.log(`Health check: ${healthCheck.status}`);
  console.log(`Ready check: ${readyCheck.status}`);

  return {
    startTime: new Date().toISOString(),
    gatewayUrl: config.apiGatewayUrl,
  };
}

// Helper to get auth token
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

// High-throughput test - simple endpoint hits
export function throughputTest() {
  const startTime = Date.now();

  // Hit health endpoint (lightest endpoint)
  const response = http.get(`${config.apiGatewayUrl}${endpoints.health}`, {
    tags: { name: 'throughput_health' },
  });

  requestDuration.add(Date.now() - startTime);

  const success = check(response, {
    'throughput request succeeds': (r) =>
      r.status === 200 || r.status === 429, // 429 is rate limit
    'response time < 200ms': (r) => r.timings.duration < 200,
  });

  if (response.status === 429) {
    rateLimitHits.add(1);
    throughputRate.add(1); // Rate limiting is expected behavior
  } else if (success) {
    successfulRequests.add(1);
    throughputRate.add(1);
  } else {
    failedRequests.add(1);
    throughputRate.add(0);
  }

  // Minimal sleep to maximize throughput
  sleep(0.01);
}

// Ramping load test - authenticated requests
export function rampingLoadTest() {
  const token = getVuToken();
  if (!token) {
    return;
  }

  const authHeaders = getAuthHeaders(token);

  group('Ramping Load Test', () => {
    // Test authenticated endpoint
    const response = http.get(
      `${config.apiGatewayUrl}${endpoints.ride.history}?limit=5`,
      {
        headers: authHeaders,
        tags: { name: 'authenticated_request' },
      }
    );

    const success = check(response, {
      'authenticated request succeeds': (r) =>
        r.status === 200 || r.status === 429,
      'response time < 500ms': (r) => r.timings.duration < 500,
    });

    if (response.status === 429) {
      rateLimitHits.add(1);
    } else if (success) {
      successfulRequests.add(1);
    } else {
      failedRequests.add(1);
    }

    // Test token validation overhead
    const startTime = Date.now();
    const verifyResponse = http.get(
      `${config.apiGatewayUrl}${endpoints.auth.verify}`,
      {
        headers: authHeaders,
        tags: { name: 'token_validation' },
      }
    );

    check(verifyResponse, {
      'token validation < 100ms': () => Date.now() - startTime < 100,
    });
  });

  sleep(randomIntBetween(1, 3));
}

// Health endpoint stress test
export function healthEndpointTest() {
  const startTime = Date.now();

  // Health endpoint
  const healthResponse = http.get(`${config.apiGatewayUrl}${endpoints.health}`, {
    tags: { name: 'health' },
  });

  healthCheckDuration.add(Date.now() - startTime);

  check(healthResponse, {
    'health returns 200': (r) => r.status === 200,
    'health response time < 50ms': (r) => r.timings.duration < 50,
    'health has valid response': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.status === 'ok' || body.status === 'healthy' || body.healthy === true;
      } catch {
        return r.body.includes('ok') || r.body.includes('healthy');
      }
    },
  });

  // Readiness endpoint
  const readyResponse = http.get(`${config.apiGatewayUrl}${endpoints.ready}`, {
    tags: { name: 'ready' },
  });

  check(readyResponse, {
    'ready returns 200': (r) => r.status === 200,
    'ready response time < 100ms': (r) => r.timings.duration < 100,
  });

  sleep(0.1);
}

// Mixed endpoint test - simulates real traffic patterns
export function mixedEndpointTest() {
  const token = getVuToken();
  const authHeaders = token ? getAuthHeaders(token) : headers.json;

  group('Mixed Endpoint Test', () => {
    // Weighted random selection of endpoints
    const endpoints_to_test = [
      { name: 'health', weight: 10, auth: false },
      { name: 'rideEstimate', weight: 25, auth: true },
      { name: 'rideHistory', weight: 15, auth: true },
      { name: 'paymentMethods', weight: 10, auth: true },
      { name: 'driverLocation', weight: 20, auth: true },
      { name: 'tokenVerify', weight: 20, auth: true },
    ];

    // Simple weighted selection
    const totalWeight = endpoints_to_test.reduce((sum, e) => sum + e.weight, 0);
    let random = Math.random() * totalWeight;
    let selectedEndpoint = endpoints_to_test[0];

    for (const endpoint of endpoints_to_test) {
      random -= endpoint.weight;
      if (random <= 0) {
        selectedEndpoint = endpoint;
        break;
      }
    }

    let response;
    const startTime = Date.now();

    switch (selectedEndpoint.name) {
      case 'health':
        response = http.get(`${config.apiGatewayUrl}${endpoints.health}`, {
          tags: { name: 'mixed_health' },
        });
        break;

      case 'rideEstimate':
        if (!token) break;
        response = http.post(
          `${config.apiGatewayUrl}${endpoints.ride.estimate}`,
          JSON.stringify({
            pickup: { latitude: 40.7128, longitude: -74.006 },
            dropoff: { latitude: 40.7614, longitude: -73.9776 },
            vehicleType: 'economy',
          }),
          {
            headers: authHeaders,
            tags: { name: 'mixed_estimate' },
          }
        );
        break;

      case 'rideHistory':
        if (!token) break;
        response = http.get(
          `${config.apiGatewayUrl}${endpoints.ride.history}?limit=5`,
          {
            headers: authHeaders,
            tags: { name: 'mixed_history' },
          }
        );
        break;

      case 'paymentMethods':
        if (!token) break;
        response = http.get(
          `${config.apiGatewayUrl}${endpoints.payment.methods}`,
          {
            headers: authHeaders,
            tags: { name: 'mixed_payments' },
          }
        );
        break;

      case 'driverLocation':
        if (!token) break;
        response = http.post(
          `${config.apiGatewayUrl}${endpoints.location.update}`,
          JSON.stringify({
            latitude: 40.7128 + Math.random() * 0.01,
            longitude: -74.006 + Math.random() * 0.01,
            heading: randomIntBetween(0, 360),
            speed: randomIntBetween(0, 40),
          }),
          {
            headers: authHeaders,
            tags: { name: 'mixed_location' },
          }
        );
        break;

      case 'tokenVerify':
        if (!token) break;
        response = http.get(
          `${config.apiGatewayUrl}${endpoints.auth.verify}`,
          {
            headers: authHeaders,
            tags: { name: 'mixed_verify' },
          }
        );
        break;
    }

    if (response) {
      requestDuration.add(Date.now() - startTime);

      const success = check(response, {
        'mixed request succeeds': (r) =>
          r.status === 200 || r.status === 201 || r.status === 429,
      });

      if (response.status === 429) {
        rateLimitHits.add(1);
      } else if (success) {
        successfulRequests.add(1);
        throughputRate.add(1);
      } else {
        failedRequests.add(1);
        throughputRate.add(0);
      }
    }
  });

  sleep(randomIntBetween(1, 2));
}

// Rate limit test
export function rateLimitTest() {
  group('Rate Limit Test', () => {
    // Burst of requests to trigger rate limiting
    const responses = [];
    for (let i = 0; i < 50; i++) {
      const response = http.get(`${config.apiGatewayUrl}${endpoints.health}`, {
        tags: { name: 'rate_limit_burst' },
      });
      responses.push(response);
    }

    const rateLimited = responses.filter((r) => r.status === 429);
    const successful = responses.filter((r) => r.status === 200);

    check(null, {
      'some requests succeeded': () => successful.length > 0,
      'rate limiting triggered': () => rateLimited.length > 0,
    });

    if (rateLimited.length > 0) {
      rateLimitHits.add(rateLimited.length);

      // Check rate limit headers
      const rateLimitedResponse = rateLimited[0];
      check(rateLimitedResponse, {
        'has retry-after header': (r) =>
          r.headers['Retry-After'] !== undefined ||
          r.headers['X-RateLimit-Reset'] !== undefined,
        'has rate limit headers': (r) =>
          r.headers['X-RateLimit-Limit'] !== undefined ||
          r.headers['X-RateLimit-Remaining'] !== undefined,
      });
    }
  });

  sleep(5); // Wait for rate limit to reset
}

// Default function
export default function () {
  // Run mixed load test by default
  mixedEndpointTest();
}

// Teardown
export function teardown(data) {
  console.log('API Gateway Throughput Load Test Complete');
  console.log(`Started: ${data.startTime}`);
  console.log(`Finished: ${new Date().toISOString()}`);
  console.log(`Gateway URL: ${data.gatewayUrl}`);
}
