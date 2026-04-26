/**
 * Authentication Load Test
 * Tests login, registration, token refresh, and logout flows under load
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { randomIntBetween } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';
import { config, endpoints, headers, defaultThresholds, serviceThresholds } from './config.js';
import { login, register, refreshToken, logout, getTestUserCredentials } from './utils/auth.js';

// Custom metrics
const loginDuration = new Trend('login_duration', true);
const registerDuration = new Trend('register_duration', true);
const refreshDuration = new Trend('refresh_duration', true);
const authFailures = new Counter('auth_failures');
const authSuccessRate = new Rate('auth_success_rate');

// Test configuration
export const options = {
  scenarios: {
    // Login stress test
    login_stress: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: 50 },
        { duration: '3m', target: 100 },
        { duration: '2m', target: 100 },
        { duration: '1m', target: 0 },
      ],
      exec: 'loginTest',
      gracefulRampDown: '30s',
    },
    // Registration flow
    registration_flow: {
      executor: 'constant-vus',
      vus: 20,
      duration: '5m',
      exec: 'registrationTest',
      startTime: '30s',
    },
    // Token refresh
    token_refresh: {
      executor: 'constant-arrival-rate',
      rate: 50,
      timeUnit: '1s',
      duration: '5m',
      preAllocatedVUs: 100,
      exec: 'tokenRefreshTest',
      startTime: '1m',
    },
  },
  thresholds: {
    ...defaultThresholds,
    ...serviceThresholds.auth,
    login_duration: ['p(95)<500', 'p(99)<1000'],
    register_duration: ['p(95)<800', 'p(99)<1500'],
    refresh_duration: ['p(95)<200', 'p(99)<400'],
    auth_success_rate: ['rate>0.95'],
  },
};

// Setup function - runs once before the test
export function setup() {
  console.log('Starting Authentication Load Test');
  console.log(`Target: ${config.apiGatewayUrl}`);

  // Verify the service is available
  const healthCheck = http.get(`${config.apiGatewayUrl}${endpoints.health}`);
  if (healthCheck.status !== 200) {
    console.warn(`Health check returned ${healthCheck.status}`);
  }

  return {
    startTime: new Date().toISOString(),
  };
}

// Login stress test
export function loginTest() {
  const vuId = __VU;
  const credentials = getTestUserCredentials(vuId, 'rider');

  group('Login Flow', () => {
    const startTime = Date.now();

    const payload = JSON.stringify({
      email: credentials.email,
      password: credentials.password,
    });

    const response = http.post(
      `${config.apiGatewayUrl}${endpoints.auth.login}`,
      payload,
      {
        headers: headers.json,
        tags: { name: 'login' },
      }
    );

    const duration = Date.now() - startTime;
    loginDuration.add(duration);

    const success = check(response, {
      'login returns 200 or 401': (r) => r.status === 200 || r.status === 401,
      'login response time < 500ms': (r) => r.timings.duration < 500,
      'login has valid response body': (r) => {
        if (r.status === 200) {
          try {
            const body = JSON.parse(r.body);
            return body.accessToken || body.token;
          } catch {
            return false;
          }
        }
        return true; // 401 is acceptable for test users
      },
    });

    if (success && response.status === 200) {
      authSuccessRate.add(1);

      // Verify the token works
      try {
        const body = JSON.parse(response.body);
        const token = body.accessToken || body.token;

        const verifyResponse = http.get(
          `${config.apiGatewayUrl}${endpoints.auth.verify}`,
          {
            headers: {
              ...headers.json,
              Authorization: `Bearer ${token}`,
            },
            tags: { name: 'verify' },
          }
        );

        check(verifyResponse, {
          'token verification succeeds': (r) => r.status === 200,
        });
      } catch (e) {
        console.error(`Token verification failed: ${e.message}`);
      }
    } else {
      authSuccessRate.add(0);
      if (response.status !== 401) {
        authFailures.add(1);
      }
    }
  });

  sleep(randomIntBetween(config.thinkTime.min, config.thinkTime.max));
}

// Registration test
export function registrationTest() {
  const uniqueId = `${__VU}_${__ITER}_${Date.now()}`;

  group('Registration Flow', () => {
    const startTime = Date.now();

    const userData = {
      email: `loadtest_${uniqueId}@rideflow.test`,
      password: `LoadTest123!${uniqueId}`,
      firstName: 'Load',
      lastName: `Test${uniqueId}`,
      phone: `+1555${String(Math.floor(Math.random() * 10000000)).padStart(7, '0')}`,
      role: 'rider',
    };

    const payload = JSON.stringify(userData);

    const response = http.post(
      `${config.apiGatewayUrl}${endpoints.auth.register}`,
      payload,
      {
        headers: headers.json,
        tags: { name: 'register' },
      }
    );

    const duration = Date.now() - startTime;
    registerDuration.add(duration);

    const success = check(response, {
      'registration returns 201 or 200 or 409': (r) =>
        r.status === 201 || r.status === 200 || r.status === 409,
      'registration response time < 1000ms': (r) => r.timings.duration < 1000,
      'registration has user data on success': (r) => {
        if (r.status === 201 || r.status === 200) {
          try {
            const body = JSON.parse(r.body);
            return body.user || body.id || body.email;
          } catch {
            return false;
          }
        }
        return true;
      },
    });

    if (success && (response.status === 201 || response.status === 200)) {
      authSuccessRate.add(1);

      // Try to login with the new account
      const loginPayload = JSON.stringify({
        email: userData.email,
        password: userData.password,
      });

      const loginResponse = http.post(
        `${config.apiGatewayUrl}${endpoints.auth.login}`,
        loginPayload,
        {
          headers: headers.json,
          tags: { name: 'login_after_register' },
        }
      );

      check(loginResponse, {
        'can login after registration': (r) => r.status === 200,
      });
    } else {
      authSuccessRate.add(response.status === 409 ? 1 : 0);
      if (response.status !== 409) {
        authFailures.add(1);
      }
    }
  });

  sleep(randomIntBetween(2, 5));
}

// Token refresh test
export function tokenRefreshTest() {
  const vuId = __VU;
  const credentials = getTestUserCredentials(vuId, 'rider');

  group('Token Refresh Flow', () => {
    // First login to get tokens
    const loginPayload = JSON.stringify({
      email: credentials.email,
      password: credentials.password,
    });

    const loginResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.auth.login}`,
      loginPayload,
      {
        headers: headers.json,
        tags: { name: 'login_for_refresh' },
      }
    );

    if (loginResponse.status !== 200) {
      return;
    }

    let refreshTokenValue;
    try {
      const body = JSON.parse(loginResponse.body);
      refreshTokenValue = body.refreshToken;
    } catch {
      return;
    }

    if (!refreshTokenValue) {
      return;
    }

    // Wait a bit then refresh
    sleep(1);

    const startTime = Date.now();
    const refreshPayload = JSON.stringify({
      refreshToken: refreshTokenValue,
    });

    const refreshResponse = http.post(
      `${config.apiGatewayUrl}${endpoints.auth.refresh}`,
      refreshPayload,
      {
        headers: headers.json,
        tags: { name: 'refresh' },
      }
    );

    const duration = Date.now() - startTime;
    refreshDuration.add(duration);

    const success = check(refreshResponse, {
      'refresh returns 200': (r) => r.status === 200,
      'refresh response time < 300ms': (r) => r.timings.duration < 300,
      'refresh returns new token': (r) => {
        try {
          const body = JSON.parse(r.body);
          return body.accessToken || body.token;
        } catch {
          return false;
        }
      },
    });

    if (success) {
      authSuccessRate.add(1);
    } else {
      authSuccessRate.add(0);
      authFailures.add(1);
    }
  });

  sleep(randomIntBetween(1, 2));
}

// Full auth lifecycle test
export default function () {
  const uniqueId = `${__VU}_${__ITER}_${Date.now()}`;
  const userData = {
    email: `lifecycle_${uniqueId}@rideflow.test`,
    password: `Lifecycle123!${uniqueId}`,
    firstName: 'Lifecycle',
    lastName: `User${uniqueId}`,
    phone: `+1555${String(Math.floor(Math.random() * 10000000)).padStart(7, '0')}`,
    role: 'rider',
  };

  group('Full Auth Lifecycle', () => {
    // 1. Register
    const registerResponse = register(userData);
    check(registerResponse, {
      'lifecycle: registration successful': (r) => r !== null,
    });

    if (!registerResponse) {
      return;
    }

    sleep(1);

    // 2. Login
    const authResponse = login(userData.email, userData.password);
    check(authResponse, {
      'lifecycle: login successful': (r) => r !== null && r.accessToken,
    });

    if (!authResponse || !authResponse.accessToken) {
      return;
    }

    sleep(1);

    // 3. Verify token
    const verifyResponse = http.get(
      `${config.apiGatewayUrl}${endpoints.auth.verify}`,
      {
        headers: {
          ...headers.json,
          Authorization: `Bearer ${authResponse.accessToken}`,
        },
        tags: { name: 'verify_lifecycle' },
      }
    );

    check(verifyResponse, {
      'lifecycle: token verification successful': (r) => r.status === 200,
    });

    sleep(1);

    // 4. Refresh token
    if (authResponse.refreshToken) {
      const newTokens = refreshToken(authResponse.refreshToken);
      check(newTokens, {
        'lifecycle: token refresh successful': (r) => r !== null && r.accessToken,
      });
    }

    sleep(1);

    // 5. Logout
    const logoutSuccess = logout(authResponse.accessToken);
    check(logoutSuccess, {
      'lifecycle: logout successful': (s) => s === true,
    });
  });

  sleep(randomIntBetween(2, 5));
}

// Teardown function - runs once after the test
export function teardown(data) {
  console.log('Authentication Load Test Complete');
  console.log(`Started: ${data.startTime}`);
  console.log(`Finished: ${new Date().toISOString()}`);
}
