/**
 * Authentication Helpers for K6 Load Tests
 * Provides authentication utilities for load testing scenarios
 */

import http from 'k6/http';
import { check, fail } from 'k6';
import { config, endpoints, headers } from '../config.js';

// Token cache to avoid re-authentication
const tokenCache = {};

/**
 * Login with credentials and return auth token
 * @param {string} email - User email
 * @param {string} password - User password
 * @returns {object} - Auth response with token
 */
export function login(email, password) {
  const payload = JSON.stringify({
    email,
    password,
  });

  const response = http.post(
    `${config.apiGatewayUrl}${endpoints.auth.login}`,
    payload,
    {
      headers: headers.json,
      tags: { name: 'login' },
    }
  );

  const success = check(response, {
    'login status is 200': (r) => r.status === 200,
    'login has token': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.accessToken || body.token;
      } catch {
        return false;
      }
    },
  });

  if (!success) {
    console.error(`Login failed for ${email}: ${response.status} - ${response.body}`);
    return null;
  }

  try {
    const body = JSON.parse(response.body);
    return {
      accessToken: body.accessToken || body.token,
      refreshToken: body.refreshToken,
      expiresIn: body.expiresIn,
      user: body.user,
    };
  } catch (e) {
    console.error(`Failed to parse login response: ${e.message}`);
    return null;
  }
}

/**
 * Register a new user
 * @param {object} userData - User registration data
 * @returns {object} - Registration response
 */
export function register(userData) {
  const payload = JSON.stringify({
    email: userData.email,
    password: userData.password,
    firstName: userData.firstName,
    lastName: userData.lastName,
    phone: userData.phone,
    role: userData.role || 'rider',
  });

  const response = http.post(
    `${config.apiGatewayUrl}${endpoints.auth.register}`,
    payload,
    {
      headers: headers.json,
      tags: { name: 'register' },
    }
  );

  const success = check(response, {
    'register status is 201 or 200': (r) => r.status === 201 || r.status === 200,
    'register has user data': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.user || body.id;
      } catch {
        return false;
      }
    },
  });

  if (!success) {
    console.error(`Registration failed: ${response.status} - ${response.body}`);
    return null;
  }

  try {
    return JSON.parse(response.body);
  } catch {
    return null;
  }
}

/**
 * Refresh access token using refresh token
 * @param {string} refreshToken - Refresh token
 * @returns {object} - New auth response with fresh token
 */
export function refreshToken(refreshToken) {
  const payload = JSON.stringify({
    refreshToken,
  });

  const response = http.post(
    `${config.apiGatewayUrl}${endpoints.auth.refresh}`,
    payload,
    {
      headers: headers.json,
      tags: { name: 'refresh' },
    }
  );

  const success = check(response, {
    'refresh status is 200': (r) => r.status === 200,
    'refresh has new token': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.accessToken || body.token;
      } catch {
        return false;
      }
    },
  });

  if (!success) {
    return null;
  }

  try {
    const body = JSON.parse(response.body);
    return {
      accessToken: body.accessToken || body.token,
      refreshToken: body.refreshToken,
      expiresIn: body.expiresIn,
    };
  } catch {
    return null;
  }
}

/**
 * Logout user and invalidate token
 * @param {string} token - Access token
 * @returns {boolean} - Success status
 */
export function logout(token) {
  const response = http.post(
    `${config.apiGatewayUrl}${endpoints.auth.logout}`,
    null,
    {
      headers: {
        ...headers.json,
        Authorization: `Bearer ${token}`,
      },
      tags: { name: 'logout' },
    }
  );

  return check(response, {
    'logout status is 200 or 204': (r) => r.status === 200 || r.status === 204,
  });
}

/**
 * Verify token is valid
 * @param {string} token - Access token
 * @returns {boolean} - Token validity
 */
export function verifyToken(token) {
  const response = http.get(
    `${config.apiGatewayUrl}${endpoints.auth.verify}`,
    {
      headers: {
        ...headers.json,
        Authorization: `Bearer ${token}`,
      },
      tags: { name: 'verify' },
    }
  );

  return check(response, {
    'verify status is 200': (r) => r.status === 200,
  });
}

/**
 * Get or create cached authentication for a user
 * @param {string} email - User email
 * @param {string} password - User password
 * @returns {string} - Access token
 */
export function getCachedToken(email, password) {
  if (tokenCache[email] && tokenCache[email].expiresAt > Date.now()) {
    return tokenCache[email].accessToken;
  }

  const authResponse = login(email, password);
  if (authResponse && authResponse.accessToken) {
    tokenCache[email] = {
      accessToken: authResponse.accessToken,
      refreshToken: authResponse.refreshToken,
      expiresAt: Date.now() + (authResponse.expiresIn || 3600) * 1000 - 60000, // 1 min buffer
    };
    return authResponse.accessToken;
  }

  return null;
}

/**
 * Create test user credentials for VU
 * @param {number} vuId - Virtual user ID
 * @param {string} role - User role (rider/driver)
 * @returns {object} - User credentials
 */
export function getTestUserCredentials(vuId, role = 'rider') {
  return {
    email: `loadtest_${role}_${vuId}@rideflow.test`,
    password: `LoadTest123!${vuId}`,
    firstName: `Test${role}`,
    lastName: `User${vuId}`,
    phone: `+1555${String(vuId).padStart(7, '0')}`,
    role,
  };
}

/**
 * Setup authentication for a VU - creates user if needed, then logs in
 * @param {number} vuId - Virtual user ID
 * @param {string} role - User role
 * @returns {object} - Auth response
 */
export function setupAuth(vuId, role = 'rider') {
  const credentials = getTestUserCredentials(vuId, role);

  // Try to login first
  let authResponse = login(credentials.email, credentials.password);

  // If login fails, try to register
  if (!authResponse) {
    const registerResponse = register(credentials);
    if (registerResponse) {
      authResponse = login(credentials.email, credentials.password);
    }
  }

  return authResponse;
}

export default {
  login,
  register,
  refreshToken,
  logout,
  verifyToken,
  getCachedToken,
  getTestUserCredentials,
  setupAuth,
};
