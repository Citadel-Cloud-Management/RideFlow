/**
 * k6 Thresholds - Service Level Objectives (SLOs)
 * Defines performance acceptance criteria for RideFlow
 */

import { performanceBudgets } from './config.js';

/**
 * HTTP Request Thresholds
 * Applied to all HTTP requests unless overridden
 */
export const httpThresholds = {
  // Response time thresholds
  'http_req_duration': [
    `p(95)<${performanceBudgets.apiResponseTime.p95}`,
    `p(99)<${performanceBudgets.apiResponseTime.p99}`,
    'p(50)<200', // Median under 200ms
  ],

  // Success rate
  'http_req_failed': [
    `rate<${performanceBudgets.errorRate}`,
  ],

  // Request rate (requests per second)
  'http_reqs': ['rate>10'],

  // Waiting time (time to first byte)
  'http_req_waiting': ['p(95)<400'],

  // Connection time
  'http_req_connecting': ['p(95)<100'],

  // TLS handshake time
  'http_req_tls_handshaking': ['p(95)<200'],
};

/**
 * WebSocket Thresholds
 */
export const wsThresholds = {
  'ws_connecting': [
    `p(95)<${performanceBudgets.wsConnectionTime.p95}`,
  ],
  'ws_session_duration': ['p(95)<60000'], // Sessions last at least 1 minute
  'ws_msgs_sent': ['count>100'],
  'ws_msgs_received': ['count>100'],
};

/**
 * Custom Metrics Thresholds
 */
export const customThresholds = {
  // Authentication flow
  'auth_login_duration': ['p(95)<800'],
  'auth_token_refresh_duration': ['p(95)<300'],
  'auth_success_rate': ['rate>0.99'],

  // Ride booking flow
  'ride_request_duration': ['p(95)<1000'],
  'ride_match_duration': ['p(95)<5000'], // Driver matching should be fast
  'ride_acceptance_duration': ['p(95)<2000'],
  'ride_completion_duration': ['p(95)<1000'],
  'ride_booking_success_rate': ['rate>0.95'], // 95% of rides should complete

  // Driver operations
  'driver_location_update_duration': ['p(95)<300'],
  'driver_availability_toggle_duration': ['p(95)<500'],
  'driver_location_update_rate': ['rate>1'], // At least 1 update/sec aggregate

  // Payment processing
  'payment_processing_duration': ['p(95)<2000'],
  'payment_success_rate': ['rate>0.98'],
  'refund_processing_duration': ['p(95)<3000'],

  // Pricing calculations
  'price_calculation_duration': ['p(95)<500'],
  'surge_calculation_duration': ['p(95)<800'],

  // Real-time updates
  'notification_delivery_duration': ['p(95)<500'],
  'location_update_latency': ['p(95)<200'],

  // Database operations
  'db_query_duration': ['p(95)<100'],
  'cache_hit_rate': ['rate>0.80'], // 80% cache hit rate

  // System health
  'error_rate': [`rate<${performanceBudgets.errorRate}`],
  'success_rate': [`rate>${performanceBudgets.successRate}`],
};

/**
 * Scenario-specific thresholds
 */
export const scenarioThresholds = {
  authFlow: {
    ...httpThresholds,
    'auth_login_duration': ['p(95)<800'],
    'auth_success_rate': ['rate>0.99'],
  },

  rideBooking: {
    ...httpThresholds,
    'ride_request_duration': ['p(95)<1000'],
    'ride_match_duration': ['p(95)<5000'],
    'ride_booking_success_rate': ['rate>0.95'],
  },

  driverOperations: {
    ...httpThresholds,
    'driver_location_update_duration': ['p(95)<300'],
    'driver_availability_toggle_duration': ['p(95)<500'],
  },

  paymentFlow: {
    ...httpThresholds,
    'payment_processing_duration': ['p(95)<2000'],
    'payment_success_rate': ['rate>0.98'],
  },

  surgePricing: {
    ...httpThresholds,
    'price_calculation_duration': ['p(95)<500'],
    'surge_calculation_duration': ['p(95)<800'],
  },

  realTimeUpdates: {
    ...wsThresholds,
    'notification_delivery_duration': ['p(95)<500'],
    'location_update_latency': ['p(95)<200'],
  },
};

/**
 * Get thresholds for a specific scenario
 */
export function getThresholds(scenario) {
  return scenarioThresholds[scenario] || httpThresholds;
}

/**
 * Combined thresholds for full system test
 */
export const systemThresholds = {
  ...httpThresholds,
  ...wsThresholds,
  ...customThresholds,
};

export default {
  httpThresholds,
  wsThresholds,
  customThresholds,
  scenarioThresholds,
  getThresholds,
  systemThresholds,
};
