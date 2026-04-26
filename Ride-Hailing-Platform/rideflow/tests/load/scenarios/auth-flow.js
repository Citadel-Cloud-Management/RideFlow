/**
 * Authentication Flow Load Test
 * Tests user registration, login, token refresh, and logout
 * Target: 100 VUs, 5 minutes sustained load
 */

import { sleep } from 'k6';
import { config } from '../k6.config.js';
import {
  registerUser,
  loginUser,
  refreshAccessToken,
  logoutUser,
  TokenManager,
} from '../helpers/auth.js';
import {
  generateUser,
  generateEmail,
  generatePassword,
} from '../helpers/data.js';
import { checkAuthResponse, checkResponse } from '../helpers/checks.js';

export const options = {
  scenarios: {
    authFlow: config.scenarios.authFlow,
  },
  thresholds: {
    ...config.thresholds,
    'http_req_duration{scenario:auth}': ['p(95)<300'],
    'http_req_failed{scenario:auth}': ['rate<0.01'],
  },
};

/**
 * Setup function - runs once before the test
 */
export function setup() {
  console.log('Starting Authentication Flow Load Test');
  console.log(`Target: ${config.scenarios.authFlow.stages[2].target} VUs`);
  console.log(`Base URL: ${config.baseUrl}`);

  return {
    startTime: Date.now(),
  };
}

/**
 * Main test function - runs for each VU
 */
export default function (data) {
  const userData = generateUser('rider');

  // Scenario 1: New User Registration
  testRegistration(userData);

  sleep(1);

  // Scenario 2: Existing User Login
  testLogin(userData);

  sleep(2);

  // Scenario 3: Token Refresh Flow
  testTokenRefresh(userData);

  sleep(1);

  // Scenario 4: Login with Invalid Credentials
  testInvalidLogin();

  sleep(2);
}

/**
 * Test user registration
 */
function testRegistration(userData) {
  console.log(`Registering user: ${userData.email}`);

  const result = registerUser(userData);

  if (result.success) {
    console.log(`✓ Registration successful for ${userData.email}`);

    // Store credentials for later use
    userData.accessToken = result.accessToken;
    userData.refreshToken = result.refreshToken;
    userData.userId = result.userId;
  } else {
    console.error(`✗ Registration failed for ${userData.email}: ${result.error}`);
  }
}

/**
 * Test user login
 */
function testLogin(userData) {
  console.log(`Logging in user: ${userData.email}`);

  const result = loginUser(userData.email, userData.password);

  if (result.success) {
    console.log(`✓ Login successful for ${userData.email}`);

    // Update tokens
    userData.accessToken = result.accessToken;
    userData.refreshToken = result.refreshToken;

    // Test logout after successful login
    sleep(1);
    testLogout(userData);
  } else {
    console.error(`✗ Login failed for ${userData.email}: ${result.error}`);
  }
}

/**
 * Test token refresh
 */
function testTokenRefresh(userData) {
  // First, login to get tokens
  const loginResult = loginUser(userData.email, userData.password);

  if (!loginResult.success) {
    console.error('Cannot test token refresh without valid tokens');
    return;
  }

  console.log(`Refreshing token for user: ${userData.email}`);

  const result = refreshAccessToken(loginResult.refreshToken);

  if (result.success) {
    console.log(`✓ Token refresh successful for ${userData.email}`);

    // Test using the new token
    userData.accessToken = result.accessToken;
    userData.refreshToken = result.refreshToken;
  } else {
    console.error(`✗ Token refresh failed: ${result.error}`);
  }
}

/**
 * Test logout
 */
function testLogout(userData) {
  if (!userData.accessToken || !userData.refreshToken) {
    console.error('Cannot test logout without tokens');
    return;
  }

  console.log(`Logging out user: ${userData.email}`);

  const success = logoutUser(userData.accessToken, userData.refreshToken);

  if (success) {
    console.log(`✓ Logout successful for ${userData.email}`);
  } else {
    console.error(`✗ Logout failed for ${userData.email}`);
  }
}

/**
 * Test invalid login attempts
 */
function testInvalidLogin() {
  const invalidEmail = generateEmail('invalid');
  const invalidPassword = generatePassword();

  console.log(`Testing invalid login: ${invalidEmail}`);

  const result = loginUser(invalidEmail, invalidPassword);

  // Expect failure
  if (!result.success && (result.status === 401 || result.status === 404)) {
    console.log(`✓ Invalid login correctly rejected`);
  } else {
    console.error(`✗ Invalid login handling failed`);
  }
}

/**
 * Test Token Manager utility
 */
function testTokenManager(userData) {
  if (!userData.accessToken || !userData.refreshToken) {
    return;
  }

  const tokenManager = new TokenManager(
    userData.accessToken,
    userData.refreshToken
  );

  // Use token manager for multiple requests
  for (let i = 0; i < 5; i++) {
    const token = tokenManager.getToken();
    console.log(`Token ${i + 1}: ${token.substring(0, 20)}...`);
    sleep(1);
  }

  console.log(`Token refreshed ${tokenManager.refreshCount} times`);
}

/**
 * Teardown function - runs once after the test
 */
export function teardown(data) {
  const duration = (Date.now() - data.startTime) / 1000;
  console.log(`Authentication Flow Load Test completed in ${duration}s`);
}

/**
 * Advanced Scenario: Concurrent Login Attempts
 */
export function concurrentLoginScenario() {
  const users = [];

  // Create multiple users
  for (let i = 0; i < 5; i++) {
    const userData = generateUser('rider');
    const result = registerUser(userData);

    if (result.success) {
      users.push(userData);
    }
  }

  // Login all users concurrently (simulated)
  users.forEach((userData) => {
    loginUser(userData.email, userData.password);
  });

  sleep(2);

  // Logout all users
  users.forEach((userData) => {
    if (userData.accessToken && userData.refreshToken) {
      logoutUser(userData.accessToken, userData.refreshToken);
    }
  });
}

/**
 * Stress Test: Rapid Token Refresh
 */
export function rapidTokenRefreshScenario() {
  const userData = generateUser('rider');
  const registerResult = registerUser(userData);

  if (!registerResult.success) {
    return;
  }

  let currentRefreshToken = registerResult.refreshToken;

  // Perform rapid token refreshes
  for (let i = 0; i < 10; i++) {
    const result = refreshAccessToken(currentRefreshToken);

    if (result.success) {
      currentRefreshToken = result.refreshToken;
      console.log(`✓ Token refresh ${i + 1} successful`);
    } else {
      console.error(`✗ Token refresh ${i + 1} failed`);
      break;
    }

    sleep(0.5);
  }
}

/**
 * Test Session Expiry Handling
 */
export function sessionExpiryScenario() {
  const userData = generateUser('rider');
  const registerResult = registerUser(userData);

  if (!registerResult.success) {
    return;
  }

  // Wait for token to expire (in production, this would be longer)
  console.log('Waiting for token expiry simulation...');
  sleep(5);

  // Try to use expired token
  const tokenManager = new TokenManager(
    registerResult.accessToken,
    registerResult.refreshToken
  );

  // This should trigger automatic refresh
  const validToken = tokenManager.getToken();

  if (tokenManager.refreshCount > 0) {
    console.log(`✓ Automatic token refresh working`);
  } else {
    console.log(`✗ Automatic token refresh failed`);
  }
}
