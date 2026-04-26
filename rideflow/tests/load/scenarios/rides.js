import http from 'k6/http';
import { check, sleep } from 'k6';
import {
  getConfig,
  getAuthHeaders,
  validateResponse,
  parseJsonResponse,
  rideBookingSuccessRate,
  rideEstimateDuration,
  rideCreateDuration,
  totalRidesBooked,
  getRandomLocation,
  getRandomVehicleType,
  randomSleep,
} from './helpers.js';

const config = getConfig();

/**
 * Get ride fare estimate
 * @param {string} accessToken - Access token
 * @param {object} pickup - Pickup location {lat, lng}
 * @param {object} dropoff - Dropoff location {lat, lng}
 * @returns {object|null} - Fare estimate or null on failure
 */
export function getRideEstimate(accessToken, pickup, dropoff) {
  const startTime = Date.now();

  const payload = JSON.stringify({
    pickup: {
      latitude: pickup.lat,
      longitude: pickup.lng,
      address: pickup.address || 'Pickup Location',
    },
    dropoff: {
      latitude: dropoff.lat,
      longitude: dropoff.lng,
      address: dropoff.address || 'Dropoff Location',
    },
    vehicleTypes: ['economy', 'comfort', 'premium', 'xl'],
  });

  const response = http.post(`${config.baseUrl}/api/v1/rides/estimate`, payload, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'ride_estimate' },
  });

  rideEstimateDuration.add(Date.now() - startTime);

  const success = check(response, {
    'ride estimate status is 200': (r) => r.status === 200,
    'ride estimate has fare options': (r) => {
      const body = parseJsonResponse(r);
      return body && (body.estimates || body.fareEstimates);
    },
  });

  if (success) {
    const body = parseJsonResponse(response);
    return {
      estimates: body.estimates || body.fareEstimates,
      estimateId: body.estimateId,
      expiresAt: body.expiresAt,
    };
  }

  return null;
}

/**
 * Create a new ride request
 * @param {string} accessToken - Access token
 * @param {object} rideDetails - Ride details
 * @returns {object|null} - Created ride or null on failure
 */
export function createRide(accessToken, rideDetails) {
  const startTime = Date.now();

  const payload = JSON.stringify({
    estimateId: rideDetails.estimateId,
    pickup: {
      latitude: rideDetails.pickup.lat,
      longitude: rideDetails.pickup.lng,
      address: rideDetails.pickup.address,
    },
    dropoff: {
      latitude: rideDetails.dropoff.lat,
      longitude: rideDetails.dropoff.lng,
      address: rideDetails.dropoff.address,
    },
    vehicleType: rideDetails.vehicleType || 'economy',
    paymentMethodId: rideDetails.paymentMethodId,
    scheduledTime: rideDetails.scheduledTime || null,
    notes: rideDetails.notes || '',
  });

  const response = http.post(`${config.baseUrl}/api/v1/rides`, payload, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'ride_create' },
  });

  rideCreateDuration.add(Date.now() - startTime);

  const success = check(response, {
    'ride create status is 201': (r) => r.status === 201,
    'ride create has ride ID': (r) => {
      const body = parseJsonResponse(r);
      return body && (body.rideId || body.id);
    },
  });

  rideBookingSuccessRate.add(success);

  if (success) {
    totalRidesBooked.add(1);
    const body = parseJsonResponse(response);
    return {
      rideId: body.rideId || body.id,
      status: body.status,
      estimatedArrival: body.estimatedArrival,
      driver: body.driver,
    };
  }

  return null;
}

/**
 * Get ride status/tracking information
 * @param {string} accessToken - Access token
 * @param {string} rideId - Ride ID
 * @returns {object|null} - Ride status or null on failure
 */
export function trackRide(accessToken, rideId) {
  const response = http.get(`${config.baseUrl}/api/v1/rides/${rideId}`, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'ride_track' },
  });

  const success = check(response, {
    'ride track status is 200': (r) => r.status === 200,
    'ride track has status': (r) => {
      const body = parseJsonResponse(r);
      return body && body.status;
    },
  });

  if (success) {
    return parseJsonResponse(response);
  }

  return null;
}

/**
 * Cancel a ride
 * @param {string} accessToken - Access token
 * @param {string} rideId - Ride ID
 * @param {string} reason - Cancellation reason
 * @returns {boolean} - Success status
 */
export function cancelRide(accessToken, rideId, reason = 'Changed plans') {
  const payload = JSON.stringify({
    reason: reason,
  });

  const response = http.post(`${config.baseUrl}/api/v1/rides/${rideId}/cancel`, payload, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'ride_cancel' },
  });

  const success = check(response, {
    'ride cancel status is 200 or 204': (r) => r.status === 200 || r.status === 204,
  });

  return success;
}

/**
 * Get ride history
 * @param {string} accessToken - Access token
 * @param {number} limit - Number of rides to fetch
 * @returns {array|null} - Ride history or null on failure
 */
export function getRideHistory(accessToken, limit = 10) {
  const response = http.get(`${config.baseUrl}/api/v1/rides/history?limit=${limit}`, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'ride_history' },
  });

  const success = check(response, {
    'ride history status is 200': (r) => r.status === 200,
    'ride history has rides array': (r) => {
      const body = parseJsonResponse(r);
      return body && Array.isArray(body.rides || body);
    },
  });

  if (success) {
    const body = parseJsonResponse(response);
    return body.rides || body;
  }

  return null;
}

/**
 * Rate a completed ride
 * @param {string} accessToken - Access token
 * @param {string} rideId - Ride ID
 * @param {number} rating - Rating (1-5)
 * @param {string} feedback - Optional feedback
 * @returns {boolean} - Success status
 */
export function rateRide(accessToken, rideId, rating, feedback = '') {
  const payload = JSON.stringify({
    rating: rating,
    feedback: feedback,
  });

  const response = http.post(`${config.baseUrl}/api/v1/rides/${rideId}/rate`, payload, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'ride_rate' },
  });

  const success = check(response, {
    'ride rate status is 200 or 201': (r) => r.status === 200 || r.status === 201,
  });

  return success;
}

/**
 * Complete ride booking scenario: estimate -> create -> track
 * @param {string} accessToken - Access token
 * @param {string} paymentMethodId - Payment method ID
 */
export function rideBookingScenario(accessToken, paymentMethodId) {
  // Get random locations
  const pickup = getRandomLocation('pickup');
  const dropoff = getRandomLocation('dropoff');
  const vehicleType = getRandomVehicleType();

  // Step 1: Get fare estimate
  const estimate = getRideEstimate(accessToken, pickup, dropoff);
  if (!estimate) {
    console.error('Failed to get ride estimate');
    return null;
  }

  sleep(randomSleep(1000, 3000)); // User reviews estimates

  // Step 2: Create ride
  const ride = createRide(accessToken, {
    estimateId: estimate.estimateId,
    pickup: pickup,
    dropoff: dropoff,
    vehicleType: vehicleType,
    paymentMethodId: paymentMethodId,
  });

  if (!ride) {
    console.error('Failed to create ride');
    return null;
  }

  // Step 3: Track ride (simulate user checking status multiple times)
  for (let i = 0; i < 3; i++) {
    sleep(randomSleep(2000, 5000));
    const status = trackRide(accessToken, ride.rideId);
    if (status && (status.status === 'completed' || status.status === 'cancelled')) {
      break;
    }
  }

  return ride;
}

/**
 * Ride cancellation scenario
 * @param {string} accessToken - Access token
 * @param {string} paymentMethodId - Payment method ID
 */
export function rideCancellationScenario(accessToken, paymentMethodId) {
  const pickup = getRandomLocation('pickup');
  const dropoff = getRandomLocation('dropoff');

  // Get estimate
  const estimate = getRideEstimate(accessToken, pickup, dropoff);
  if (!estimate) return;

  sleep(randomSleep(500, 1500));

  // Create ride
  const ride = createRide(accessToken, {
    estimateId: estimate.estimateId,
    pickup: pickup,
    dropoff: dropoff,
    vehicleType: 'economy',
    paymentMethodId: paymentMethodId,
  });

  if (!ride) return;

  sleep(randomSleep(1000, 3000));

  // Cancel ride
  cancelRide(accessToken, ride.rideId, 'Changed my mind - load test');
}
