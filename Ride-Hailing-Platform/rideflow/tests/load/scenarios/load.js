/**
 * Load Test Scenario
 * Normal expected load simulation (100 users)
 * Purpose: Verify system handles typical production load
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { randomIntBetween, randomItem } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';
import { config, endpoints, headers, getAuthHeaders, defaultThresholds } from '../config.js';
import { setupAuth } from '../utils/auth.js';
import { generateRideRequest, generatePaymentData, getRandomLocation } from '../utils/data.js';

// Custom metrics
const loadTestSuccessRate = new Rate('load_test_success_rate');
const userJourneyDuration = new Trend('user_journey_duration', true);
const transactionsPerSecond = new Counter('transactions_per_second');
const activeUsers = new Counter('active_users');

// Load test configuration
export const options = {
  scenarios: {
    // Ramping up to 100 users
    normal_load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 50 },   // Ramp up to 50 users
        { duration: '3m', target: 100 },  // Ramp up to 100 users
        { duration: '5m', target: 100 },  // Stay at 100 users
        { duration: '2m', target: 50 },   // Ramp down to 50
        { duration: '1m', target: 0 },    // Ramp down to 0
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    ...defaultThresholds,
    load_test_success_rate: ['rate>0.95'], // 95% success rate
    user_journey_duration: ['p(95)<10000'], // 95% complete journey in 10s
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    http_req_failed: ['rate<0.02'], // Less than 2% failure
  },
};

// Store tokens
const vuTokens = {};

// Setup
export function setup() {
  console.log('=================================');
  console.log('LOAD TEST - Normal Load (100 VUs)');
  console.log('=================================');
  console.log(`Target: ${config.apiGatewayUrl}`);
  console.log(`Duration: ~13 minutes`);
  console.log(`Peak VUs: 100`);
  console.log('');

  // Verify service health
  const healthResponse = http.get(`${config.apiGatewayUrl}${endpoints.health}`);
  if (healthResponse.status !== 200) {
    console.warn(`Warning: Health check returned ${healthResponse.status}`);
  }

  return {
    startTime: new Date().toISOString(),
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

// Main load test - simulates real user behavior patterns
export default function () {
  activeUsers.add(1);
  const journeyStart = Date.now();

  // Randomly select user journey type based on realistic distribution
  const journeyType = randomItem([
    'rider_booking',      // 40%
    'rider_booking',
    'rider_booking',
    'rider_booking',
    'driver_activity',    // 25%
    'driver_activity',
    'browse_only',        // 20%
    'browse_only',
    'payment_management', // 15%
  ]);

  switch (journeyType) {
    case 'rider_booking':
      riderBookingJourney();
      break;
    case 'driver_activity':
      driverActivityJourney();
      break;
    case 'browse_only':
      browseOnlyJourney();
      break;
    case 'payment_management':
      paymentManagementJourney();
      break;
  }

  userJourneyDuration.add(Date.now() - journeyStart);
  transactionsPerSecond.add(1);

  // Think time between journeys
  sleep(randomIntBetween(5, 15));
}

// Rider booking journey
function riderBookingJourney() {
  const token = getVuToken('rider');
  if (!token) {
    loadTestSuccessRate.add(0);
    return;
  }

  const authHeaders = getAuthHeaders(token);

  group('Rider Booking Journey', () => {
    // Step 1: Check available vehicle types / get estimate
    const rideRequest = generateRideRequest('nyc');

    const estimateResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.ride.estimate}`,
      JSON.stringify({
        pickup: rideRequest.pickup,
        dropoff: rideRequest.dropoff,
        vehicleType: rideRequest.vehicleType,
      }),
      {
        headers: authHeaders,
        tags: { name: 'load_estimate' },
      }
    );

    const estimateSuccess = check(estimateResponse, {
      'estimate succeeds': (r) => r.status === 200,
    });

    if (!estimateSuccess) {
      loadTestSuccessRate.add(0);
      return;
    }

    sleep(randomIntBetween(2, 5)); // User reviews estimate

    // Step 2: Book the ride
    const bookingResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.ride.create}`,
      JSON.stringify(rideRequest),
      {
        headers: authHeaders,
        tags: { name: 'load_book_ride' },
      }
    );

    const bookingSuccess = check(bookingResponse, {
      'booking succeeds': (r) => r.status === 200 || r.status === 201,
    });

    if (!bookingSuccess) {
      loadTestSuccessRate.add(0);
      return;
    }

    let rideId;
    try {
      const body = JSON.parse(bookingResponse.body);
      rideId = body.id || body.rideId;
    } catch {
      loadTestSuccessRate.add(0);
      return;
    }

    sleep(randomIntBetween(2, 5)); // Wait for driver

    // Step 3: Check ride status a few times
    for (let i = 0; i < 3; i++) {
      const statusResponse = http.get(
        `${config.apiGatewayUrl}${endpoints.ride.get(rideId)}`,
        {
          headers: authHeaders,
          tags: { name: 'load_ride_status' },
        }
      );

      check(statusResponse, {
        'status check succeeds': (r) => r.status === 200,
      });

      sleep(randomIntBetween(3, 8));
    }

    // 30% chance to cancel
    if (Math.random() < 0.3) {
      const cancelResponse = http.post(
        `${config.apiGatewayUrl}${endpoints.ride.cancel(rideId)}`,
        JSON.stringify({ reason: 'Changed plans' }),
        {
          headers: authHeaders,
          tags: { name: 'load_cancel_ride' },
        }
      );

      check(cancelResponse, {
        'cancel succeeds': (r) => r.status === 200 || r.status === 204,
      });
    }

    loadTestSuccessRate.add(1);
  });
}

// Driver activity journey
function driverActivityJourney() {
  const token = getVuToken('driver');
  if (!token) {
    loadTestSuccessRate.add(0);
    return;
  }

  const authHeaders = getAuthHeaders(token);
  const location = getRandomLocation('nyc');

  group('Driver Activity Journey', () => {
    // Step 1: Go online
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
        tags: { name: 'load_driver_online' },
      }
    );

    const onlineSuccess = check(onlineResponse, {
      'go online succeeds': (r) => r.status === 200 || r.status === 201,
    });

    if (!onlineSuccess) {
      loadTestSuccessRate.add(0);
      return;
    }

    // Step 2: Send location updates
    const updateCount = randomIntBetween(5, 10);
    for (let i = 0; i < updateCount; i++) {
      const locationResponse = http.post(
        `${config.apiGatewayUrl}${endpoints.driver.location}`,
        JSON.stringify({
          latitude: location.lat + (Math.random() - 0.5) * 0.01,
          longitude: location.lng + (Math.random() - 0.5) * 0.01,
          heading: randomIntBetween(0, 360),
          speed: randomIntBetween(0, 40),
        }),
        {
          headers: authHeaders,
          tags: { name: 'load_driver_location' },
        }
      );

      check(locationResponse, {
        'location update succeeds': (r) =>
          r.status === 200 || r.status === 201 || r.status === 204,
      });

      sleep(randomIntBetween(5, 10));
    }

    // Step 3: Go offline
    const offlineResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.driver.available}`,
      JSON.stringify({ available: false }),
      {
        headers: authHeaders,
        tags: { name: 'load_driver_offline' },
      }
    );

    check(offlineResponse, {
      'go offline succeeds': (r) => r.status === 200 || r.status === 201,
    });

    loadTestSuccessRate.add(1);
  });
}

// Browse only journey (checking prices, history, etc.)
function browseOnlyJourney() {
  const token = getVuToken('rider');
  if (!token) {
    loadTestSuccessRate.add(0);
    return;
  }

  const authHeaders = getAuthHeaders(token);

  group('Browse Only Journey', () => {
    // Check multiple estimates
    const estimateCount = randomIntBetween(2, 5);
    for (let i = 0; i < estimateCount; i++) {
      const rideRequest = generateRideRequest('nyc');

      const estimateResponse = http.post(
        `${config.apiGatewayUrl}${endpoints.ride.estimate}`,
        JSON.stringify({
          pickup: rideRequest.pickup,
          dropoff: rideRequest.dropoff,
          vehicleType: rideRequest.vehicleType,
        }),
        {
          headers: authHeaders,
          tags: { name: 'load_browse_estimate' },
        }
      );

      check(estimateResponse, {
        'browse estimate succeeds': (r) => r.status === 200,
      });

      sleep(randomIntBetween(3, 8));
    }

    // Check ride history
    const historyResponse = http.get(
      `${config.apiGatewayUrl}${endpoints.ride.history}?limit=10`,
      {
        headers: authHeaders,
        tags: { name: 'load_browse_history' },
      }
    );

    check(historyResponse, {
      'browse history succeeds': (r) => r.status === 200,
    });

    loadTestSuccessRate.add(1);
  });
}

// Payment management journey
function paymentManagementJourney() {
  const token = getVuToken('rider');
  if (!token) {
    loadTestSuccessRate.add(0);
    return;
  }

  const authHeaders = getAuthHeaders(token);

  group('Payment Management Journey', () => {
    // Check payment methods
    const methodsResponse = http.get(
      `${config.apiGatewayUrl}${endpoints.payment.methods}`,
      {
        headers: authHeaders,
        tags: { name: 'load_payment_methods' },
      }
    );

    check(methodsResponse, {
      'get payment methods succeeds': (r) => r.status === 200,
    });

    sleep(randomIntBetween(2, 5));

    // Check payment history
    const historyResponse = http.get(
      `${config.apiGatewayUrl}${endpoints.payment.history}?limit=20`,
      {
        headers: authHeaders,
        tags: { name: 'load_payment_history' },
      }
    );

    check(historyResponse, {
      'get payment history succeeds': (r) => r.status === 200,
    });

    loadTestSuccessRate.add(1);
  });
}

// Teardown
export function teardown(data) {
  console.log('');
  console.log('=================================');
  console.log('LOAD TEST COMPLETE');
  console.log('=================================');
  console.log(`Started: ${data.startTime}`);
  console.log(`Finished: ${new Date().toISOString()}`);
  console.log('');
  console.log('Review metrics to ensure system handled normal load.');
}
