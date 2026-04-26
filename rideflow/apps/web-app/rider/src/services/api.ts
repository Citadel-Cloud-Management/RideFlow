import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api/v1';
const CSRF_TOKEN_HEADER = 'x-csrf-token';

// Create axios instance with credentials enabled for httpOnly cookies
export const api = axios.create({
  baseURL: API_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
  // Enable sending cookies with requests for httpOnly cookie auth
  withCredentials: true,
});

// CSRF token management
let csrfToken: string | null = null;

/**
 * Fetch CSRF token from the server
 */
async function fetchCsrfToken(): Promise<string | null> {
  try {
    const response = await axios.get(`${API_URL.replace('/api/v1', '')}/api/v1/csrf-token`, {
      withCredentials: true,
    });
    csrfToken = response.data.csrfToken;
    return csrfToken;
  } catch (error) {
    console.error('Failed to fetch CSRF token:', error);
    return null;
  }
}

// Initialize CSRF token on load
fetchCsrfToken();

// Request interceptor - attach CSRF token for state-changing requests
api.interceptors.request.use(
  async (config) => {
    // Add CSRF token for POST, PUT, PATCH, DELETE requests
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(config.method?.toUpperCase() || '')) {
      // Fetch CSRF token if not available
      if (!csrfToken) {
        await fetchCsrfToken();
      }
      if (csrfToken) {
        config.headers[CSRF_TOKEN_HEADER] = csrfToken;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor - handle 401 and token refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Handle 403 CSRF errors - refetch CSRF token and retry
    if (error.response?.status === 403 && error.response?.data?.code === 'CSRF_MISSING') {
      if (!originalRequest._csrfRetry) {
        originalRequest._csrfRetry = true;
        await fetchCsrfToken();
        if (csrfToken) {
          originalRequest.headers[CSRF_TOKEN_HEADER] = csrfToken;
          return api(originalRequest);
        }
      }
    }

    // Handle 401 - try to refresh token
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;

      try {
        // Try to refresh token - cookies are sent automatically with withCredentials
        const response = await axios.post(
          `${API_URL}/auth/refresh`,
          {},
          { withCredentials: true }
        );

        // If refresh succeeds, retry original request
        // The new cookies are automatically set by the server
        if (response.data.success) {
          return api(originalRequest);
        }
      } catch {
        // Refresh failed, redirect to login
        window.location.href = '/login';
      }
    }

    return Promise.reject(error);
  }
);

export default api;
