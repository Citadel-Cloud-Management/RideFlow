import { check } from 'k6';
import http from 'k6/http';
import { Rate, Trend, Counter } from 'k6/metrics';

// Custom metrics
export const authSuccessRate = new Rate('auth_success_rate');
export const rideBookingSuccessRate = new Rate('ride_booking_success_rate');
export const paymentSuccessRate = new Rate('payment_success_rate');
export const wsConnectionSuccessRate = new Rate('ws_connection_success_rate');

export const loginDuration = new Trend('login_duration');
export const rideEstimateDuration = new Trend('ride_estimate_duration');
export const rideCreateDuration = new Trend('ride_create_duration');
export const paymentDuration = new Trend('payment_duration');
export const wsMessageLatency = new Trend('ws_message_latency');

export const totalRidesBooked = new Counter('total_rides_booked');
export const totalPaymentsProcessed = new Counter('total_payments_processed');
export const totalLocationUpdates = new Counter('total_location_updates');

// Environment configuration
export function getConfig() {
  const env = __ENV.TEST_ENV || 'staging';

  const configs = {
    local: {
      baseUrl: __ENV.BASE_URL || 'http://localhost:3000',
      wsUrl: __ENV.WS_URL || 'ws://localhost:3000',
    },
    staging: {
      baseUrl: __ENV.BASE_URL || 'https://api-staging.rideflow.io',
      wsUrl: __ENV.WS_URL || 'wss://ws-staging.rideflow.io',
    },
    production: {
      baseUrl: __ENV.BASE_URL || 'https://api.rideflow.io',
      wsUrl: __ENV.WS_URL || 'wss://ws.rideflow.io',
    },
  };

  return configs[env] || configs.staging;
}

// Generate random test data
export function generateRandomEmail() {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(7);
  return `loadtest-${timestamp}-${random}@rideflow.io`;
}

export function generateRandomPhone() {
  const areaCode = Math.floor(Math.random() * 900) + 100;
  const exchange = Math.floor(Math.random() * 900) + 100;
  const subscriber = Math.floor(Math.random() * 9000) + 1000;
  return `+1${areaCode}${exchange}${subscriber}`;
}

export function getRandomLocation(type = 'pickup') {
  const locations = {
    pickup: [
      { lat: 40.7128, lng: -74.0060, address: '123 Main St, New York, NY' },
      { lat: 34.0522, lng: -118.2437, address: '456 Hollywood Blvd, Los Angeles, CA' },
      { lat: 41.8781, lng: -87.6298, address: '789 Michigan Ave, Chicago, IL' },
      { lat: 29.7604, lng: -95.3698, address: '321 Texas Ave, Houston, TX' },
      { lat: 33.4484, lng: -112.0740, address: '654 Central Ave, Phoenix, AZ' },
    ],
    dropoff: [
      { lat: 40.7580, lng: -73.9855, address: 'Times Square, New York, NY' },
      { lat: 34.1341, lng: -118.3215, address: 'Hollywood Sign, Los Angeles, CA' },
      { lat: 41.8827, lng: -87.6233, address: 'Millennium Park, Chicago, IL' },
      { lat: 29.7174, lng: -95.4028, address: 'Museum District, Houston, TX' },
      { lat: 33.4936, lng: -111.9261, address: 'Old Town Scottsdale, AZ' },
    ],
  };

  const locationList = locations[type] || locations.pickup;
  return locationList[Math.floor(Math.random() * locationList.length)];
}

// HTTP helpers with standard headers
export function getAuthHeaders(token) {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
    'X-Request-ID': `load-test-${Date.now()}-${Math.random().toString(36).substring(7)}`,
    'User-Agent': 'RideFlow-LoadTest/1.0',
  };
}

export function getBaseHeaders() {
  return {
    'Content-Type': 'application/json',
    'X-Request-ID': `load-test-${Date.now()}-${Math.random().toString(36).substring(7)}`,
    'User-Agent': 'RideFlow-LoadTest/1.0',
  };
}

// Response validation helpers
export function validateResponse(response, expectedStatus = 200, description = 'request') {
  const checks = {};
  checks[`${description} status is ${expectedStatus}`] = response.status === expectedStatus;
  checks[`${description} has body`] = response.body && response.body.length > 0;

  if (response.status === expectedStatus) {
    try {
      const body = JSON.parse(response.body);
      checks[`${description} has valid JSON`] = typeof body === 'object';
    } catch (e) {
      checks[`${description} has valid JSON`] = false;
    }
  }

  return check(response, checks);
}

export function parseJsonResponse(response) {
  try {
    return JSON.parse(response.body);
  } catch (e) {
    console.error(`Failed to parse JSON response: ${e.message}`);
    return null;
  }
}

// Sleep with random jitter
export function randomSleep(minMs, maxMs) {
  const sleepTime = minMs + Math.random() * (maxMs - minMs);
  return sleepTime / 1000; // k6 sleep expects seconds
}

// Error handling wrapper
export function safeRequest(requestFn, fallbackValue = null) {
  try {
    return requestFn();
  } catch (error) {
    console.error(`Request failed: ${error.message}`);
    return fallbackValue;
  }
}

// Generate credit card test data
export function generateTestCreditCard() {
  const cards = [
    { number: '4111111111111111', brand: 'visa' },
    { number: '5555555555554444', brand: 'mastercard' },
    { number: '378282246310005', brand: 'amex' },
  ];

  const card = cards[Math.floor(Math.random() * cards.length)];

  return {
    number: card.number,
    brand: card.brand,
    exp_month: 12,
    exp_year: 2028,
    cvc: '123',
  };
}

// Vehicle types for ride requests
export function getRandomVehicleType() {
  const types = ['economy', 'comfort', 'premium', 'xl', 'pool'];
  return types[Math.floor(Math.random() * types.length)];
}

// Thresholds helper
export function getStandardThresholds() {
  return {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    http_req_failed: ['rate<0.01'],
    http_req_waiting: ['p(95)<400'],
    auth_success_rate: ['rate>0.95'],
    ride_booking_success_rate: ['rate>0.90'],
    payment_success_rate: ['rate>0.99'],
  };
}
