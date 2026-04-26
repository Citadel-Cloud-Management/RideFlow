/**
 * Ride Booking Flow Load Test
 * Full ride lifecycle: request → match → pickup → complete
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Trend, Rate, Counter } from 'k6/metrics';
import ws from 'k6/ws';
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
  generateUser,
  generateRideRequest,
  generateRating,
  calculateRidePrice,
} from '../lib/data-generator.js';

// Custom metrics
const rideRequestDuration = new Trend('ride_request_duration', true);
const rideMatchDuration = new Trend('ride_match_duration', true);
const rideAcceptanceDuration = new Trend('ride_acceptance_duration', true);
const rideCompletionDuration = new Trend('ride_completion_duration', true);
const rideBookingSuccessRate = new Rate('ride_booking_success_rate');
const matchFailures = new Counter('ride_match_failures');
const bookingErrors = new Counter('ride_booking_errors');

// Test configuration
const env = getEnvironment();
const profile = getProfile();

export const options = {
  scenarios: {
    rideBooking: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: profile.stages || [
        { duration: '1m', target: 30 },
        { duration: '3m', target: 30 },
        { duration: '1m', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: getThresholds('rideBooking'),
};

/**
 * Setup function
 */
export function setup() {
  console.log('Starting Ride Booking Flow Load Test');

  // Pre-generate test users
  const users = [];
  for (let i = 0; i < 50; i++) {
    const user = generateUser(true);
    // Register and login user
    registerAndLogin(user);
    users.push(user);
  }

  return { users, geoBounds: testDataConfig.geoBounds };
}

/**
 * Helper: Register and login user
 */
function registerAndLogin(user) {
  // Register
  const registerPayload = {
    email: user.email,
    password: user.password,
    firstName: user.firstName,
    lastName: user.lastName,
    phoneNumber: user.phoneNumber,
    role: 'rider',
  };

  http.post(
    `${env.authService}/api/auth/register`,
    JSON.stringify(registerPayload),
    { headers: createHeaders() }
  );

  // Login
  const loginPayload = {
    email: user.email,
    password: user.password,
  };

  const loginRes = http.post(
    `${env.authService}/api/auth/login`,
    JSON.stringify(loginPayload),
    { headers: createHeaders() }
  );

  if (loginRes.status === 200) {
    const loginBody = parseJsonResponse(loginRes);
    user.token = loginBody.accessToken;
  }
}

/**
 * Main test function
 */
export default function(data) {
  const user = data.users[__VU % data.users.length];

  if (!user.token) {
    console.error('User token not available, skipping iteration');
    return;
  }

  let rideId = null;
  let estimatedPrice = null;

  // Step 1: Get price estimate
  group('Get Price Estimate', () => {
    const rideRequest = generateRideRequest(data.geoBounds, user.id);

    const estimatePayload = {
      pickupLocation: rideRequest.pickupLocation,
      dropoffLocation: rideRequest.dropoffLocation,
      vehicleType: rideRequest.vehicleType,
    };

    const estimateRes = http.post(
      `${env.pricingService}/api/pricing/estimate`,
      JSON.stringify(estimatePayload),
      { headers: createHeaders(user.token) }
    );

    const estimateSuccess = check(estimateRes, successChecks({
      'estimate received': (r) => r.status === 200,
      'has price': (r) => {
        const body = parseJsonResponse(r);
        return body && body.estimatedPrice > 0;
      },
    }));

    if (estimateSuccess) {
      const estimateBody = parseJsonResponse(estimateRes);
      estimatedPrice = estimateBody.estimatedPrice;
    }

    sleepWithJitter(2, 0.3);
  });

  // Step 2: Request ride
  group('Request Ride', () => {
    const requestStart = Date.now();
    const rideRequest = generateRideRequest(data.geoBounds, user.id);

    const rideRes = http.post(
      `${env.rideService}/api/rides/request`,
      JSON.stringify(rideRequest),
      { headers: createHeaders(user.token) }
    );

    const rideSuccess = check(rideRes, successChecks({
      'ride requested': (r) => r.status === 201 || r.status === 200,
      'has ride id': (r) => {
        const body = parseJsonResponse(r);
        return body && body.rideId;
      },
    }));

    if (rideSuccess) {
      const rideBody = parseJsonResponse(rideRes);
      rideId = rideBody.rideId;
      rideRequestDuration.add(Date.now() - requestStart);
    } else {
      console.error(`Ride request failed: ${rideRes.status}`);
      bookingErrors.add(1);
      rideBookingSuccessRate.add(0);
      return;
    }

    sleepWithJitter(1, 0.2);
  });

  // Step 3: Wait for driver match
  group('Wait for Driver Match', () => {
    const matchStart = Date.now();
    let matched = false;
    const maxAttempts = 10;

    for (let i = 0; i < maxAttempts; i++) {
      const statusRes = http.get(
        `${env.rideService}/api/rides/${rideId}`,
        { headers: createHeaders(user.token) }
      );

      if (statusRes.status === 200) {
        const statusBody = parseJsonResponse(statusRes);

        if (statusBody.status === 'matched' || statusBody.status === 'accepted') {
          matched = true;
          rideMatchDuration.add(Date.now() - matchStart);
          break;
        }
      }

      sleep(randomBetween(0.5, 1.5));
    }

    if (!matched) {
      console.log(`Ride ${rideId} not matched after ${maxAttempts} attempts`);
      matchFailures.add(1);
      rideBookingSuccessRate.add(0);

      // Cancel unmatched ride
      http.post(
        `${env.rideService}/api/rides/${rideId}/cancel`,
        JSON.stringify({ reason: 'No driver found' }),
        { headers: createHeaders(user.token) }
      );
      return;
    }
  });

  // Step 4: Track ride progress (simulate real-time updates)
  group('Track Ride Progress', () => {
    // Poll for ride status updates
    const statuses = ['accepted', 'driver_en_route', 'arrived', 'in_progress'];
    let currentStatus = 'accepted';

    for (const expectedStatus of statuses) {
      if (currentStatus === expectedStatus) continue;

      const trackRes = http.get(
        `${env.rideService}/api/rides/${rideId}`,
        { headers: createHeaders(user.token) }
      );

      if (trackRes.status === 200) {
        const trackBody = parseJsonResponse(trackRes);
        currentStatus = trackBody.status;
      }

      sleepWithJitter(randomBetween(3, 8), 0.4); // Simulate ride time
    }
  });

  // Step 5: Complete ride
  group('Complete Ride', () => {
    const completeStart = Date.now();

    const completeRes = http.post(
      `${env.rideService}/api/rides/${rideId}/complete`,
      JSON.stringify({
        endLocation: generateRideRequest(data.geoBounds, user.id).dropoffLocation,
        finalPrice: estimatedPrice || 15.50,
      }),
      { headers: createHeaders(user.token) }
    );

    const completeSuccess = check(completeRes, successChecks({
      'ride completed': (r) => r.status === 200,
    }));

    if (completeSuccess) {
      rideCompletionDuration.add(Date.now() - completeStart);
      rideBookingSuccessRate.add(1);
    } else {
      bookingErrors.add(1);
      rideBookingSuccessRate.add(0);
    }

    sleepWithJitter(1, 0.2);
  });

  // Step 6: Process payment
  group('Process Payment', () => {
    const paymentPayload = {
      rideId: rideId,
      amount: estimatedPrice || 15.50,
      paymentMethodId: 'pm_test_' + user.id,
    };

    const paymentRes = http.post(
      `${env.paymentService}/api/payments/process`,
      JSON.stringify(paymentPayload),
      { headers: createHeaders(user.token) }
    );

    check(paymentRes, successChecks({
      'payment processed': (r) => r.status === 200 || r.status === 201,
    }));

    sleepWithJitter(1, 0.2);
  });

  // Step 7: Submit rating (80% of riders rate)
  if (Math.random() < 0.8) {
    group('Submit Rating', () => {
      const ratingPayload = {
        rideId: rideId,
        rating: Math.floor(randomBetween(4, 6)), // 4-5 stars mostly
        comment: 'Great ride!',
      };

      const ratingRes = http.post(
        `${env.rideService}/api/rides/${rideId}/rate`,
        JSON.stringify(ratingPayload),
        { headers: createHeaders(user.token) }
      );

      check(ratingRes, {
        'rating submitted': (r) => r.status === 200 || r.status === 201,
      });
    });
  }

  sleepWithJitter(randomBetween(30, 120), 0.5); // Time between rides
}

/**
 * Teardown function
 */
export function teardown(data) {
  console.log('Ride Booking Flow Load Test completed');
}
