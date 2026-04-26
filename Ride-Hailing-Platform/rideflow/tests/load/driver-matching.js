/**
 * Driver Matching Load Test
 * Tests the driver matching system under various load conditions
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { randomIntBetween } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';
import { config, endpoints, headers, defaultThresholds, serviceThresholds, getAuthHeaders } from './config.js';
import { setupAuth } from './utils/auth.js';
import { generateRideRequest, generateLocationUpdate, generateDriverProfile, getRandomLocation } from './utils/data.js';

// Custom metrics
const matchingDuration = new Trend('matching_duration', true);
const driverAcceptDuration = new Trend('driver_accept_duration', true);
const locationUpdateDuration = new Trend('location_update_duration', true);
const matchingSuccessRate = new Rate('matching_success_rate');
const matchingFailures = new Counter('matching_failures');
const driversOnline = new Counter('drivers_online');
const ridesMatched = new Counter('rides_matched');

// Test configuration
export const options = {
  scenarios: {
    // Drivers coming online and updating locations
    driver_availability: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: 100 },
        { duration: '5m', target: 200 },
        { duration: '3m', target: 200 },
        { duration: '1m', target: 0 },
      ],
      exec: 'driverAvailabilityFlow',
      gracefulRampDown: '30s',
    },
    // Ride matching requests
    ride_matching: {
      executor: 'ramping-arrival-rate',
      startRate: 10,
      timeUnit: '1s',
      preAllocatedVUs: 200,
      stages: [
        { duration: '2m', target: 50 },
        { duration: '5m', target: 100 },
        { duration: '2m', target: 50 },
        { duration: '1m', target: 0 },
      ],
      exec: 'rideMatchingFlow',
      startTime: '30s',
    },
    // Driver accept/reject flow
    driver_response: {
      executor: 'constant-vus',
      vus: 50,
      duration: '8m',
      exec: 'driverResponseFlow',
      startTime: '1m',
    },
  },
  thresholds: {
    ...defaultThresholds,
    ...serviceThresholds.matching,
    matching_duration: ['p(95)<1500', 'p(99)<3000'],
    driver_accept_duration: ['p(95)<500', 'p(99)<1000'],
    location_update_duration: ['p(95)<200', 'p(99)<400'],
    matching_success_rate: ['rate>0.85'],
  },
};

// Store tokens per VU
const vuTokens = {};

// Setup function
export function setup() {
  console.log('Starting Driver Matching Load Test');
  console.log(`Target: ${config.apiGatewayUrl}`);

  const healthCheck = http.get(`${config.apiGatewayUrl}${endpoints.health}`);
  if (healthCheck.status !== 200) {
    console.warn(`Health check returned ${healthCheck.status}`);
  }

  return {
    startTime: new Date().toISOString(),
  };
}

// Helper to get auth token for driver VU
function getDriverToken() {
  const vuId = __VU;
  const key = `driver_${vuId}`;
  if (!vuTokens[key]) {
    const auth = setupAuth(vuId + 10000, 'driver'); // Offset to avoid conflict with rider IDs
    if (auth && auth.accessToken) {
      vuTokens[key] = auth.accessToken;
    }
  }
  return vuTokens[key];
}

// Helper to get auth token for rider VU
function getRiderToken() {
  const vuId = __VU;
  const key = `rider_${vuId}`;
  if (!vuTokens[key]) {
    const auth = setupAuth(vuId, 'rider');
    if (auth && auth.accessToken) {
      vuTokens[key] = auth.accessToken;
    }
  }
  return vuTokens[key];
}

// Driver availability and location update flow
export function driverAvailabilityFlow() {
  const token = getDriverToken();
  if (!token) {
    console.error(`VU ${__VU}: Could not obtain driver auth token`);
    return;
  }

  const authHeaders = getAuthHeaders(token);
  const location = getRandomLocation('nyc');
  const driverProfile = generateDriverProfile(__VU);

  group('Driver Availability Flow', () => {
    // Step 1: Set driver as available
    const availablePayload = JSON.stringify({
      available: true,
      location: {
        latitude: location.lat,
        longitude: location.lng,
      },
      vehicleType: driverProfile.vehicle.type,
    });

    const availableResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.driver.available}`,
      availablePayload,
      {
        headers: authHeaders,
        tags: { name: 'setDriverAvailable' },
      }
    );

    const availableSuccess = check(availableResponse, {
      'set available returns success': (r) =>
        r.status === 200 || r.status === 201 || r.status === 204,
    });

    if (availableSuccess) {
      driversOnline.add(1);
    }

    sleep(1);

    // Step 2: Send location updates (simulating movement)
    const updateCount = randomIntBetween(5, 10);
    for (let i = 0; i < updateCount; i++) {
      const locationData = generateLocationUpdate(location.lat, location.lng);
      const startTime = Date.now();

      const locationResponse = http.post(
        `${config.apiGatewayUrl}${endpoints.driver.location}`,
        JSON.stringify(locationData),
        {
          headers: authHeaders,
          tags: { name: 'updateDriverLocation' },
        }
      );

      locationUpdateDuration.add(Date.now() - startTime);

      check(locationResponse, {
        'location update returns success': (r) =>
          r.status === 200 || r.status === 201 || r.status === 204,
        'location update response time < 200ms': (r) => r.timings.duration < 200,
      });

      sleep(randomIntBetween(3, 8)); // Simulate real-world location update frequency
    }

    // Step 3: Go offline
    const offlinePayload = JSON.stringify({
      available: false,
    });

    const offlineResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.driver.available}`,
      offlinePayload,
      {
        headers: authHeaders,
        tags: { name: 'setDriverOffline' },
      }
    );

    check(offlineResponse, {
      'set offline returns success': (r) =>
        r.status === 200 || r.status === 201 || r.status === 204,
    });
  });

  sleep(randomIntBetween(5, 10));
}

// Ride matching request flow
export function rideMatchingFlow() {
  const token = getRiderToken();
  if (!token) {
    return;
  }

  const authHeaders = getAuthHeaders(token);
  const rideRequest = generateRideRequest('nyc');

  group('Ride Matching Flow', () => {
    // Step 1: Create ride request
    const ridePayload = JSON.stringify(rideRequest);

    const createResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.ride.create}`,
      ridePayload,
      {
        headers: authHeaders,
        tags: { name: 'createRide' },
      }
    );

    const createSuccess = check(createResponse, {
      'create ride returns success': (r) => r.status === 201 || r.status === 200,
    });

    if (!createSuccess) {
      matchingFailures.add(1);
      matchingSuccessRate.add(0);
      return;
    }

    let rideId;
    try {
      const body = JSON.parse(createResponse.body);
      rideId = body.id || body.rideId;
    } catch {
      return;
    }

    sleep(1);

    // Step 2: Request driver matching
    const startTime = Date.now();

    const matchPayload = JSON.stringify({
      rideId,
      pickup: rideRequest.pickup,
      vehicleType: rideRequest.vehicleType,
      maxWaitTime: 300, // 5 minutes
    });

    const matchResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.matching.find}`,
      matchPayload,
      {
        headers: authHeaders,
        tags: { name: 'findDriver' },
      }
    );

    matchingDuration.add(Date.now() - startTime);

    const matchSuccess = check(matchResponse, {
      'matching returns success or no drivers': (r) =>
        r.status === 200 || r.status === 404 || r.status === 202,
      'matching response time < 2000ms': (r) => r.timings.duration < 2000,
    });

    if (matchSuccess && matchResponse.status === 200) {
      matchingSuccessRate.add(1);
      ridesMatched.add(1);

      // Check match status
      try {
        const body = JSON.parse(matchResponse.body);
        const matchId = body.matchId || body.id;
        if (matchId) {
          const statusResponse = http.get(
            `${config.apiGatewayUrl}${endpoints.matching.status(matchId)}`,
            {
              headers: authHeaders,
              tags: { name: 'getMatchStatus' },
            }
          );

          check(statusResponse, {
            'match status returns 200': (r) => r.status === 200,
          });
        }
      } catch {
        // Match ID not available
      }
    } else if (matchResponse.status === 404) {
      // No drivers available is an acceptable outcome
      matchingSuccessRate.add(1);
    } else {
      matchingFailures.add(1);
      matchingSuccessRate.add(0);
    }
  });

  sleep(randomIntBetween(2, 5));
}

// Driver response to ride request flow
export function driverResponseFlow() {
  const driverToken = getDriverToken();
  const riderToken = getRiderToken();

  if (!driverToken || !riderToken) {
    return;
  }

  const driverHeaders = getAuthHeaders(driverToken);
  const riderHeaders = getAuthHeaders(riderToken);
  const location = getRandomLocation('nyc');

  group('Driver Response Flow', () => {
    // First, ensure driver is available
    const availablePayload = JSON.stringify({
      available: true,
      location: {
        latitude: location.lat,
        longitude: location.lng,
      },
    });

    http.post(
      `${config.apiGatewayUrl}${endpoints.driver.available}`,
      availablePayload,
      {
        headers: driverHeaders,
        tags: { name: 'setDriverAvailable' },
      }
    );

    sleep(1);

    // Create a ride as rider
    const rideRequest = generateRideRequest('nyc');
    rideRequest.pickup.latitude = location.lat;
    rideRequest.pickup.longitude = location.lng;

    const createResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.ride.create}`,
      JSON.stringify(rideRequest),
      {
        headers: riderHeaders,
        tags: { name: 'createRide' },
      }
    );

    if (createResponse.status !== 200 && createResponse.status !== 201) {
      return;
    }

    let rideId;
    try {
      const body = JSON.parse(createResponse.body);
      rideId = body.id || body.rideId;
    } catch {
      return;
    }

    sleep(2);

    // Driver accepts or rejects the ride
    const shouldAccept = Math.random() > 0.2; // 80% acceptance rate
    const startTime = Date.now();

    if (shouldAccept) {
      const acceptResponse = http.post(
        `${config.apiGatewayUrl}${endpoints.driver.accept(rideId)}`,
        null,
        {
          headers: driverHeaders,
          tags: { name: 'acceptRide' },
        }
      );

      driverAcceptDuration.add(Date.now() - startTime);

      const acceptSuccess = check(acceptResponse, {
        'accept ride returns success': (r) =>
          r.status === 200 || r.status === 201 || r.status === 409,
        'accept response time < 500ms': (r) => r.timings.duration < 500,
      });

      if (acceptSuccess && acceptResponse.status !== 409) {
        // Simulate ride progression
        sleep(2);

        // Driver arrives
        http.post(
          `${config.apiGatewayUrl}${endpoints.driver.arrive(rideId)}`,
          null,
          {
            headers: driverHeaders,
            tags: { name: 'driverArrive' },
          }
        );

        sleep(1);

        // Start ride
        http.post(
          `${config.apiGatewayUrl}${endpoints.driver.start(rideId)}`,
          null,
          {
            headers: driverHeaders,
            tags: { name: 'startRide' },
          }
        );

        sleep(2);

        // Complete ride
        const completeResponse = http.post(
          `${config.apiGatewayUrl}${endpoints.driver.complete(rideId)}`,
          JSON.stringify({
            finalLocation: rideRequest.dropoff,
            distance: randomIntBetween(2, 15),
            duration: randomIntBetween(10, 45),
          }),
          {
            headers: driverHeaders,
            tags: { name: 'completeRide' },
          }
        );

        check(completeResponse, {
          'complete ride returns success': (r) =>
            r.status === 200 || r.status === 201,
        });
      }
    } else {
      // Reject the ride
      const rejectResponse = http.post(
        `${config.apiGatewayUrl}${endpoints.driver.reject(rideId)}`,
        JSON.stringify({ reason: 'Too far away' }),
        {
          headers: driverHeaders,
          tags: { name: 'rejectRide' },
        }
      );

      check(rejectResponse, {
        'reject ride returns success': (r) =>
          r.status === 200 || r.status === 201 || r.status === 204,
      });
    }

    // Go offline
    http.post(
      `${config.apiGatewayUrl}${endpoints.driver.available}`,
      JSON.stringify({ available: false }),
      {
        headers: driverHeaders,
        tags: { name: 'setDriverOffline' },
      }
    );
  });

  sleep(randomIntBetween(3, 7));
}

// Default function
export default function () {
  // Run a mix of driver and rider activities
  if (__VU % 2 === 0) {
    driverAvailabilityFlow();
  } else {
    rideMatchingFlow();
  }
}

// Teardown
export function teardown(data) {
  console.log('Driver Matching Load Test Complete');
  console.log(`Started: ${data.startTime}`);
  console.log(`Finished: ${new Date().toISOString()}`);
}
