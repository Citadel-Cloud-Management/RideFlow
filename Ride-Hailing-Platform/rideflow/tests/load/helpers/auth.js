/**
 * Authentication Helper Functions for K6 Load Tests
 * Provides reusable authentication utilities
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { config, buildUrl } from '../k6.config.js';

/**
 * Register a new user
 * @param {Object} userData - User registration data
 * @returns {Object} Registration response with tokens
 */
export function registerUser(userData) {
  const payload = JSON.stringify({
    email: userData.email,
    password: userData.password,
    firstName: userData.firstName,
    lastName: userData.lastName,
    phoneNumber: userData.phoneNumber,
    role: userData.role || 'rider',
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
    },
    tags: { endpoint: 'auth', operation: 'register' },
  };

  const response = http.post(buildUrl('/api/auth/register'), payload, params);

  const success = check(response, {
    'register status is 201': (r) => r.status === 201,
    'register returns access token': (r) => {
      const body = r.json();
      return body && body.accessToken;
    },
    'register returns refresh token': (r) => {
      const body = r.json();
      return body && body.refreshToken;
    },
  });

  if (success) {
    const body = response.json();
    return {
      success: true,
      accessToken: body.accessToken,
      refreshToken: body.refreshToken,
      userId: body.user?.id,
      user: body.user,
    };
  }

  return {
    success: false,
    error: response.body,
    status: response.status,
  };
}

/**
 * Login user
 * @param {string} email - User email
 * @param {string} password - User password
 * @returns {Object} Login response with tokens
 */
export function loginUser(email, password) {
  const payload = JSON.stringify({
    email,
    password,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
    },
    tags: { endpoint: 'auth', operation: 'login' },
  };

  const response = http.post(buildUrl('/api/auth/login'), payload, params);

  const success = check(response, {
    'login status is 200': (r) => r.status === 200,
    'login returns access token': (r) => {
      const body = r.json();
      return body && body.accessToken;
    },
  });

  if (success) {
    const body = response.json();
    return {
      success: true,
      accessToken: body.accessToken,
      refreshToken: body.refreshToken,
      userId: body.user?.id,
      user: body.user,
    };
  }

  return {
    success: false,
    error: response.body,
    status: response.status,
  };
}

/**
 * Refresh access token using refresh token
 * @param {string} refreshToken - Refresh token
 * @returns {Object} New tokens
 */
export function refreshAccessToken(refreshToken) {
  const payload = JSON.stringify({
    refreshToken,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
    },
    tags: { endpoint: 'auth', operation: 'refresh' },
  };

  const response = http.post(buildUrl('/api/auth/refresh'), payload, params);

  const success = check(response, {
    'refresh status is 200': (r) => r.status === 200,
    'refresh returns new access token': (r) => {
      const body = r.json();
      return body && body.accessToken;
    },
  });

  if (success) {
    const body = response.json();
    return {
      success: true,
      accessToken: body.accessToken,
      refreshToken: body.refreshToken || refreshToken,
    };
  }

  return {
    success: false,
    error: response.body,
    status: response.status,
  };
}

/**
 * Logout user
 * @param {string} accessToken - Access token
 * @param {string} refreshToken - Refresh token
 * @returns {boolean} Success status
 */
export function logoutUser(accessToken, refreshToken) {
  const payload = JSON.stringify({
    refreshToken,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${accessToken}`,
    },
    tags: { endpoint: 'auth', operation: 'logout' },
  };

  const response = http.post(buildUrl('/api/auth/logout'), payload, params);

  return check(response, {
    'logout status is 200': (r) => r.status === 200,
  });
}

/**
 * Get authorization headers
 * @param {string} accessToken - Access token
 * @returns {Object} Headers object
 */
export function getAuthHeaders(accessToken) {
  return {
    'Authorization': `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };
}

/**
 * Token manager class to handle token lifecycle
 */
export class TokenManager {
  constructor(accessToken, refreshToken) {
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
    this.tokenExpiry = Date.now() + 14 * 60 * 1000; // Assume 14 min expiry
    this.refreshCount = 0;
  }

  /**
   * Get current access token, refresh if needed
   * @returns {string} Valid access token
   */
  getToken() {
    const timeUntilExpiry = this.tokenExpiry - Date.now();

    if (timeUntilExpiry < config.auth.tokenRefreshThreshold) {
      this.refresh();
    }

    return this.accessToken;
  }

  /**
   * Refresh the access token
   */
  refresh() {
    const result = refreshAccessToken(this.refreshToken);

    if (result.success) {
      this.accessToken = result.accessToken;
      this.refreshToken = result.refreshToken;
      this.tokenExpiry = Date.now() + 14 * 60 * 1000;
      this.refreshCount++;
    } else {
      console.error('Failed to refresh token:', result.error);
    }
  }

  /**
   * Get authorization headers with current token
   * @returns {Object} Headers object
   */
  getHeaders() {
    return getAuthHeaders(this.getToken());
  }

  /**
   * Check if token is valid
   * @returns {boolean} Token validity
   */
  isValid() {
    return this.accessToken && (this.tokenExpiry - Date.now() > 0);
  }
}

/**
 * Verify MFA code (for accounts with MFA enabled)
 * @param {string} email - User email
 * @param {string} code - MFA code
 * @param {string} tempToken - Temporary token from login
 * @returns {Object} Verification response with tokens
 */
export function verifyMFA(email, code, tempToken) {
  const payload = JSON.stringify({
    email,
    code,
    tempToken,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
    },
    tags: { endpoint: 'auth', operation: 'mfa-verify' },
  };

  const response = http.post(buildUrl('/api/auth/mfa/verify'), payload, params);

  const success = check(response, {
    'mfa verify status is 200': (r) => r.status === 200,
    'mfa verify returns tokens': (r) => {
      const body = r.json();
      return body && body.accessToken;
    },
  });

  if (success) {
    const body = response.json();
    return {
      success: true,
      accessToken: body.accessToken,
      refreshToken: body.refreshToken,
    };
  }

  return {
    success: false,
    error: response.body,
    status: response.status,
  };
}

/**
 * Request password reset
 * @param {string} email - User email
 * @returns {boolean} Success status
 */
export function requestPasswordReset(email) {
  const payload = JSON.stringify({ email });

  const params = {
    headers: {
      'Content-Type': 'application/json',
    },
    tags: { endpoint: 'auth', operation: 'password-reset-request' },
  };

  const response = http.post(buildUrl('/api/auth/password/reset-request'), payload, params);

  return check(response, {
    'password reset request status is 200': (r) => r.status === 200,
  });
}

/**
 * Verify account email
 * @param {string} token - Verification token
 * @returns {boolean} Success status
 */
export function verifyEmail(token) {
  const params = {
    headers: {
      'Content-Type': 'application/json',
    },
    tags: { endpoint: 'auth', operation: 'email-verify' },
  };

  const response = http.get(buildUrl(`/api/auth/verify-email/${token}`), params);

  return check(response, {
    'email verification status is 200': (r) => r.status === 200,
  });
}

export default {
  registerUser,
  loginUser,
  refreshAccessToken,
  logoutUser,
  getAuthHeaders,
  TokenManager,
  verifyMFA,
  requestPasswordReset,
  verifyEmail,
};
