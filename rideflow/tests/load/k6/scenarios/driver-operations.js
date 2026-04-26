/**
 * Driver Operations Load Test
 * Tests: Driver availability, location updates, ride acceptance
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Trend, Rate, Counter } from 'k6/metrics';
import { getEnvironment, getProfile, testDataConfig } from '../config.js';
import { getThresholds } from '../thresholds.js';
import {
  createHeaders,
  parseJsonResponse,
  successChecks,
  sleepWithJitter,
  randomBetween,
} from '../lib/helpers.js';
import {
  generateDriver,
  generateLocationUpdate,
  generateCoordinate,
} from '../lib/data-generator.js';

// Custom metrics
const driverLocationUpdateDuration = new Trend('driver_location_update_duration', true);
const driverAvailabilityToggleDuration = new Trend('driver_availability_toggle_duration', true);
const driverLocationUpdateRate = new Rate('driver_location_update_rate');
const rideAcceptanceDuration = new Trend('driver_ride_acceptance_duration', true);
const driverOperationErrors = new Counter('driver_operation_errors');

// Test configuration
const env = getEnvironment();
const profile = getProfile();

export const options = {
  scenarios: {
    driverOperations: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: profile.stages || [
        { duration: '1m', target: 50 },
        { duration: '5m', target: 50 },
        { duration: '1m', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: getThresholds('driverOperations'),
};

/**
 * Setup function
 */
export function setup() {
  console.log('Starting Driver Operations Load Test');

  const drivers = [];
  const geoBounds = testDataConfig.geoBounds;

  for (let i = 0; i < 100; i++) {
    const driver = generateDriver(geoBounds);

    // Register driver
    const registerPayload = {
      email: driver.email,
      password: 'Driver@123456',
      firstName: driver.firstName,
      lastName: driver.lastName,
      phoneNumber: driver.phoneNumber,
      role: 'driver',
      vehicleInfo: driver.vehicleInfo,
    };

    http.post(
      `${env.authService}/api/auth/register`,
      JSON.stringify(registerPayload),
      { headers: createHeaders() }
    );

    // Login driver
    const loginRes = http.post(
      `${env.authService}/api/auth/login`,
      JSON.stringify({ email: driver.email, password: 'Driver@123456' }),
      { headers: createHeaders() }
    );

    if (loginRes.status === 200) {
      const loginBody = parseJsonResponse(loginRes);
      driver.token = loginBody.accessToken;
      drivers.push(driver);
    }
  }

  return { drivers, geoBounds };
}

/**
 * Main test function
 */
export default function(data) {
  const driver = data.drivers[__VU % data.drivers.length];

  if (!driver.token) {
    console.error('Driver token not available');
    return;
  }

  // Step 1: Set driver availability (go online)
  group('Toggle Driver Availability', () => {
    const toggleStart = Date.now();

    const availabilityPayload = {
      isAvailable: true,
      currentLocation: driver.currentLocation,
    };

    const availabilityRes = http.post(
      `${env.driverService}/api/drivers/availability`,
      JSON.stringify(availabilityPayload),
      { headers: createHeaders(driver.token) }
    );

    const availabilitySuccess = check(availabilityRes, successChecks({
      'availability updated': (r) => r.status === 200,
    }));

    if (availabilitySuccess) {
      driverAvailabilityToggleDuration.add(Date.now() - toggleStart);
    } else {
      driverOperationErrors.add(1);
    }

    sleepWithJitter(1, 0.2);
  });

  // Step 2: Continuous location updates (simulate driving)
  group('Location Updates', () => {
    const updateCount = Math.floor(randomBetween(10, 30)); // 10-30 updates

    for (let i = 0; i < updateCount; i++) {
      const updateStart = Date.now();

      // Generate new location (simulate movement)
      const newLocation = generateCoordinate(data.geoBounds);
      const locationPayload = {
        latitude: newLocation.latitude,
        longitude: newLocation.longitude,
        heading: Math.floor(randomBetween(0, 360)),
        speed: randomBetween(0, 60),
        timestamp: new Date().toISOString(),
      };

      const locationRes = http.post(
        `${env.driverService}/api/drivers/location`,
        JSON.stringify(locationPayload),
        { headers: createHeaders(driver.token) }
      );

      const locationSuccess = check(locationRes, {
        'location updated': (r) => r.status === 200 || r.status === 204,
      });

      if (locationSuccess) {
        driverLocationUpdateDuration.add(Date.now() - updateStart);
        driverLocationUpdateRate.add(1);
        driver.currentLocation = newLocation;
      } else {
        driverOperationErrors.add(1);
        driverLocationUpdateRate.add(0);
      }

      // Location updates every 3-5 seconds while driving
      sleep(randomBetween(3, 5));
    }
  });

  // Step 3: Check for ride requests
  group('Check for Ride Requests', () => {
    const requestsRes = http.get(
      `${env.driverService}/api/drivers/ride-requests/nearby`,
      { headers: createHeaders(driver.token) }
    );

    const hasRequests = check(requestsRes, successChecks({
      'requests retrieved': (r) => r.status === 200,
    }));

    if (hasRequests) {
      const requestsBody = parseJsonResponse(requestsRes);

      // Accept ride if available (30% chance)
      if (requestsBody.requests && requestsBody.requests.length > 0 && Math.random() < 0.3) {
        const rideRequest = requestsBody.requests[0];

        group('Accept Ride Request', () => {
          const acceptStart = Date.now();

          const acceptRes = http.post(
            `${env.driverService}/api/drivers/rides/${rideRequest.rideId}/accept`,
            JSON.stringify({ estimatedArrival: 5 }), // 5 minutes
            { headers: createHeaders(driver.token) }
          );

          const acceptSuccess = check(acceptRes, successChecks({
            'ride accepted': (r) => r.status === 200 || r.status === 201,
          }));

          if (acceptSuccess) {
            rideAcceptanceDuration.add(Date.now() - acceptStart);
            simulateRideExecution(driver, rideRequest.rideId, data.geoBounds);
          }
        });
      }
    }

    sleepWithJitter(2, 0.3);
  });

  // Step 4: Update driver stats
  group('Get Driver Stats', () => {
    const statsRes = http.get(
      `${env.driverService}/api/drivers/stats`,
      { headers: createHeaders(driver.token) }
    );

    check(statsRes, successChecks({
      'stats retrieved': (r) => r.status === 200,
      'has earnings data': (r) => {
        const body = parseJsonResponse(r);
        return body && 'totalEarnings' in body;
      },
    }));
  });

  // Step 5: Occasionally go offline (10% chance)
  if (Math.random() < 0.1) {
    group('Go Offline', () => {
      const offlineRes = http.post(
        `${env.driverService}/api/drivers/availability`,
        JSON.stringify({ isAvailable: false }),
        { headers: createHeaders(driver.token) }
      );

      check(offlineRes, {
        'went offline': (r) => r.status === 200,
      });

      sleepWithJitter(randomBetween(30, 120), 0.5); // Break time
    });
  }

  sleepWithJitter(randomBetween(5, 15), 0.3);
}

/**
 * Simulate executing a ride
 */
function simulateRideExecution(driver, rideId, geoBounds) {
  const env = getEnvironment();

  // Update status to en route
  http.post(
    `${env.driverService}/api/drivers/rides/${rideId}/status`,
    JSON.stringify({ status: 'driver_en_route' }),
    { headers: createHeaders(driver.token) }
  );

  sleepWithJitter(randomBetween(3, 7), 0.3); // Drive to pickup

  // Update location multiple times while en route
  for (let i = 0; i < 3; i++) {
    const location = generateCoordinate(geoBounds);
    http.post(
      `${env.driverService}/api/drivers/location`,
      JSON.stringify({
        latitude: location.latitude,
        longitude: location.longitude,
        timestamp: new Date().toISOString(),
      }),
      { headers: createHeaders(driver.token) }
    );
    sleep(2);
  }

  // Arrived at pickup
  http.post(
    `${env.driverService}/api/drivers/rides/${rideId}/status`,
    JSON.stringify({ status: 'arrived' }),
    { headers: createHeaders(driver.token) }
  );

  sleepWithJitter(randomBetween(1, 3), 0.2); // Wait for rider

  // Start ride
  http.post(
    `${env.driverService}/api/drivers/rides/${rideId}/status`,
    JSON.stringify({ status: 'in_progress' }),
    { headers: createHeaders(driver.token) }
  );

  // Simulate ride duration with location updates
  const rideUpdates = Math.floor(randomBetween(5, 15));
  for (let i = 0; i < rideUpdates; i++) {
    const location = generateCoordinate(geoBounds);
    http.post(
      `${env.driverService}/api/drivers/location`,
      JSON.stringify({
        latitude: location.latitude,
        longitude: location.longitude,
        timestamp: new Date().toISOString(),
      }),
      { headers: createHeaders(driver.token) }
    );
    sleep(randomBetween(2, 4));
  }

  // Complete ride
  http.post(
    `${env.driverService}/api/drivers/rides/${rideId}/complete`,
    JSON.stringify({
      endLocation: generateCoordinate(geoBounds),
      finalDistance: randomBetween(2, 15),
    }),
    { headers: createHeaders(driver.token) }
  );

  sleepWithJitter(2, 0.3);
}

/**
 * Teardown function
 */
export function teardown(data) {
  console.log('Driver Operations Load Test completed');
  console.log(`Total drivers tested: ${data.drivers.length}`);
}
