/**
 * Custom Check Functions for K6 Load Tests
 * Provides reusable validation checks
 */

import { check } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

// Custom metrics
export const rideCompletionRate = new Rate('ride_completion_rate');
export const driverMatchTime = new Trend('driver_match_time');
export const paymentSuccessRate = new Rate('payment_success_rate');
export const websocketMessageLatency = new Trend('websocket_message_latency');
export const authFailures = new Counter('auth_failures');
export const apiErrors = new Counter('api_errors');

/**
 * Standard HTTP response checks
 * @param {Object} response - HTTP response object
 * @param {number} expectedStatus - Expected status code
 * @param {string} operation - Operation name for tagging
 * @returns {boolean} Check result
 */
export function checkResponse(response, expectedStatus = 200, operation = 'request') {
  const result = check(response, {
    [`${operation} status is ${expectedStatus}`]: (r) => r.status === expectedStatus,
    [`${operation} response time < 1s`]: (r) => r.timings.duration < 1000,
    [`${operation} has valid response`]: (r) => {
      try {
        return r.json() !== undefined;
      } catch (e) {
        return false;
      }
    },
  });

  if (!result) {
    apiErrors.add(1);
  }

  return result;
}

/**
 * Check authentication response
 * @param {Object} response - HTTP response object
 * @returns {Object} Check results with tokens
 */
export function checkAuthResponse(response) {
  const checks = check(response, {
    'auth status is 200 or 201': (r) => r.status === 200 || r.status === 201,
    'auth returns access token': (r) => {
      try {
        const body = r.json();
        return body && typeof body.accessToken === 'string' && body.accessToken.length > 0;
      } catch (e) {
        return false;
      }
    },
    'auth returns refresh token': (r) => {
      try {
        const body = r.json();
        return body && typeof body.refreshToken === 'string' && body.refreshToken.length > 0;
      } catch (e) {
        return false;
      }
    },
    'auth returns user data': (r) => {
      try {
        const body = r.json();
        return body && body.user && body.user.id;
      } catch (e) {
        return false;
      }
    },
  });

  if (!checks) {
    authFailures.add(1);
  }

  try {
    const body = response.json();
    return {
      success: checks,
      accessToken: body?.accessToken,
      refreshToken: body?.refreshToken,
      user: body?.user,
    };
  } catch (e) {
    return { success: false };
  }
}

/**
 * Check ride creation response
 * @param {Object} response - HTTP response object
 * @returns {Object} Check results with ride data
 */
export function checkRideCreation(response) {
  const checks = check(response, {
    'ride creation status is 201': (r) => r.status === 201,
    'ride has ID': (r) => {
      try {
        const body = r.json();
        return body && body.ride && body.ride.id;
      } catch (e) {
        return false;
      }
    },
    'ride has status': (r) => {
      try {
        const body = r.json();
        return body && body.ride && body.ride.status;
      } catch (e) {
        return false;
      }
    },
    'ride has estimated fare': (r) => {
      try {
        const body = r.json();
        return body && body.ride && body.ride.estimatedFare > 0;
      } catch (e) {
        return false;
      }
    },
  });

  try {
    const body = response.json();
    return {
      success: checks,
      rideId: body?.ride?.id,
      ride: body?.ride,
    };
  } catch (e) {
    return { success: false };
  }
}

/**
 * Check driver matching response
 * @param {Object} response - HTTP response object
 * @param {number} matchStartTime - When matching started (ms)
 * @returns {Object} Check results with driver data
 */
export function checkDriverMatch(response, matchStartTime) {
  const matchDuration = Date.now() - matchStartTime;
  driverMatchTime.add(matchDuration);

  const checks = check(response, {
    'driver match status is 200': (r) => r.status === 200,
    'driver match time < 10s': () => matchDuration < 10000,
    'driver assigned': (r) => {
      try {
        const body = r.json();
        return body && body.driver && body.driver.id;
      } catch (e) {
        return false;
      }
    },
    'driver has location': (r) => {
      try {
        const body = r.json();
        return body && body.driver && body.driver.currentLocation;
      } catch (e) {
        return false;
      }
    },
  });

  try {
    const body = response.json();
    return {
      success: checks,
      driverId: body?.driver?.id,
      driver: body?.driver,
      matchDuration,
    };
  } catch (e) {
    return { success: false };
  }
}

/**
 * Check payment processing response
 * @param {Object} response - HTTP response object
 * @returns {Object} Check results with payment data
 */
export function checkPayment(response) {
  const checks = check(response, {
    'payment status is 200': (r) => r.status === 200,
    'payment successful': (r) => {
      try {
        const body = r.json();
        return body && (body.status === 'success' || body.status === 'completed');
      } catch (e) {
        return false;
      }
    },
    'payment has transaction ID': (r) => {
      try {
        const body = r.json();
        return body && body.transactionId;
      } catch (e) {
        return false;
      }
    },
    'payment amount valid': (r) => {
      try {
        const body = r.json();
        return body && body.amount > 0;
      } catch (e) {
        return false;
      }
    },
  });

  paymentSuccessRate.add(checks);

  try {
    const body = response.json();
    return {
      success: checks,
      transactionId: body?.transactionId,
      payment: body,
    };
  } catch (e) {
    return { success: false };
  }
}

/**
 * Check ride completion
 * @param {Object} response - HTTP response object
 * @returns {boolean} Check result
 */
export function checkRideCompletion(response) {
  const checks = check(response, {
    'ride completion status is 200': (r) => r.status === 200,
    'ride status is completed': (r) => {
      try {
        const body = r.json();
        return body && body.ride && body.ride.status === 'completed';
      } catch (e) {
        return false;
      }
    },
    'ride has final fare': (r) => {
      try {
        const body = r.json();
        return body && body.ride && body.ride.finalFare > 0;
      } catch (e) {
        return false;
      }
    },
    'ride has duration': (r) => {
      try {
        const body = r.json();
        return body && body.ride && body.ride.duration > 0;
      } catch (e) {
        return false;
      }
    },
  });

  rideCompletionRate.add(checks);
  return checks;
}

/**
 * Check location update response
 * @param {Object} response - HTTP response object
 * @returns {boolean} Check result
 */
export function checkLocationUpdate(response) {
  return check(response, {
    'location update status is 200': (r) => r.status === 200,
    'location update fast (<100ms)': (r) => r.timings.duration < 100,
  });
}

/**
 * Check fare estimate response
 * @param {Object} response - HTTP response object
 * @returns {Object} Check results with fare data
 */
export function checkFareEstimate(response) {
  const checks = check(response, {
    'fare estimate status is 200': (r) => r.status === 200,
    'has base fare': (r) => {
      try {
        const body = r.json();
        return body && body.estimate && body.estimate.baseFare >= 0;
      } catch (e) {
        return false;
      }
    },
    'has total fare': (r) => {
      try {
        const body = r.json();
        return body && body.estimate && body.estimate.totalFare > 0;
      } catch (e) {
        return false;
      }
    },
    'has distance': (r) => {
      try {
        const body = r.json();
        return body && body.estimate && body.estimate.distance > 0;
      } catch (e) {
        return false;
      }
    },
    'has duration': (r) => {
      try {
        const body = r.json();
        return body && body.estimate && body.estimate.estimatedDuration > 0;
      } catch (e) {
        return false;
      }
    },
  });

  try {
    const body = response.json();
    return {
      success: checks,
      estimate: body?.estimate,
    };
  } catch (e) {
    return { success: false };
  }
}

/**
 * Check WebSocket connection
 * @param {Object} wsResponse - WebSocket response
 * @returns {boolean} Check result
 */
export function checkWebSocket(wsResponse) {
  return check(wsResponse, {
    'websocket status is 101': (r) => r && r.status === 101,
  });
}

/**
 * Check WebSocket message
 * @param {Object} message - WebSocket message
 * @param {number} sentTime - When message was sent
 * @returns {boolean} Check result
 */
export function checkWebSocketMessage(message, sentTime = null) {
  const checks = {
    'websocket message received': () => message !== null && message !== undefined,
    'websocket message has type': () => message && message.type,
    'websocket message has data': () => message && message.data,
  };

  if (sentTime) {
    const latency = Date.now() - sentTime;
    websocketMessageLatency.add(latency);
    checks['websocket latency < 500ms'] = () => latency < 500;
  }

  return check(message, checks);
}

/**
 * Check driver status update
 * @param {Object} response - HTTP response object
 * @returns {boolean} Check result
 */
export function checkDriverStatus(response) {
  return check(response, {
    'driver status update is 200': (r) => r.status === 200,
    'status updated successfully': (r) => {
      try {
        const body = r.json();
        return body && body.driver && body.driver.status;
      } catch (e) {
        return false;
      }
    },
  });
}

/**
 * Check error response
 * @param {Object} response - HTTP response object
 * @param {number} expectedStatus - Expected error status
 * @returns {boolean} Check result
 */
export function checkErrorResponse(response, expectedStatus) {
  return check(response, {
    [`error status is ${expectedStatus}`]: (r) => r.status === expectedStatus,
    'error has message': (r) => {
      try {
        const body = r.json();
        return body && (body.error || body.message);
      } catch (e) {
        return false;
      }
    },
  });
}

/**
 * Check pagination response
 * @param {Object} response - HTTP response object
 * @returns {boolean} Check result
 */
export function checkPagination(response) {
  return check(response, {
    'pagination status is 200': (r) => r.status === 200,
    'has data array': (r) => {
      try {
        const body = r.json();
        return body && Array.isArray(body.data);
      } catch (e) {
        return false;
      }
    },
    'has pagination meta': (r) => {
      try {
        const body = r.json();
        return body && body.meta && typeof body.meta.total === 'number';
      } catch (e) {
        return false;
      }
    },
  });
}

/**
 * Validate response schema
 * @param {Object} data - Response data
 * @param {Object} schema - Expected schema
 * @returns {boolean} Validation result
 */
export function validateSchema(data, schema) {
  try {
    for (const [key, type] of Object.entries(schema)) {
      if (!(key in data)) {
        console.error(`Missing field: ${key}`);
        return false;
      }

      if (typeof data[key] !== type) {
        console.error(`Invalid type for ${key}: expected ${type}, got ${typeof data[key]}`);
        return false;
      }
    }
    return true;
  } catch (e) {
    console.error(`Schema validation error: ${e.message}`);
    return false;
  }
}

export default {
  checkResponse,
  checkAuthResponse,
  checkRideCreation,
  checkDriverMatch,
  checkPayment,
  checkRideCompletion,
  checkLocationUpdate,
  checkFareEstimate,
  checkWebSocket,
  checkWebSocketMessage,
  checkDriverStatus,
  checkErrorResponse,
  checkPagination,
  validateSchema,
  // Metrics
  rideCompletionRate,
  driverMatchTime,
  paymentSuccessRate,
  websocketMessageLatency,
  authFailures,
  apiErrors,
};
