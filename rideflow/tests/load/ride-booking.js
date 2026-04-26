/**
 * Ride Booking Load Test
 * Tests the complete ride booking flow from request to completion
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { randomIntBetween } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';
import { config, endpoints, headers, defaultThresholds, serviceThresholds, getAuthHeaders } from './config.js';
import { setupAuth } from './utils/auth.js';
import { generateRideRequest, generateRating, getRouteLocations } from './utils/data.js';

// Custom metrics
const rideRequestDuration = new Trend('ride_request_duration', true);
const rideEstimateDuration = new Trend('ride_estimate_duration', true);
const rideCancelDuration = new Trend('ride_cancel_duration', true);
const rideCompleteDuration = new Trend('ride_complete_duration', true);
const rideCreationFailures = new Counter('ride_creation_failures');
const rideSuccessRate = new Rate('ride_success_rate');
const ridesCreated = new Counter('rides_created');
const ridesCompleted = new Counter('rides_completed');
const ridesCancelled = new Counter('rides_cancelled');

// Test configuration
export const options = {
  scenarios: {
    // Ride booking flow
    ride_booking: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 50 },
        { duration: '5m', target: 100 },
        { duration: '3m', target: 100 },
        { duration: '2m', target: 0 },
      ],
      exec: 'rideBookingFlow',
      gracefulRampDown: '30s',
    },
    // Ride estimation (lighter endpoint)
    ride_estimation: {
      executor: 'constant-arrival-rate',
      rate: 100,
      timeUnit: '1s',
      duration: '10m',
      preAllocatedVUs: 200,
      exec: 'rideEstimationTest',
      startTime: '30s',
    },
    // Ride history queries
    ride_history: {
      executor: 'constant-vus',
      vus: 30,
      duration: '8m',
      exec: 'rideHistoryTest',
      startTime: '1m',
    },
  },
  thresholds: {
    ...defaultThresholds,
    ...serviceThresholds.ride,
    ride_request_duration: ['p(95)<1000', 'p(99)<2000'],
    ride_estimate_duration: ['p(95)<300', 'p(99)<500'],
    ride_success_rate: ['rate>0.90'],
    rides_created: ['count>0'],
  },
};

// Store auth tokens per VU
const vuTokens = {};

// Setup function
export function setup() {
  console.log('Starting Ride Booking Load Test');
  console.log(`Target: ${config.apiGatewayUrl}`);

  // Verify service availability
  const healthCheck = http.get(`${config.apiGatewayUrl}${endpoints.health}`);
  if (healthCheck.status !== 200) {
    console.warn(`Health check returned ${healthCheck.status}`);
  }

  return {
    startTime: new Date().toISOString(),
  };
}

// Helper to get or create auth token for VU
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

// Main ride booking flow test
export function rideBookingFlow() {
  const token = getVuToken();
  if (!token) {
    console.error(`VU ${__VU}: Could not obtain auth token`);
    return;
  }

  const authHeaders = getAuthHeaders(token);

  group('Complete Ride Booking Flow', () => {
    // Step 1: Get ride estimate
    const rideRequest = generateRideRequest('nyc');

    const estimatePayload = JSON.stringify({
      pickup: rideRequest.pickup,
      dropoff: rideRequest.dropoff,
      vehicleType: rideRequest.vehicleType,
    });

    const estimateResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.ride.estimate}`,
      estimatePayload,
      {
        headers: authHeaders,
        tags: { name: 'getRideEstimate' },
      }
    );

    const estimateSuccess = check(estimateResponse, {
      'estimate returns 200': (r) => r.status === 200,
      'estimate has price': (r) => {
        try {
          const body = JSON.parse(r.body);
          return body.price || body.estimatedPrice || body.estimate;
        } catch {
          return false;
        }
      },
    });

    if (!estimateSuccess) {
      rideSuccessRate.add(0);
      return;
    }

    sleep(randomIntBetween(1, 3));

    // Step 2: Create ride request
    const startTime = Date.now();
    const ridePayload = JSON.stringify(rideRequest);

    const createResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.ride.create}`,
      ridePayload,
      {
        headers: authHeaders,
        tags: { name: 'createRide' },
      }
    );

    const createDuration = Date.now() - startTime;
    rideRequestDuration.add(createDuration);

    const createSuccess = check(createResponse, {
      'create ride returns 201 or 200': (r) => r.status === 201 || r.status === 200,
      'create ride response time < 1000ms': (r) => r.timings.duration < 1000,
      'create ride has ride ID': (r) => {
        try {
          const body = JSON.parse(r.body);
          return body.id || body.rideId;
        } catch {
          return false;
        }
      },
    });

    if (!createSuccess) {
      rideCreationFailures.add(1);
      rideSuccessRate.add(0);
      return;
    }

    ridesCreated.add(1);
    rideSuccessRate.add(1);

    let rideId;
    try {
      const body = JSON.parse(createResponse.body);
      rideId = body.id || body.rideId;
    } catch {
      return;
    }

    sleep(randomIntBetween(2, 5));

    // Step 3: Poll for ride status (simulating waiting for driver)
    let rideStatus = 'pending';
    let pollCount = 0;
    const maxPolls = 5;

    while (rideStatus === 'pending' && pollCount < maxPolls) {
      const statusResponse = http.get(
        `${config.apiGatewayUrl}${endpoints.ride.get(rideId)}`,
        {
          headers: authHeaders,
          tags: { name: 'getRideStatus' },
        }
      );

      check(statusResponse, {
        'get ride status returns 200': (r) => r.status === 200,
      });

      try {
        const body = JSON.parse(statusResponse.body);
        rideStatus = body.status;
      } catch {
        // Continue polling
      }

      pollCount++;
      sleep(2);
    }

    // Step 4: Randomly cancel or complete the ride (50% each for testing)
    const shouldCancel = Math.random() < 0.3; // 30% cancellation rate

    if (shouldCancel) {
      // Cancel the ride
      const cancelStartTime = Date.now();
      const cancelResponse = http.post(
        `${config.apiGatewayUrl}${endpoints.ride.cancel(rideId)}`,
        JSON.stringify({ reason: 'Load test cancellation' }),
        {
          headers: authHeaders,
          tags: { name: 'cancelRide' },
        }
      );

      rideCancelDuration.add(Date.now() - cancelStartTime);

      check(cancelResponse, {
        'cancel ride returns success': (r) =>
          r.status === 200 || r.status === 204,
      });

      ridesCancelled.add(1);
    } else {
      // For testing purposes, try to complete (this would normally be done by driver)
      // Just verify we can check status
      const finalStatusResponse = http.get(
        `${config.apiGatewayUrl}${endpoints.ride.get(rideId)}`,
        {
          headers: authHeaders,
          tags: { name: 'getFinalRideStatus' },
        }
      );

      check(finalStatusResponse, {
        'final ride status check succeeds': (r) => r.status === 200,
      });

      // Rate the ride (simulated completion)
      const ratingData = generateRating();
      const rateResponse = http.post(
        `${config.apiGatewayUrl}${endpoints.ride.rate(rideId)}`,
        JSON.stringify(ratingData),
        {
          headers: authHeaders,
          tags: { name: 'rateRide' },
        }
      );

      check(rateResponse, {
        'rate ride returns success or already rated': (r) =>
          r.status === 200 || r.status === 201 || r.status === 400,
      });

      ridesCompleted.add(1);
    }
  });

  sleep(randomIntBetween(config.thinkTime.min, config.thinkTime.max));
}

// Ride estimation test (high-frequency endpoint)
export function rideEstimationTest() {
  const token = getVuToken();
  if (!token) {
    return;
  }

  const authHeaders = getAuthHeaders(token);
  const route = getRouteLocations('nyc');

  const startTime = Date.now();

  const payload = JSON.stringify({
    pickup: {
      latitude: route.pickup.lat,
      longitude: route.pickup.lng,
    },
    dropoff: {
      latitude: route.dropoff.lat,
      longitude: route.dropoff.lng,
    },
    vehicleType: 'economy',
  });

  const response = http.post(
    `${config.apiGatewayUrl}${endpoints.ride.estimate}`,
    payload,
    {
      headers: authHeaders,
      tags: { name: 'getRideEstimate' },
    }
  );

  rideEstimateDuration.add(Date.now() - startTime);

  check(response, {
    'estimate returns 200': (r) => r.status === 200,
    'estimate response time < 300ms': (r) => r.timings.duration < 300,
    'estimate has price data': (r) => {
      try {
        const body = JSON.parse(r.body);
        return (
          body.price !== undefined ||
          body.estimatedPrice !== undefined ||
          body.estimate !== undefined
        );
      } catch {
        return false;
      }
    },
    'estimate has ETA': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.eta !== undefined || body.estimatedTime !== undefined;
      } catch {
        return false;
      }
    },
  });

  sleep(randomIntBetween(1, 2));
}

// Ride history test
export function rideHistoryTest() {
  const token = getVuToken();
  if (!token) {
    return;
  }

  const authHeaders = getAuthHeaders(token);

  group('Ride History Query', () => {
    // Get ride history
    const historyResponse = http.get(
      `${config.apiGatewayUrl}${endpoints.ride.history}?limit=20&page=1`,
      {
        headers: authHeaders,
        tags: { name: 'getRideHistory' },
      }
    );

    check(historyResponse, {
      'history returns 200': (r) => r.status === 200,
      'history response time < 500ms': (r) => r.timings.duration < 500,
      'history has rides array': (r) => {
        try {
          const body = JSON.parse(r.body);
          return Array.isArray(body.rides) || Array.isArray(body.data) || Array.isArray(body);
        } catch {
          return false;
        }
      },
    });

    sleep(1);

    // Get a specific ride if available
    try {
      const body = JSON.parse(historyResponse.body);
      const rides = body.rides || body.data || body;
      if (Array.isArray(rides) && rides.length > 0) {
        const rideId = rides[0].id || rides[0].rideId;
        if (rideId) {
          const rideResponse = http.get(
            `${config.apiGatewayUrl}${endpoints.ride.get(rideId)}`,
            {
              headers: authHeaders,
              tags: { name: 'getRideDetails' },
            }
          );

          check(rideResponse, {
            'ride details returns 200': (r) => r.status === 200,
          });
        }
      }
    } catch {
      // No rides available, which is fine
    }
  });

  sleep(randomIntBetween(2, 4));
}

// Default function for full lifecycle
export default function () {
  rideBookingFlow();
}

// Teardown
export function teardown(data) {
  console.log('Ride Booking Load Test Complete');
  console.log(`Started: ${data.startTime}`);
  console.log(`Finished: ${new Date().toISOString()}`);
}
