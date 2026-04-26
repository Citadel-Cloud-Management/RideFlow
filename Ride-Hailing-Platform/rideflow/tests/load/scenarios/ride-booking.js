/**
 * Ride Booking Flow Load Test
 * Tests complete ride lifecycle from fare estimate to payment
 * Target: 50 VUs, 10 minutes sustained load
 */

import http from 'k6/http';
import { sleep, check } from 'k6';
import { config, buildUrl } from '../k6.config.js';
import { registerUser, loginUser, getAuthHeaders } from '../helpers/auth.js';
import {
  generateUser,
  generateRideRequest,
  generatePaymentMethod,
  generateRating,
  getRandomCity,
} from '../helpers/data.js';
import {
  checkResponse,
  checkRideCreation,
  checkDriverMatch,
  checkPayment,
  checkRideCompletion,
  checkFareEstimate,
} from '../helpers/checks.js';

export const options = {
  scenarios: {
    rideBooking: config.scenarios.rideBooking,
  },
  thresholds: {
    ...config.thresholds,
    'http_req_duration{scenario:ride-booking}': ['p(95)<500'],
    'http_req_failed{scenario:ride-booking}': ['rate<0.01'],
  },
};

/**
 * Setup function
 */
export function setup() {
  console.log('Starting Ride Booking Load Test');
  console.log(`Target: ${config.scenarios.rideBooking.stages[2].target} VUs`);

  return {
    startTime: Date.now(),
  };
}

/**
 * Main test function
 */
export default function (data) {
  // Step 1: Create and authenticate user
  const user = setupUser();
  if (!user || !user.accessToken) {
    console.error('Failed to setup user, skipping iteration');
    return;
  }

  sleep(1);

  // Step 2: Get fare estimate
  const city = getRandomCity();
  const rideRequest = generateRideRequest(city);
  const fareEstimate = getFareEstimate(user, rideRequest);

  if (!fareEstimate) {
    console.error('Failed to get fare estimate, skipping ride creation');
    return;
  }

  sleep(2);

  // Step 3: Create ride request
  const ride = createRideRequest(user, rideRequest);

  if (!ride || !ride.rideId) {
    console.error('Failed to create ride, skipping remaining steps');
    return;
  }

  sleep(3);

  // Step 4: Simulate driver matching
  const matchStartTime = Date.now();
  const driver = waitForDriverMatch(user, ride.rideId);

  if (!driver) {
    console.error('Failed to match driver, cancelling ride');
    cancelRide(user, ride.rideId);
    return;
  }

  sleep(2);

  // Step 5: Accept ride (driver accepts)
  acceptRide(user, ride.rideId);

  sleep(5);

  // Step 6: Start ride
  startRide(user, ride.rideId);

  sleep(10); // Simulate ride duration

  // Step 7: Complete ride
  completeRide(user, ride.rideId);

  sleep(2);

  // Step 8: Process payment
  const payment = processPayment(user, ride.rideId, fareEstimate.estimate.totalFare);

  if (!payment) {
    console.error('Payment processing failed');
    return;
  }

  sleep(1);

  // Step 9: Submit rating
  submitRating(user, ride.rideId, driver.driverId);

  sleep(2);
}

/**
 * Setup and authenticate user
 */
function setupUser() {
  const userData = generateUser('rider');
  const registerResult = registerUser(userData);

  if (!registerResult.success) {
    // Try to login if registration fails (user might exist)
    const loginResult = loginUser(userData.email, userData.password);
    if (loginResult.success) {
      return {
        ...userData,
        accessToken: loginResult.accessToken,
        refreshToken: loginResult.refreshToken,
        userId: loginResult.userId,
      };
    }
    return null;
  }

  return {
    ...userData,
    accessToken: registerResult.accessToken,
    refreshToken: registerResult.refreshToken,
    userId: registerResult.userId,
  };
}

/**
 * Get fare estimate
 */
function getFareEstimate(user, rideRequest) {
  const payload = JSON.stringify({
    pickupLocation: rideRequest.pickupLocation,
    dropoffLocation: rideRequest.dropoffLocation,
    vehicleType: rideRequest.vehicleType,
  });

  const params = {
    headers: getAuthHeaders(user.accessToken),
    tags: { endpoint: 'ride', operation: 'fare-estimate' },
  };

  const response = http.post(buildUrl('/api/rides/estimate'), payload, params);

  const result = checkFareEstimate(response);

  if (result.success) {
    console.log(`✓ Fare estimate: $${result.estimate.totalFare.toFixed(2)}`);
    return result;
  }

  console.error('✗ Failed to get fare estimate');
  return null;
}

/**
 * Create ride request
 */
function createRideRequest(user, rideRequest) {
  const payload = JSON.stringify(rideRequest);

  const params = {
    headers: getAuthHeaders(user.accessToken),
    tags: { endpoint: 'ride', operation: 'create' },
  };

  const response = http.post(buildUrl('/api/rides'), payload, params);

  const result = checkRideCreation(response);

  if (result.success) {
    console.log(`✓ Ride created: ${result.rideId}`);
    return result;
  }

  console.error('✗ Failed to create ride');
  return null;
}

/**
 * Wait for driver match (with timeout)
 */
function waitForDriverMatch(user, rideId, maxAttempts = 10) {
  const params = {
    headers: getAuthHeaders(user.accessToken),
    tags: { endpoint: 'ride', operation: 'match-driver' },
  };

  const matchStartTime = Date.now();

  for (let i = 0; i < maxAttempts; i++) {
    const response = http.get(buildUrl(`/api/rides/${rideId}`), params);

    const result = check(response, {
      'ride status check is 200': (r) => r.status === 200,
    });

    if (result) {
      try {
        const body = response.json();

        if (body.ride && body.ride.driverId) {
          const matchResult = checkDriverMatch(response, matchStartTime);
          console.log(`✓ Driver matched in ${matchResult.matchDuration}ms`);
          return {
            driverId: body.ride.driverId,
            driver: body.ride.driver,
          };
        }
      } catch (e) {
        console.error('Error parsing ride status:', e.message);
      }
    }

    sleep(2); // Wait before polling again
  }

  console.error('✗ Driver match timeout');
  return null;
}

/**
 * Accept ride (driver accepts)
 */
function acceptRide(user, rideId) {
  const params = {
    headers: getAuthHeaders(user.accessToken),
    tags: { endpoint: 'ride', operation: 'accept' },
  };

  const response = http.post(buildUrl(`/api/rides/${rideId}/accept`), null, params);

  const result = checkResponse(response, 200, 'ride accept');

  if (result) {
    console.log(`✓ Ride accepted: ${rideId}`);
  }

  return result;
}

/**
 * Start ride
 */
function startRide(user, rideId) {
  const params = {
    headers: getAuthHeaders(user.accessToken),
    tags: { endpoint: 'ride', operation: 'start' },
  };

  const response = http.post(buildUrl(`/api/rides/${rideId}/start`), null, params);

  const result = checkResponse(response, 200, 'ride start');

  if (result) {
    console.log(`✓ Ride started: ${rideId}`);
  }

  return result;
}

/**
 * Complete ride
 */
function completeRide(user, rideId) {
  const payload = JSON.stringify({
    endLocation: {
      latitude: 40.7580,
      longitude: -73.9855,
    },
  });

  const params = {
    headers: getAuthHeaders(user.accessToken),
    tags: { endpoint: 'ride', operation: 'complete' },
  };

  const response = http.post(buildUrl(`/api/rides/${rideId}/complete`), payload, params);

  const result = checkRideCompletion(response);

  if (result) {
    console.log(`✓ Ride completed: ${rideId}`);
  }

  return result;
}

/**
 * Process payment
 */
function processPayment(user, rideId, amount) {
  const paymentMethod = generatePaymentMethod();

  const payload = JSON.stringify({
    rideId,
    amount,
    paymentMethod,
  });

  const params = {
    headers: getAuthHeaders(user.accessToken),
    tags: { endpoint: 'payment', operation: 'process' },
  };

  const response = http.post(buildUrl('/api/payments/process'), payload, params);

  const result = checkPayment(response);

  if (result.success) {
    console.log(`✓ Payment processed: ${result.transactionId}`);
    return result;
  }

  console.error('✗ Payment processing failed');
  return null;
}

/**
 * Submit rating
 */
function submitRating(user, rideId, driverId) {
  const rating = generateRating();

  const payload = JSON.stringify({
    rideId,
    driverId,
    rating: rating.rating,
    comment: rating.comment,
    tip: rating.tip,
  });

  const params = {
    headers: getAuthHeaders(user.accessToken),
    tags: { endpoint: 'ride', operation: 'rating' },
  };

  const response = http.post(buildUrl('/api/rides/ratings'), payload, params);

  const result = checkResponse(response, 201, 'rating submit');

  if (result) {
    console.log(`✓ Rating submitted: ${rating.rating}/5`);
  }

  return result;
}

/**
 * Cancel ride
 */
function cancelRide(user, rideId) {
  const payload = JSON.stringify({
    reason: 'Load test cancellation',
  });

  const params = {
    headers: getAuthHeaders(user.accessToken),
    tags: { endpoint: 'ride', operation: 'cancel' },
  };

  const response = http.post(buildUrl(`/api/rides/${rideId}/cancel`), payload, params);

  const result = checkResponse(response, 200, 'ride cancel');

  if (result) {
    console.log(`✓ Ride cancelled: ${rideId}`);
  }

  return result;
}

/**
 * Get ride history
 */
function getRideHistory(user) {
  const params = {
    headers: getAuthHeaders(user.accessToken),
    tags: { endpoint: 'ride', operation: 'history' },
  };

  const response = http.get(buildUrl('/api/rides/history?limit=10'), params);

  return checkResponse(response, 200, 'ride history');
}

/**
 * Teardown function
 */
export function teardown(data) {
  const duration = (Date.now() - data.startTime) / 1000;
  console.log(`Ride Booking Load Test completed in ${duration}s`);
}

/**
 * Scheduled Ride Scenario
 */
export function scheduledRideScenario() {
  const user = setupUser();
  if (!user) return;

  const rideRequest = generateRideRequest(getRandomCity());
  rideRequest.scheduledTime = new Date(Date.now() + 3600000).toISOString(); // 1 hour ahead

  const ride = createRideRequest(user, rideRequest);

  if (ride) {
    console.log(`✓ Scheduled ride created: ${ride.rideId}`);

    // Cancel scheduled ride after confirmation
    sleep(2);
    cancelRide(user, ride.rideId);
  }
}
