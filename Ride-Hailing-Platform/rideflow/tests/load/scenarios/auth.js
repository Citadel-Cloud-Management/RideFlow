import http from 'k6/http';
import { check, sleep } from 'k6';
import {
  getConfig,
  getBaseHeaders,
  getAuthHeaders,
  validateResponse,
  parseJsonResponse,
  authSuccessRate,
  loginDuration,
  randomSleep,
} from './helpers.js';

const config = getConfig();

/**
 * User login flow
 * @param {string} email - User email
 * @param {string} password - User password
 * @returns {object|null} - Auth tokens or null on failure
 */
export function login(email, password) {
  const startTime = Date.now();

  const payload = JSON.stringify({
    email: email,
    password: password,
  });

  const response = http.post(`${config.baseUrl}/api/v1/auth/login`, payload, {
    headers: getBaseHeaders(),
    tags: { name: 'login' },
  });

  loginDuration.add(Date.now() - startTime);

  const success = check(response, {
    'login status is 200': (r) => r.status === 200,
    'login response has access token': (r) => {
      const body = parseJsonResponse(r);
      return body && body.accessToken;
    },
    'login response has refresh token': (r) => {
      const body = parseJsonResponse(r);
      return body && body.refreshToken;
    },
  });

  authSuccessRate.add(success);

  if (success) {
    const body = parseJsonResponse(response);
    return {
      accessToken: body.accessToken,
      refreshToken: body.refreshToken,
      userId: body.user?.id,
      expiresIn: body.expiresIn,
    };
  }

  return null;
}

/**
 * Token refresh flow
 * @param {string} refreshToken - Refresh token
 * @returns {object|null} - New auth tokens or null on failure
 */
export function refreshToken(refreshToken) {
  const payload = JSON.stringify({
    refreshToken: refreshToken,
  });

  const response = http.post(`${config.baseUrl}/api/v1/auth/refresh`, payload, {
    headers: getBaseHeaders(),
    tags: { name: 'token_refresh' },
  });

  const success = check(response, {
    'token refresh status is 200': (r) => r.status === 200,
    'token refresh has new access token': (r) => {
      const body = parseJsonResponse(r);
      return body && body.accessToken;
    },
  });

  authSuccessRate.add(success);

  if (success) {
    const body = parseJsonResponse(response);
    return {
      accessToken: body.accessToken,
      refreshToken: body.refreshToken || refreshToken,
      expiresIn: body.expiresIn,
    };
  }

  return null;
}

/**
 * User logout flow
 * @param {string} accessToken - Access token
 * @returns {boolean} - Success status
 */
export function logout(accessToken) {
  const response = http.post(
    `${config.baseUrl}/api/v1/auth/logout`,
    null,
    {
      headers: getAuthHeaders(accessToken),
      tags: { name: 'logout' },
    }
  );

  const success = check(response, {
    'logout status is 200 or 204': (r) => r.status === 200 || r.status === 204,
  });

  authSuccessRate.add(success);
  return success;
}

/**
 * User registration flow
 * @param {object} userData - User registration data
 * @returns {object|null} - Auth tokens or null on failure
 */
export function register(userData) {
  const payload = JSON.stringify({
    email: userData.email,
    password: userData.password,
    firstName: userData.firstName || 'Load',
    lastName: userData.lastName || 'Test',
    phone: userData.phone,
    role: userData.role || 'rider',
  });

  const response = http.post(`${config.baseUrl}/api/v1/auth/register`, payload, {
    headers: getBaseHeaders(),
    tags: { name: 'register' },
  });

  const success = check(response, {
    'registration status is 201': (r) => r.status === 201,
    'registration response has tokens': (r) => {
      const body = parseJsonResponse(r);
      return body && body.accessToken;
    },
  });

  authSuccessRate.add(success);

  if (success) {
    const body = parseJsonResponse(response);
    return {
      accessToken: body.accessToken,
      refreshToken: body.refreshToken,
      userId: body.user?.id,
    };
  }

  return null;
}

/**
 * Get current user profile
 * @param {string} accessToken - Access token
 * @returns {object|null} - User profile or null on failure
 */
export function getProfile(accessToken) {
  const response = http.get(`${config.baseUrl}/api/v1/auth/me`, {
    headers: getAuthHeaders(accessToken),
    tags: { name: 'get_profile' },
  });

  const success = check(response, {
    'get profile status is 200': (r) => r.status === 200,
    'profile has user data': (r) => {
      const body = parseJsonResponse(r);
      return body && body.id;
    },
  });

  if (success) {
    return parseJsonResponse(response);
  }

  return null;
}

/**
 * Complete authentication scenario with login, profile check, and logout
 */
export function authenticationScenario() {
  const testEmail = __ENV.TEST_USER_EMAIL || 'loadtest-rider@rideflow.io';
  const testPassword = __ENV.TEST_USER_PASSWORD || 'LoadTest123!';

  // Login
  const authTokens = login(testEmail, testPassword);
  if (!authTokens) {
    console.error('Login failed');
    return;
  }

  sleep(randomSleep(500, 1500));

  // Get profile
  const profile = getProfile(authTokens.accessToken);
  if (!profile) {
    console.warn('Failed to get profile');
  }

  sleep(randomSleep(1000, 3000));

  // Refresh token
  const newTokens = refreshToken(authTokens.refreshToken);
  if (!newTokens) {
    console.warn('Token refresh failed');
  }

  sleep(randomSleep(500, 1000));

  // Logout
  const logoutSuccess = logout(newTokens?.accessToken || authTokens.accessToken);
  if (!logoutSuccess) {
    console.warn('Logout failed');
  }
}
