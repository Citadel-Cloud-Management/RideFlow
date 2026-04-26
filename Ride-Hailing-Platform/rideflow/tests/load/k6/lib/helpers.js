/**
 * k6 Helper Utilities
 * Shared helper functions for load tests
 */

import { check, sleep } from 'k6';
import { Rate, Counter, Trend } from 'k6/metrics';
import http from 'k6/http';

/**
 * Sleep with random jitter to simulate realistic user behavior
 */
export function sleepWithJitter(baseSeconds, jitterPercent = 0.3) {
  const jitter = baseSeconds * jitterPercent;
  const sleepTime = baseSeconds + (Math.random() * 2 - 1) * jitter;
  sleep(Math.max(0.1, sleepTime));
}

/**
 * Generate random value between min and max
 */
export function randomBetween(min, max) {
  return Math.random() * (max - min) + min;
}

/**
 * Pick random item from array
 */
export function randomItem(array) {
  return array[Math.floor(Math.random() * array.length)];
}

/**
 * Generate UUID v4
 */
export function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

/**
 * Create standardized HTTP headers
 */
export function createHeaders(token = null, additionalHeaders = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'User-Agent': 'k6-load-test',
    ...additionalHeaders,
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  return headers;
}

/**
 * Enhanced check with custom metrics
 */
export function enhancedCheck(response, checks, metricName = null) {
  const result = check(response, checks);

  if (metricName) {
    const successRate = new Rate(`${metricName}_success_rate`);
    successRate.add(result);
  }

  return result;
}

/**
 * Retry logic for flaky endpoints
 */
export function retryRequest(requestFn, maxRetries = 3, backoffMs = 1000) {
  let lastResponse;

  for (let i = 0; i < maxRetries; i++) {
    lastResponse = requestFn();

    if (lastResponse.status >= 200 && lastResponse.status < 300) {
      return lastResponse;
    }

    if (i < maxRetries - 1) {
      sleep(backoffMs / 1000);
      backoffMs *= 2; // Exponential backoff
    }
  }

  return lastResponse;
}

/**
 * Parse JSON response safely
 */
export function parseJsonResponse(response) {
  try {
    return JSON.parse(response.body);
  } catch (e) {
    console.error(`Failed to parse JSON response: ${e.message}`);
    console.error(`Response body: ${response.body}`);
    return null;
  }
}

/**
 * Common response checks
 */
export const commonChecks = {
  is200: (r) => r.status === 200,
  is201: (r) => r.status === 201,
  is2xx: (r) => r.status >= 200 && r.status < 300,
  is4xx: (r) => r.status >= 400 && r.status < 500,
  is5xx: (r) => r.status >= 500,
  hasBody: (r) => r.body && r.body.length > 0,
  isJson: (r) => r.headers['Content-Type'] && r.headers['Content-Type'].includes('application/json'),
  responseTimeLt: (ms) => (r) => r.timings.duration < ms,
};

/**
 * Create common check combinations
 */
export function successChecks(additionalChecks = {}) {
  return {
    'status is 2xx': commonChecks.is2xx,
    'has response body': commonChecks.hasBody,
    'response is JSON': commonChecks.isJson,
    ...additionalChecks,
  };
}

/**
 * Think time - simulate user reading/processing
 */
export function thinkTime(min = 1, max = 5) {
  sleepWithJitter(randomBetween(min, max), 0.2);
}

/**
 * Format error message for logging
 */
export function formatError(response, context = '') {
  return `[${context}] Status: ${response.status}, Body: ${response.body.substring(0, 200)}`;
}

/**
 * Batch requests helper
 */
export function batchRequests(requests) {
  const responses = http.batch(requests);
  return Array.isArray(responses) ? responses : [responses];
}

/**
 * Create a custom metric
 */
export function createMetric(name, type = 'trend', isTime = true) {
  const metrics = {
    trend: () => new Trend(name, isTime),
    rate: () => new Rate(name),
    counter: () => new Counter(name),
  };

  return metrics[type] ? metrics[type]() : new Trend(name, isTime);
}

/**
 * Tag executor information for better analysis
 */
export function getExecutorTags() {
  return {
    scenario: __ENV.SCENARIO || 'default',
    test_run_id: __ENV.TEST_RUN_ID || 'local',
    environment: __ENV.TEST_ENV || 'local',
  };
}

/**
 * Generate realistic timestamps
 */
export function generateTimestamp(offsetMinutes = 0) {
  const now = new Date();
  now.setMinutes(now.getMinutes() + offsetMinutes);
  return now.toISOString();
}

/**
 * Validate response schema
 */
export function validateSchema(data, schema) {
  for (const [key, type] of Object.entries(schema)) {
    if (!(key in data)) {
      return { valid: false, error: `Missing field: ${key}` };
    }

    if (typeof data[key] !== type && type !== 'any') {
      return {
        valid: false,
        error: `Invalid type for ${key}: expected ${type}, got ${typeof data[key]}`
      };
    }
  }

  return { valid: true };
}

/**
 * Calculate percentile from array
 */
export function percentile(arr, p) {
  const sorted = arr.slice().sort((a, b) => a - b);
  const index = Math.ceil(sorted.length * p / 100) - 1;
  return sorted[index];
}

/**
 * Group requests for better organization
 */
export function groupedRequest(name, requestFn) {
  return http.get(`${__ENV.API_URL}${requestFn()}`, {
    tags: { name, ...getExecutorTags() },
  });
}

export default {
  sleepWithJitter,
  randomBetween,
  randomItem,
  generateUUID,
  createHeaders,
  enhancedCheck,
  retryRequest,
  parseJsonResponse,
  commonChecks,
  successChecks,
  thinkTime,
  formatError,
  batchRequests,
  createMetric,
  getExecutorTags,
  generateTimestamp,
  validateSchema,
  percentile,
  groupedRequest,
};
