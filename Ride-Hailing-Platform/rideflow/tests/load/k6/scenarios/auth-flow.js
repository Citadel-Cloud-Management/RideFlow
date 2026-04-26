/**
 * Authentication Flow Load Test
 * Tests: Login, token refresh, logout flows under load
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
  createMetric,
} from '../lib/helpers.js';
import { generateUser, generateEmail } from '../lib/data-generator.js';

// Custom metrics
const loginDuration = new Trend('auth_login_duration', true);
const tokenRefreshDuration = new Trend('auth_token_refresh_duration', true);
const logoutDuration = new Trend('auth_logout_duration', true);
const authSuccessRate = new Rate('auth_success_rate');
const authErrors = new Counter('auth_errors');

// Test configuration
const env = getEnvironment();
const profile = getProfile();

export const options = {
  scenarios: {
    authFlow: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: profile.stages || [
        { duration: '30s', target: 50 },
        { duration: '2m', target: 50 },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: getThresholds('authFlow'),
};

/**
 * Setup function - runs once before test
 */
export function setup() {
  console.log('Starting Authentication Flow Load Test');
  console.log(`Environment: ${__ENV.TEST_ENV || 'local'}`);
  console.log(`Profile: ${__ENV.LOAD_PROFILE || 'load'}`);

  // Pre-generate test users for consistent testing
  const users = [];
  for (let i = 0; i < 100; i++) {
    users.push(generateUser(true));
  }

  return { users };
}

/**
 * Main test function
 */
export default function(data) {
  const user = data.users[__VU % data.users.length];

  // Register user if not exists
  group('User Registration', () => {
    const registerPayload = {
      email: user.email,
      password: user.password,
      firstName: user.firstName,
      lastName: user.lastName,
      phoneNumber: user.phoneNumber,
      role: user.role,
    };

    const registerRes = http.post(
      `${env.authService}/api/auth/register`,
      JSON.stringify(registerPayload),
      { headers: createHeaders() }
    );

    const registerChecks = check(registerRes, {
      'registration status is 201 or 409': (r) => r.status === 201 || r.status === 409,
    });

    if (!registerChecks && registerRes.status !== 409) {
      console.error(`Registration failed: ${registerRes.status} - ${registerRes.body}`);
      authErrors.add(1);
    }

    sleepWithJitter(1, 0.3);
  });

  let authToken = null;
  let refreshToken = null;

  // Login flow
  group('User Login', () => {
    const loginStart = Date.now();

    const loginPayload = {
      email: user.email,
      password: user.password,
    };

    const loginRes = http.post(
      `${env.authService}/api/auth/login`,
      JSON.stringify(loginPayload),
      { headers: createHeaders() }
    );

    const loginSuccess = check(loginRes, successChecks({
      'login successful': (r) => r.status === 200,
      'has access token': (r) => {
        const body = parseJsonResponse(r);
        return body && body.accessToken;
      },
      'has refresh token': (r) => {
        const body = parseJsonResponse(r);
        return body && body.refreshToken;
      },
    }));

    if (loginSuccess) {
      const loginBody = parseJsonResponse(loginRes);
      authToken = loginBody.accessToken;
      refreshToken = loginBody.refreshToken;

      const duration = Date.now() - loginStart;
      loginDuration.add(duration);
      authSuccessRate.add(1);
    } else {
      console.error(`Login failed: ${loginRes.status} - ${loginRes.body}`);
      authSuccessRate.add(0);
      authErrors.add(1);
      return; // Exit if login fails
    }

    sleepWithJitter(2, 0.4);
  });

  // Verify token by accessing protected resource
  group('Access Protected Resource', () => {
    const profileRes = http.get(
      `${env.authService}/api/auth/profile`,
      { headers: createHeaders(authToken) }
    );

    const profileSuccess = check(profileRes, successChecks({
      'profile retrieved': (r) => r.status === 200,
      'user data present': (r) => {
        const body = parseJsonResponse(r);
        return body && body.email === user.email;
      },
    }));

    if (!profileSuccess) {
      authErrors.add(1);
    }

    sleepWithJitter(3, 0.5);
  });

  // Token refresh flow
  group('Token Refresh', () => {
    const refreshStart = Date.now();

    const refreshPayload = {
      refreshToken: refreshToken,
    };

    const refreshRes = http.post(
      `${env.authService}/api/auth/refresh`,
      JSON.stringify(refreshPayload),
      { headers: createHeaders() }
    );

    const refreshSuccess = check(refreshRes, successChecks({
      'refresh successful': (r) => r.status === 200,
      'new access token': (r) => {
        const body = parseJsonResponse(r);
        return body && body.accessToken && body.accessToken !== authToken;
      },
    }));

    if (refreshSuccess) {
      const refreshBody = parseJsonResponse(refreshRes);
      authToken = refreshBody.accessToken;

      const duration = Date.now() - refreshStart;
      tokenRefreshDuration.add(duration);
    } else {
      console.error(`Token refresh failed: ${refreshRes.status}`);
      authErrors.add(1);
    }

    sleepWithJitter(2, 0.3);
  });

  // Password change flow (simulate security-conscious users)
  if (Math.random() < 0.1) { // 10% of users change password
    group('Change Password', () => {
      const changePasswordPayload = {
        currentPassword: user.password,
        newPassword: 'NewTest@123456',
      };

      const changePasswordRes = http.post(
        `${env.authService}/api/auth/change-password`,
        JSON.stringify(changePasswordPayload),
        { headers: createHeaders(authToken) }
      );

      check(changePasswordRes, {
        'password changed': (r) => r.status === 200,
      });

      sleepWithJitter(1, 0.2);
    });
  }

  // Logout flow
  group('User Logout', () => {
    const logoutStart = Date.now();

    const logoutRes = http.post(
      `${env.authService}/api/auth/logout`,
      JSON.stringify({ refreshToken }),
      { headers: createHeaders(authToken) }
    );

    const logoutSuccess = check(logoutRes, {
      'logout successful': (r) => r.status === 200 || r.status === 204,
    });

    if (logoutSuccess) {
      const duration = Date.now() - logoutStart;
      logoutDuration.add(duration);
    } else {
      authErrors.add(1);
    }
  });

  sleepWithJitter(1, 0.5);
}

/**
 * Teardown function - runs once after test
 */
export function teardown(data) {
  console.log('Authentication Flow Load Test completed');
  console.log(`Total test users: ${data.users.length}`);
}
